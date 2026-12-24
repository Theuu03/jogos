import 'dotenv/config'
import express from 'express'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Server } from 'socket.io'
import pg from 'pg'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 3000)
const app = express()
const http = createServer(app)
const io = new Server(http, {
  allowRequest(req, done) {
    const origin = req.headers.origin
    done(null, !origin || ['http://', 'https://'].some(prefix => origin === prefix + req.headers.host))
  }
})
let local: import('embedded-postgres').default | undefined
async function database() {
  if (process.env.DATABASE_URL) return { connectionString: process.env.DATABASE_URL }
  if (process.env.NODE_ENV === 'production' || process.env.RENDER) throw Error('Configure DATABASE_URL')
  mkdirSync('.local', { recursive: true })
  const key = '.local/password'
  if (!existsSync(key)) writeFileSync(key, randomBytes(24).toString('hex'), { mode: 0o600 })
  const options = { port: 55432, user: 'postgres', password: readFileSync(key, 'utf8') }
  const { default: Postgres } = await import('embedded-postgres')
  local = new Postgres({ ...options, databaseDir: '.local/db', persistent: true,
    authMethod: 'scram-sha-256', postgresFlags: ['-h', '127.0.0.1'],
    initdbFlags: ['--locale=C', '--encoding=UTF8'] })
  if (!existsSync('.local/db/PG_VERSION')) await local.initialise()
  await local.start()
  return { ...options, host: '127.0.0.1', database: 'postgres' }
}
const pool = new pg.Pool({ ...await database(), connectionTimeoutMillis: 4000, query_timeout: 5000 })
pool.on('error', err => console.error(err.message))
await pool.query('SELECT 1')
app.get(['/health', '/api/status'], async (_, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    await pool.query('SELECT 1')
    res.json({ database: true })
  } catch {
    res.status(503).json({ database: false })
  }
})
io.on('connection', socket => {
  const broadcast = () => io.emit('presence', io.of('/').sockets.size)
  broadcast()
  socket.on('disconnect', broadcast)
  socket.on('ping:lobby', ack => { if (typeof ack === 'function') ack() })
})
const vite = dev ? await (await import('vite')).createServer({
  server: { middlewareMode: true, hmr: { server: http, path: '/hmr' }, cors: false }
}) : undefined
app.use(vite?.middlewares ?? express.static('dist/public'))
http.listen(port, process.env.HOST || '0.0.0.0', () => console.log('AppJogos http://localhost:' + port))
async function shutdown() {
  await vite?.close()
  await io.close()
  await pool.end()
  await local?.stop()
  process.exit()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
