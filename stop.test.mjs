import test from 'node:test'
import assert from 'node:assert/strict'
import {io} from 'socket.io-client'
import {once} from 'node:events'

const delay=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)))
async function until(fn){
  for(let i=0;i<350;i++) {
    if(fn())return
    await delay(40)
  }
  assert.fail(String(fn))
}

test('Stop online: configuração, privacidade, unanimidade, votos e placar',{timeout:110000},async t=>{
  const url=process.env.TEST_URL||'http://127.0.0.1:3000'
  const clients=[]
  for(const origin of [url,process.env.SECOND_URL||url,url]) {
    const s=io(origin,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    clients.push(s)
    t.after(()=>s.close())
    s.on('room:match',m=>{s.match=m})
    s.on('stop:view',r=>{s.r=r})
    s.on('room:chat',data=>s.chat=data.messages)
    s.room=(action,data={})=>s.timeout(8000).emitWithAck('room',action,data)
    s.act=(action,answers,votes)=>s.timeout(8000).emitWithAck('stop:move',{action,id:s.r.id,answers,votes,index:s.r.index})
    await once(s,'connect')
  }
  const [a,b,c]=clients
  const profile={name:'Ana',color:'#ccddff'}
  const {code}=await a.room('create',profile)
  await b.room('join',{...profile,name:'Bia',code})
  await c.room('join',{...profile,name:'Caio',code})
  const all=fn=>until(()=>clients.every(fn))
  assert.deepEqual(await a.room('select',{game:'stop'}),{})
  await all(s=>s.match?.settings)
  const defaults=a.match.settings
  assert.equal(defaults.categories.length,7)
  const settings={...defaults,categories:[...defaults.categories,'Personalizada'],enabled:['Personalizada'],letters:['A']}
  assert.ok((await b.room('configure',{settings})).error)
  assert.ok((await a.room('configure',{settings:{...settings,letters:[]}})).error)
  assert.deepEqual((await a.room('configure',{settings})).settings,settings)
  await all(s=>s.match.settings.enabled[0]==='Personalizada')
  assert.deepEqual(await a.room('start',{game:'stop'}),{})
  await all(s=>s.r?.phase==='write')
  assert.equal(a.r.letter,'A')
  assert.ok((await a.room('configure',{settings})).error)
  assert.ok((await a.act('stop',['Azul'])).error)
  assert.ok((await c.act('close',[''])).error)
  await Promise.all([a.act('draft',['Água']),b.act('draft',['agua']),c.act('draft',['A'])])
  await until(()=>a.r.own?.[0]==='Água')
  assert.ok(!JSON.stringify(b.r).includes('Água'))
  await delay(a.r.unlocks+100-Date.now())
  assert.ok((await c.act('stop',['A'])).error)
  assert.ok((await c.act('stop',['Bola'])).error)
  await a.act('close',['Água'])
  await a.act('close',['Água'])
  await all(s=>s.r.closeVotes===1)
  await b.act('close',['agua'])
  await all(s=>s.r.closeVotes===2 && s.r.phase==='write')
  await c.act('close',['A'])
  await all(s=>s.r.phase==='closed')
  await all(s=>s.r.phase==='vote')
  assert.equal(a.r.groups.length,2)
  assert.equal(b.r.groups[0].authors.length,2)
  assert.equal(b.r.groups[1].text,'A')
  assert.deepEqual(await a.act('confirm',undefined,[true,false]),{})
  await all(s=>s.r.confirmed===1)
  assert.ok((await a.act('confirm',undefined,[false,true])).error)
  await b.act('confirm',undefined,[true,true])
  await all(s=>s.r.confirmed===2)
  assert.ok(!a.r.groups.some(g=>'points' in g))
  const lastVote=Date.now()
  await c.act('confirm',undefined,[false,true])
  await all(s=>s.r.confirmed===3)
  await all(s=>s.r.phase==='points')
  assert.ok(Date.now()-lastVote<3000)
  assert.deepEqual(c.r.groups.map(g=>g.points),[5,0])
  await all(s=>s.r.phase==='final')
  assert.deepEqual(b.r.totals,[[5,5,0]])
  const id=a.r.id
  assert.deepEqual(await a.room('play',{action:'again',id}),{})
  await all(s=>s.r.id!==id && s.r.letter==='A')
  await all(s=>s.chat?.filter(m=>m.event==='start').length===2)
  for(const s of clients){
    const results=s.chat.filter(m=>m.event==='result')
    assert.equal(results.length,1)
    assert.match(results[0].text,/Stop.*Empate.*Ana.*Bia/)
  }
  await a.room('finish')
  await all(s=>s.r===null)
  const expanded={...settings,letters:['A','B']}
  assert.deepEqual((await a.room('configure',{settings:expanded})).settings,expanded)
  assert.deepEqual(await a.room('start',{game:'stop'}),{})
  await all(s=>s.r?.letter==='B')
  await a.room('finish')
  await all(s=>s.r===null)
  for(const s of clients) await s.room('leave')
})
