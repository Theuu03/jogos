import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { io } from 'socket.io-client'
import { randomInt } from 'node:crypto'
import pg from 'pg'

// Execute após o build, apontando TEST_DATABASE_URL para o banco de testes.
test('Duas instâncias tentam reservar o mesmo código simultaneamente',
  {skip:!process.env.TEST_DATABASE_URL, timeout:20000},async t=>{
    const {attachRooms}=await import('./dist/rooms.js')
    const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL})
    const servers=[]
    const clients=[]
    const first=String(randomInt(1000000)).padStart(6,'0')
    t.after(async()=>{
      for (const c of clients) c.close()
      for (const s of servers) await s.close()
      await pool.end()
    })
    for (let i=0;i<2;i++) {
      const http=createServer()
      const server=new Server(http)
      servers.push(server)
      let attempts=0
      attachRooms(server,pool,undefined,()=>attempts++===0?first:String(randomInt(1000000)).padStart(6,'0'))
      http.listen(0,'127.0.0.1')
      await once(http,'listening')
      const c=io('http://127.0.0.1:'+http.address().port,{transports:['websocket']})
      clients.push(c)
      await once(c,'connect')
    }
    const rooms=await Promise.all(clients.map(c=>c.timeout(8000).emitWithAck('room','create',{name:'Teste',color:'#123456'})))
    const codes=rooms.map(m=>m.code)
    for(const code of codes) assert.match(code,/^\d{6}$/)
    assert.notEqual(...codes)
    assert.ok(codes.includes(first))
    await Promise.all(clients.map(c=>c.timeout(3000).emitWithAck('room','leave',{})))
  })
