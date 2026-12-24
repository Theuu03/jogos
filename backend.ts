import express from 'express'
import type { Server as HttpServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { Server } from 'socket.io'
import pg from 'pg'

export function createPool(options?: pg.PoolConfig) {
  const connectionString = process.env.DATABASE_URL
  if (!options && !connectionString) throw Error('Configure DATABASE_URL')
  const pool = new pg.Pool({
    ...(options ?? { connectionString, ssl: { rejectUnauthorized: true } }),
    max: 3, connectionTimeoutMillis: 4000, query_timeout: 5000, allowExitOnIdle: true
  })
  pool.on('error', () => console.error('PostgreSQL indisponível'))
  return pool
}

export function createApi(pool: pg.Pool) {
  const app = express()
  app.get(['/health', '/api/status'], async (_, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      await pool.query('SELECT 1')
      res.json({ database: true })
    } catch {
      res.status(503).json({ database: false })
    }
  })
  return app
}

export function attachLobby(http: HttpServer, pool: pg.Pool, path = '/socket.io') {
  const io = new Server(http, {
    path, transports: ['websocket'], maxHttpBufferSize: 8192,
    allowRequest(req, done) {
      const origin = req.headers.origin
      done(null, !origin || ['http://', 'https://'].some(prefix => origin === prefix + req.headers.host))
    }
  })
  const id = randomUUID()
  const sockets = io.of('/').sockets
  let timer: NodeJS.Timeout | undefined
  let ready = false
  let pending = false
  let running = false
  let previous = -1

  async function refresh() {
    pending = true
    if (running) return
    running = true
    try {
      while (pending) {
        pending = false
        if (!ready) {
          await pool.query(`
            CREATE SCHEMA IF NOT EXISTS app_jogos;
            CREATE TABLE IF NOT EXISTS app_jogos.presence (
              instance uuid PRIMARY KEY, sessions integer NOT NULL, updated timestamptz NOT NULL
            );
            DELETE FROM app_jogos.presence WHERE updated < now() - interval '1 day'
          `)
          ready = true
        }
        if (!sockets.size) {
          await pool.query('DELETE FROM app_jogos.presence WHERE instance = $1', [id])
          continue
        }
        await pool.query(`
          INSERT INTO app_jogos.presence VALUES ($1, $2, now())
          ON CONFLICT (instance) DO UPDATE SET sessions = excluded.sessions, updated = now()
        `, [id, sockets.size])
        const { rows } = await pool.query(`
          SELECT sum(sessions)::int AS total FROM app_jogos.presence
          WHERE updated > now() - interval '20 seconds'
        `)
        if (!pending && previous !== rows[0].total) {
          previous = rows[0].total
          io.emit('presence', previous)
        }
      }
    } catch (error) {
      console.error('Falha na presença', (error as NodeJS.ErrnoException).code)
    } finally {
      running = false
    }
  }

  io.on('connection', socket => {
    previous = -1
    timer ??= setInterval(refresh, 3000)
    void refresh()
    socket.on('disconnect', () => {
      if (!sockets.size) {
        clearInterval(timer)
        timer = undefined
      }
      void refresh()
    })
    socket.on('ping:lobby', ack => { if (typeof ack === 'function') ack() })
  })
  return io
}
