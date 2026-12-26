import test from 'node:test'
import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { once } from 'node:events'
const url = process.env.TEST_URL || 'http://127.0.0.1:3000'
const other = process.env.SECOND_URL || url
const people = ['Matheus','Bia','João','Lia'].map(name=>({name,color:'#ff789d'}))
async function connect(t,origin) {
  const s=io(origin,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
  t.after(()=>s.close())
  s.on('room:round',r=>{s.r=r})
  s.on('room:chat',data=>s.chat=data.messages)
  s.on('room:match',m=>{s.match=m})
  s.on('room:players',players=>{s.players=players})
  s.request=(action,data={})=>s.timeout(10000).emitWithAck('room',action,data)
  s.play=(action,value)=>s.request('play',{action,value,id:s.r.id,poll:s.r.poll})
  await once(s,'connect')
  return s
}
async function until(condition) {
  for(let n=0;n<100;n++){
    if(condition()) return
    await new Promise(resolve=>setTimeout(resolve,100))
  }
  assert.fail(String(condition))
}
test('Impostor em um celular: cartas privadas, chute, resultado e revanche',{timeout:60000},async t=>{
  const s=await connect(t,url)
  let data=await s.request('phone',{action:'start',people})
  await until(()=>Date.now()>=data.round.countdownUntil)
  const next=async(action,value)=>{
    const {key,round:{id,poll,turn}}=data
    data=await s.request('phone',{key,id,turn,poll,action,value})
    assert.ok(!data.error,data.error)
    return data.round
  }
  const cards=[]
  for (let i=0;i<people.length;i++) {
    assert.equal(data.round.turn,i)
    assert.equal(data.round.word,undefined)
    assert.equal(data.round.spy,undefined)
    cards.push(await next('open'))
    await next('hide')
  }
  assert.equal(data.round.phase,'talk')
  assert.equal(cards.filter(c=>c.spy!==undefined).length,1)
  const spy=cards.findIndex(c=>c.spy!==undefined)
  const word=cards[(spy+1)%4].word
  assert.ok(word)
  assert.equal(cards[spy].word,undefined)
  assert.equal((await next('reveal')).spy,spy)
  const sealed=await next('guess','Chute')
  assert.equal(sealed.guess,undefined)
  assert.equal(sealed.word,undefined)
  const result=await next('show')
  assert.equal(result.word,word)
  assert.equal(result.guess,'Chute')
  assert.notEqual((await next('again')).id,result.id)
  const replay=[]
  await until(()=>Date.now()>=data.round.countdownUntil)
  for(const person of people) {
    replay.push(await next('open'))
    await next('hide')
  }
  assert.equal(replay.filter(c=>c.spy!==undefined).length,1)
  assert.ok(replay[spy].word && replay[spy].word!==word)
  await next('finish')
})
test('Impostor online: empate, eliminação, voto secreto, acerto e reinício',{timeout:120000},async t=>{
  const clients=await Promise.all(people.map((_,i)=>connect(t,i%2?other:url)))
  const [host]=clients
  const {code}=await host.request('create',people[0])
  for (let i=1;i<4;i++) assert.equal((await clients[i].request('join',{...people[i],code})).code,code)
  const everyone=predicate=>until(()=>clients.every(s=>s.r && predicate(s.r)))
  const phase=name=>everyone(r=>r.phase===name)
  const ok=async promise=>assert.deepEqual(await promise,{})
  await ok(host.request('select',{game:'impostor'}))
  await ok(host.request('start',{game:'impostor'}))
  await phase('cards')
  for(const action of ['kick','transfer']) {
    assert.match((await host.request(action,{target:host.players[1].id})).error,/já começou/)
  }
  assert.ok(clients.every(s=>s.r.spy===undefined && !s.r.word && !JSON.stringify(s.r).includes('token')))
  assert.ok((await host.play('voteStart')).error)
  await everyone(r=>Date.now()>=r.countdownUntil)
  await Promise.all(clients.map(s=>ok(s.play('open'))))
  await everyone(r=>r.open)
  const spy=clients.findIndex(s=>s.r.spy!==undefined)
  assert.equal(clients.filter(s=>s.r.spy!==undefined).length,1)
  const word=clients[(spy+1)%4].r.word
  assert.ok(word && clients.every((s,i)=>s.r.word===(i===spy?undefined:word)))
  await Promise.all(clients.map(s=>ok(s.play('hide'))))
  await phase('talk')
  assert.ok((await clients[1].play('voteStart')).error)
  await ok(host.play('voteStart'))
  await phase('vote')
  assert.ok((await host.play('tally')).error)
  assert.ok((await host.play('vote',0)).error)
  await Promise.all(clients.map((s,i)=>ok(s.play('vote',(i+1)%4))))
  assert.ok((await host.play('vote',2)).error)
  await everyone(r=>r.votes===4)
  await ok(host.play('tally'))
  await phase('verdict')
  assert.equal(host.r.suspect,-1)
  await ok(host.play('continue'))
  await phase('talk')
  const wrong=(spy+1)%4
  for(const target of [wrong,spy]) {
    await ok(host.play('voteStart'))
    await phase('vote')
    const ids=clients.map((_,i)=>i).filter(i=>!host.r.people[i].out)
    if (target===spy) assert.ok((await clients[wrong].play('vote',spy)).error)
    await Promise.all(ids.map(i=>ok(clients[i].play('vote',i===target?ids.find(j=>j!==target):target))))
    await everyone(r=>r.votes===ids.length)
    await ok(host.play('tally'))
    if (target===wrong) {
      await phase('verdict')
      assert.equal(host.r.suspect,wrong)
      assert.equal(host.r.spy,undefined)
      await ok(host.play('continue'))
      await phase('talk')
      assert.ok(host.r.people[wrong].out)
    }
  }
  await phase('guess')
  assert.equal(host.r.spy,spy)
  assert.ok((await clients[wrong].play('guess','teste')).error)
  await ok(clients[spy].play('guess',word))
  await phase('sealed')
  assert.ok(clients.every(s=>!s.r.word && !s.r.guess))
  assert.ok((await clients[wrong].play('show')).error)
  await ok(clients[spy].play('show'))
  await phase('result')
  assert.ok(clients.every(s=>s.r.guess===word && s.r.word===word))
  assert.ok(clients.every(s=>!s.chat.some(m=>m.event==='result')))
  await new Promise(resolve=>setTimeout(resolve,10000))
  await until(()=>clients.every(s=>s.chat.some(m=>m.event==='result'&&m.text.includes(people[spy].name))))
  await ok(host.play('again'))
  await phase('cards')
  assert.ok(clients.every(s=>!s.r.open && s.r.seen===0 && !s.r.people.some(p=>p.out)))
  await everyone(r=>Date.now()>=r.countdownUntil)
  await Promise.all(clients.map(s=>ok(s.play('open'))))
  await everyone(r=>r.open)
  assert.equal(clients.filter(s=>s.r.spy!==undefined).length,1)
  assert.ok(clients[spy].r.word && clients[spy].r.word!==word)
  await ok(host.request('finish'))
  await until(()=>clients.every(s=>s.r===null))
  await Promise.all(clients.map(s=>s.request('leave')))
})
