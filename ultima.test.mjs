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
test('Última! · privacidade, distribuição das pretas e efeitos entre servidores',{timeout:70000},async t=>{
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
  const settings={regular:3,special:18,cut:true}
  assert.ok((await b.request('configure',{settings})).error)
  assert.deepEqual(await host.request('configure',{settings}),{settings})
  await all(s=>s.match?.deal?.special===18)
  await ok(host.request('start',{game}))
  await all(s=>s.r?.hand.length===21)
  const ids=new Set()
  for(const s of clients){
    assert.equal(s.r.remaining,70)
    assert.equal(s.r.hand.filter(c=>c.color==='preto').length,18)
    assert.ok(!JSON.stringify(s.r).match(/hands|stock|token/))
    for(const p of s.r.players) assert.deepEqual(Object.keys(p).sort(),['color','count','id','name'])
    s.r.hand.forEach(c=>ids.add(c.id))
  }
  assert.equal(ids.size,63)
  const [a,next,third]=clients.map((_,i)=>clients.find(s=>s.r.me===(host.r.turn+i)%3))
  await all(s=>s.r.cut && Date.now()>=s.r.readyAt)
  assert.ok((await next.play('buy')).error)
  assert.ok((await a.play('card',next.r.hand[0].id)).error)
  const old={action:'buy',id:a.r.id,poll:a.r.rev}
  await ok(a.play('buy'))
  assert.ok((await a.request('play',old)).error)
  await all(s=>s.r.rev===1)
  assert.equal(a.r.hand.length,22)
  const drawn=a.r.hand.at(-1)
  assert.ok(!ids.has(drawn.id))
  for(const other of [next,third]){
    assert.equal(other.r.players[a.r.me].count,22)
    assert.equal(other.r.hand.length,21)
    assert.ok(!JSON.stringify(other.r).includes(JSON.stringify(drawn)))
  }
  const wild=['+2','link','rain','block','reverse'].map(v=>a.r.hand.find(c=>c.value===v)).find(Boolean)
  await ok(a.play('card',wild.id))
  await all(s=>s.r.scene?.effect===wild.value && Date.now()>=s.r.readyAt)
  if(wild.value==='+2'||wild.value==='link'){
    const targets=wild.value==='+2'?[third.r.me]:[a.r.me,next.r.me]
    assert.ok((await next.play('pick',targets)).error)
    await ok(a.play('pick',targets))
  }
  await all(s=>s.r.phase==='color' && Date.now()>=s.r.readyAt)
  if(wild.value==='+2') assert.equal(third.r.hand.length,23)
  if(wild.value==='link') assert.equal(third.r.links.length,1)
  assert.ok((await next.play('color','azul')).error)
  await ok(a.play('color','azul'))
  const after=['block','reverse'].includes(wild.value)?third:next
  await all(s=>s.r.suit==='azul' && s.r.turn===after.r.me)
  const count=after.r.hand.length
  await wait(after.r.deadline-Date.now()+500)
  await all(s=>s.r.turn!==after.r.me)
  assert.equal(after.r.hand.length,count+2)
  await ok(host.request('finish'))
  await all(s=>s.r===null)
  await Promise.all(clients.map(s=>s.request('leave')))
})
