import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {io} from 'socket.io-client'

const url=process.env.TEST_URL||'http://127.0.0.1:3000'
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(fn){
  for(let i=0;i<100;i++){
    if(fn()) return
    await wait(80)
  }
  assert.fail(String(fn))
}
test('Chat da sala · identidades, respostas, isolamento, histórico e resultado',{timeout:65000},async t=>{
  async function connect(origin=url){
    const s=io(origin,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    t.after(()=>s.close())
    s.on('room:chat',data=>s.log=data.messages)
    s.on('cards:view',r=>s.game=r)
    s.room=(action,data)=>s.timeout(7000).emitWithAck('room',action,data)
    s.say=data=>s.timeout(7000).emitWithAck('chat:send',data)
    await once(s,'connect')
    return s
  }
  const a=await connect(),b=await connect(process.env.SECOND_URL||url),c=await connect()
  const profile={name:'Ana',color:'#11aa77'}
  assert.ok((await a.say({text:'fora'})).error)
  const {code}=await a.room('create',profile)
  const member=await b.room('join',{...profile,code,name:'Bia'})
  await c.room('create',{...profile,name:'Caio'})
  await until(()=>a.log?.length===2&&c.log?.length===1)
  assert.ok((await b.say({text:' '})).error)
  assert.ok((await b.say({text:'x'.repeat(501)})).error)
  assert.ok((await b.say({text:'oi',reply:400})).error)
  assert.deepEqual(await b.say({text:'oi',name:'Ana',author:'falso'}),{})
  await until(()=>a.log.at(-1).text==='oi')
  const m=a.log.at(-1)
  assert.equal(m.name,'Bia')
  assert.ok(m.at && m.author!==member.token && m.author!=='falso')
  await a.say({text:'olá',reply:m.id})
  await until(()=>b.log?.at(-1).reply===m.id)
  b.close()
  const resumed=await connect()
  await resumed.room('resume',member)
  await until(()=>resumed.log?.at(-1).reply===m.id)
  assert.equal(resumed.log.filter(m=>m.event==='join').length,2)
  await a.room('select',{game:'ultima'})
  await a.room('start',{game:'ultima'})
  await until(()=>a.game && a.log.at(-1).event==='start')
  assert.match(a.log.at(-1).text,/Última/)
  await resumed.say({text:'na partida'})
  await until(()=>a.log.at(-1).text==='na partida')
  await resumed.room('leave')
  await until(()=>a.log.some(m=>m.event==='result'))
  assert.match(a.log.at(-1).text,/Última.*Ana/)
  assert.ok(a.log.some(m=>m.event==='leave'&&m.text.includes('Bia')))
  await a.room('finish')
  await a.say({text:'lobby'})
  await until(()=>a.log.at(-1).text==='lobby')
  assert.equal(a.log.filter(m=>m.event==='result').length,1)
  for(let i=1;i<=51;i++) assert.deepEqual(await a.say({text:'msg '+i}),{})
  await until(()=>a.log.at(-1).text==='msg 51')
  assert.equal(a.log.length,50)
  assert.equal(a.log[0].text,'msg 2')
  assert.equal(c.log.length,1)
  await a.room('leave')
  await c.room('leave')
})
