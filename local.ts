import 'dotenv/config'
import { createApi, createPool, attachLobby } from './backend.js'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 3000)
let local: import('embedded-postgres').default | undefined
async function database() {
  if (process.env.DATABASE_URL) return undefined
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) throw Error('Configure DATABASE_URL')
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
const pool = createPool(await database())
await pool.query('SELECT 1')
const app = createApi(pool)
const http = createServer(app)
const io = attachLobby(http, pool, '/api/socket-io/socket.io')
const vite = dev ? await (await import('vite')).createServer({
  server: { middlewareMode: true, hmr: { server: http, path: '/hmr' }, cors: false }
}) : undefined
app.use(vite?.middlewares ?? (await import('express')).default.static('dist/public'))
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
