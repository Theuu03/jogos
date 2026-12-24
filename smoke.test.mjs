import test from 'node:test'
import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { once } from 'node:events'
const url = process.env.TEST_URL || 'http://127.0.0.1:3000'
test('Lobby, PostgreSQL e presença em tempo real', { timeout: 30000 }, async t => {
  assert.match(await (await fetch(url)).text(), /Algum Jogo/)
  assert.equal((await (await fetch(url + '/api/status')).json()).database, true)
  const connect = () => {
    const s = io(url, { path: '/api/socket-io', addTrailingSlash: false, transports: ['websocket'], forceNew: true })
    t.after(() => s.close())
    return s
  }
  const first = connect()
  const [count] = await once(first, 'presence')
  const joined = once(first, 'presence')
  const second = connect()
  assert.deepEqual(await joined, [count + 1])
  await first.timeout(3000).emitWithAck('ping:lobby')
  const left = once(first, 'presence')
  second.close()
  assert.deepEqual(await left, [count])
})
