import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {io} from 'socket.io-client'
import {setTimeout as pause} from 'node:timers/promises'

test('Corrente online com dicionário, bomba, eliminação e revanche',{timeout:55000},async t=>{
  const clients=[]
  let code
  for(const name of ['Ana','Bia']){
    const s=io(process.env.TEST_URL||'http://127.0.0.1:3000',{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    clients.push(s)
    t.after(()=>s.close())
    s.on('chain:view',r=>s.r=r)
    s.on('room:chat',c=>s.chat=c.messages)
    s.request=(op,data={})=>s.timeout(10000).emitWithAck('room',op,data)
    await once(s,'connect')
    const res=await s.request(code?'join':'create',{name,color:'#ff7788',code})
    assert.ok(res.code)
    code=res.code
    s.nick=name
  }
  async function wait(ok){
    for(let n=0;n<170;n++){
      if(clients.every(ok)) return
      await pause(100)
    }
    assert.fail(String(ok))
  }
  const [host,guest]=clients
  const game='corrente'
  assert.deepEqual(await host.request('select',{game}),{})
  const config=lives=>({settings:{lives}})
  assert.ok((await guest.request('configure',config(2))).error)
  assert.deepEqual(await host.request('configure',config(2)),config(2))
  assert.deepEqual(await host.request('configure',config(1)),config(1))
  assert.deepEqual(await host.request('start',{game}),{})
  await wait(s=>s.r?.rev===0)
  const r=host.r
  assert.deepEqual(r,guest.r)
  assert.ok(r.players.every(p=>p.lives===1&&!p.token))
  const word='amor bola casa dado escola faca gato hotel ilha jardim kart lua mar navio ovo pato queijo rato sol terra uva vaso web xícara yin zebra'.split(' ').find(w=>w[0].toUpperCase()===r.letter)
  const actor=clients.find(s=>s.nick===r.players[0].name)
  const play=(s,value)=>s.request('play',{id:r.id,action:'word',poll:s.r.rev,value})
  await pause(Math.max(0,r.starts-Date.now()+150))
  assert.ok((await play(clients.find(s=>s!==actor),word)).error)
  assert.match((await play(actor,word+'zxqzzzz')).error,/não encontrada/)
  assert.deepEqual(await play(actor,word),{})
  await wait(s=>s.r.rev===1)
  assert.equal(host.r.letter,word.at(-1).toUpperCase())
  await wait(s=>s.r.finished)
  assert.equal(host.r.turn,0)
  assert.equal(host.r.players[1].lives,0)
  await wait(s=>s.chat.some(m=>m.event==='result'&&m.text.includes(actor.nick)))
  assert.deepEqual(await host.request('play',{id:r.id,action:'again'}),{})
  await wait(s=>s.r && s.r.id!==r.id && s.r.words.length===0)
  await host.request('finish')
  await guest.request('leave')
  await host.request('leave')
})
