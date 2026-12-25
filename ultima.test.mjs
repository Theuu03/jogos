import test from 'node:test'
import assert from 'node:assert/strict'
import {io} from 'socket.io-client'
import {once} from 'node:events'
const base=process.env.TEST_URL||'http://127.0.0.1:3000'
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(fn){
  for(let i=0;i<120;i++){
    if(fn()) return
    await wait(80)
  }
  assert.fail(String(fn))
}
test('Última! · privacidade, configurações, compra e +8 entre servidores',{timeout:70000},async t=>{
  const clients=[]
  for(const name of ['Ana','Bia','Caio']){
    const s=io(name==='Bia'?process.env.SECOND_URL||base:base,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    t.after(()=>s.close())
    s.on('cards:view',r=>s.r=r)
    s.on('room:match',m=>s.match=m)
    s.on('room:round',data=>assert.equal(data,null))
    s.request=(action,data)=>s.timeout(8000).emitWithAck('room',action,data)
    s.play=(action,value)=>s.request('play',{action,value,id:s.r.id,poll:s.r.rev})
    await once(s,'connect')
    s.member=await s.request(clients.length?'join':'create',{name,color:'#ffaa33',code:clients[0]?.member.code})
    assert.ok(s.member.token)
    clients.push(s)
  }
  const [host,b]=clients
  const all=fn=>until(()=>clients.every(fn))
  const ok=async p=>assert.deepEqual(await p,{})
  const game='ultima'
  await ok(host.request('select',{game}))
  const settings={regular:3,special:2}
  assert.ok((await b.request('configure',{settings})).error)
  assert.deepEqual(await host.request('configure',{settings}),{settings})
  await all(s=>s.match?.deal?.special===2)
  await ok(host.request('start',{game}))
  await all(s=>s.r?.hand.length===5)
  const ids=new Set()
  for(const s of clients){
    assert.equal(s.r.remaining,74)
    assert.equal(s.r.hand.filter(c=>c.value==='+4').length,2)
    assert.ok(!JSON.stringify(s.r).match(/hands|stock|token/))
    for(const p of s.r.players) assert.deepEqual(Object.keys(p).sort(),['color','count','id','name'])
    s.r.hand.forEach(c=>ids.add(c.id))
  }
  assert.equal(ids.size,15)
  const [a,next,third]=clients.map((_,i)=>clients.find(s=>s.r.me===(host.r.turn+i)%3))
  assert.ok((await next.play('buy')).error)
  assert.ok((await a.play('card',next.r.hand[0].id)).error)
  const old={action:'buy',id:a.r.id,poll:a.r.rev}
  await ok(a.play('buy'))
  assert.ok((await a.request('play',old)).error)
  await all(s=>s.r.rev===1)
  assert.equal(a.r.hand.length,6)
  const wild=s=>s.r.hand.find(c=>c.color==='preto').id
  await ok(a.play('card',wild(a)))
  await all(s=>s.r.debt===4)
  await ok(next.play('card',wild(next)))
  await all(s=>s.r.debt===8)
  await ok(third.play('buy'))
  await all(s=>s.r.phase==='color')
  assert.equal(third.r.hand.length,13)
  assert.ok((await a.play('color','azul')).error)
  await ok(next.play('color','azul'))
  await all(s=>s.r.suit==='azul' && s.r.turn===a.r.me)
  await wait(20500)
  await all(s=>s.r.turn===next.r.me)
  assert.equal(a.r.hand.length,7)
  await ok(host.request('finish'))
  await all(s=>s.r===null)
  await Promise.all(clients.map(s=>s.request('leave')))
})
