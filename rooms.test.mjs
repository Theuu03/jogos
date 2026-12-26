import test from 'node:test'
import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { once } from 'node:events'

const url = process.env.TEST_URL || 'http://127.0.0.1:3000'
test('Sugestões no lobby por pessoa e versão, com seleção reservada ao líder',{timeout:40000},async t=>{
  async function connect(origin=url){
    const s=io(origin,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    t.after(()=>s.close())
    s.on('room:players',players=>s.players=players)
    s.on('room:match',match=>s.match=match)
    s.room=(action,data)=>s.timeout(7000).emitWithAck('room',action,data)
    await once(s,'connect')
    return s
  }
  const a=await connect(),b=await connect(process.env.SECOND_URL||url)
  const profile={name:'Ana',color:'#ffaa22'}
  const {code}=await a.room('create',profile)
  await b.room('join',{...profile,name:'Bia',code})
  async function both(valid){
    for(let i=0;i<100;i++){
      if([a,b].every(s=>s.players?.length===2&&valid(s))) return
      await new Promise(resolve=>setTimeout(resolve,80))
    }
    assert.fail(String(valid))
  }
  const game='alfabeto',variant='theme-letter'
  assert.ok((await b.room('recommend',{game:'outro'})).error)
  assert.ok((await b.room('recommend',{game,variant:'inexistente'})).error)
  assert.deepEqual(await a.room('recommend',{game,variant:'theme'}),{})
  assert.deepEqual(await b.room('recommend',{game,variant}),{})
  await both(s=>s.players[0].recommendation?.variant==='theme'&&s.players[1].recommendation?.variant===variant)
  assert.deepEqual(await a.room('recommend',{game}),{})
  await both(s=>s.players[0].recommendation?.game===game&&!s.players[0].recommendation.variant)
  assert.ok((await b.room('select',{game,variant})).error)
  assert.deepEqual(await a.room('select',{game,variant}),{})
  await both(s=>s.match?.variant===variant&&!s.match.started)
  await b.room('recommend',{})
  await both(s=>!s.players[1].recommendation)
  assert.deepEqual(await b.room('recommend',{game,variant}),{})
  assert.deepEqual(await a.room('start',{game}),{})
  await both(s=>s.match.started)
  assert.ok((await b.room('recommend',{game})).error)
  assert.deepEqual(await a.room('finish'),{})
  await both(s=>!s.match.started && !s.players.some(p=>p.recommendation))
  assert.deepEqual(await a.room('recommend',{game}),{})
  assert.deepEqual(await b.room('recommend',{game,variant}),{})
  await both(s=>s.players.every(p=>p.recommendation?.game===game))
  const other={game:'impostor',variant:'pairs'}
  assert.deepEqual(await a.room('recommend',other),{})
  assert.deepEqual(await b.room('recommend',{game,variant:'theme'}),{})
  await both(s=>s.players[0].recommendation?.game===other.game && s.players[1].recommendation?.variant==='theme')
  assert.deepEqual(await a.room('start',{game}),{})
  await both(s=>s.match.started && s.match.variant===variant)
  assert.deepEqual(await a.room('finish'),{})
  await both(s=>!s.match.started && !s.players[1].recommendation)
  for(const s of [a,b]) assert.deepEqual(s.players[0].recommendation,other)
  await b.room('leave')
  await a.room('leave')
})
test('Fechamento da aba permite recarga rápida e libera a vaga sem retorno',{timeout:35000},async t=>{
  async function connect(){
    const s=io(url,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    t.after(()=>s.close())
    await once(s,'connect')
    s.room=(action,data)=>s.timeout(7000).emitWithAck('room',action,data)
    return s
  }
  const host=await connect(),guest=await connect()
  const session=await host.room('create',{name:'Ana',color:'#ffaa22'})
  await guest.room('join',{name:'Bia',color:'#55dd77',code:session.code})
  host.disconnect()
  const back=await connect()
  assert.equal((await back.room('resume',session)).token,session.token)
  const alone=new Promise(resolve=>guest.on('room:players',p=>{
    if(p.length===1 && p[0].me && p[0].leader) resolve(true)
  }))
  back.disconnect()
  assert.ok(await Promise.race([alone,new Promise(resolve=>setTimeout(()=>resolve(false),19000).unref())]))
  await guest.room('leave')
})
test('Convite mantém a vaga e a liderança durante a troca de aplicativo',{timeout:80000},async t=>{
  async function connect(){
    const s=io(url,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    t.after(()=>s.close())
    s.room=(action,data)=>s.timeout(7000).emitWithAck('room',action,data)
    await once(s,'connect')
    return s
  }
  const host=await connect()
  assert.equal(await host.timeout(5000).emitWithAck('room:invite'),false)
  const session=await host.room('create',{name:'Ana',color:'#ffaa22'})
  assert.equal(await host.timeout(5000).emitWithAck('room:invite'),true)
  host.close()
  await new Promise(resolve=>setTimeout(resolve,47000))
  const guest=await connect()
  const joined=await guest.room('join',{name:'Bia',color:'#55dd77',code:session.code})
  assert.equal(joined.code,session.code)
  const back=await connect()
  const roster=once(back,'room:players')
  assert.equal((await back.room('resume',session)).token,session.token)
  const [players]=await roster
  assert.equal(players.length,2)
  assert.ok(players[0].me && players[0].leader)
  await back.room('leave')
  await guest.room('leave')
})
test('Salas: validação, entrada, isolamento, reconexão e saída', {timeout:35000},async t=>{
  async function connect(origin=url) {
    const socket = io(origin,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    t.after(()=>socket.close())
    await once(socket,'connect')
    socket.on('room:players', players=>{socket.players=players})
    socket.on('room:match', match=>{socket.match=match})
    socket.request=(action,data)=>socket.timeout(8000).emitWithAck('room',action,data)
    return socket
  }
  async function waitFor(socket,n) {
    for (let i=0;i<60 && socket.players?.length!==n;i++)
      await new Promise(resolve=>setTimeout(resolve,100))
    assert.equal(socket.players?.length,n)
    assert.equal(socket.players.filter(p=>p.me).length,1)
    assert.ok(socket.players.every(p=>!p.token))
  }
  const profile = {name:'Bia',color:'#00aabb'}
  const a = await connect()
  const first = await a.request('create',profile)
  assert.match(first.code,/^[0-9]{6}$/)
  await waitFor(a,1)
  const b = await connect(process.env.SECOND_URL || url)
  const join = await b.request('join',{name:'Rui',color:'#211936',code:first.code})
  assert.equal(join.code,first.code)
  await Promise.all([waitFor(a,2),waitFor(b,2)])
  assert.deepEqual(a.players.map(p=>p.name),['Bia','Rui'])
  assert.equal(b.players[0].color,profile.color)
  assert.ok(a.players[0].leader && a.players[0].me)
  assert.ok(b.players[0].leader && !b.players[0].me)
  const command = async (client,action,game)=>{
    await new Promise(resolve=>setTimeout(resolve,350))
    return client.request(action,{game,leader:true})
  }
  assert.match((await command(b,'select','fixture')).error,/líder/)
  assert.match((await command(b,'start','fixture')).error,/líder/)
  assert.match((await command(a,'start')).error,/Escolha/)
  assert.match((await command(a,'select','unknown-id')).error,/indisponível/)
  if (process.env.ROOM_FIXTURE === '1') {
    assert.deepEqual(await command(a,'select','fixture'),{})
    assert.deepEqual(await command(a,'start','fixture'),{})
    for(let i=0;i<60 && !b.match?.started;i++) await new Promise(r=>setTimeout(r,100))
    assert.deepEqual(b.match,{game:'fixture',started:true})
    assert.match((await command(b,'finish')).error,/líder/)
    assert.deepEqual(await command(a,'finish'),{})
  }
  const c = await connect()
  assert.notEqual((await c.request('create',profile)).code,first.code)
  await waitFor(c,1)
  b.close()
  const d = await connect()
  assert.equal((await d.request('resume',{token:join.token})).code,first.code)
  await waitFor(d,2)
  const [host,guest] = d.players
  assert.match((await d.request('kick',{target:host.id})).error,/líder/)
  assert.match((await a.request('transfer',{target:host.id})).error,/outro jogador/)
  assert.match((await a.request('kick',{target:c.players[0].id})).error,/outro jogador/)
  assert.deepEqual(await a.request('transfer',{target:guest.id}),{})
  for(let i=0;i<60 && !d.players[0].me;i++) await new Promise(r=>setTimeout(r,100))
  assert.ok(d.players[0].leader && d.players[0].me)
  assert.match((await a.request('kick',{target:guest.id})).error,/líder/)
  assert.match((await a.request('select',{game:'impostor'})).error,/líder/)
  const removed=once(a,'room:expired')
  assert.deepEqual(await d.request('kick',{target:host.id}),{})
  assert.deepEqual(await removed,['removed'])
  assert.ok((await a.request('resume',{token:first.token})).expired)
  await waitFor(d,1)
  assert.ok(d.players[0].leader && d.players[0].me)
  assert.match((await command(d,'select','unknown-id')).error,/indisponível/)
  await d.request('leave')
  await c.request('leave')
  const e = await connect()
  assert.match((await e.request('join',{...profile,code:first.code})).error,/não encontrada/)
  const f = await connect()
  assert.match((await f.request('join',{...profile,code:'12345'})).error,/seis/)
})
