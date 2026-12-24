import test from 'node:test'
import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { once } from 'node:events'

const url = process.env.TEST_URL || 'http://127.0.0.1:3000'
test('Salas: validação, entrada, isolamento, reconexão e saída', {timeout:35000},async t=>{
  async function connect(origin=url) {
    const socket = io(origin,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    t.after(()=>socket.close())
    await once(socket,'connect')
    socket.on('room:players', players=>{socket.players=players})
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
  const c = await connect()
  assert.notEqual((await c.request('create',profile)).code,first.code)
  await waitFor(c,1)
  b.close()
  const d = await connect()
  assert.equal((await d.request('resume',{token:join.token})).code,first.code)
  await waitFor(d,2)
  await d.request('leave')
  await waitFor(a,1)
  await a.request('leave')
  await c.request('leave')
  const e = await connect()
  assert.match((await e.request('join',{...profile,code:first.code})).error,/não encontrada/)
  const f = await connect()
  assert.match((await f.request('join',{...profile,code:'12345'})).error,/seis/)
})
