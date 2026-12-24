import { randomInt, randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { Server, Socket } from 'socket.io'

type Member = { code: string; token: string }
type Player = Member & { name: string; color: string }
const active = "seen > now() - interval '45 seconds'"
const missing = 'Sala não encontrada. Confira o código.'
class Invalid extends Error {}

export function attachRooms(io: Server, pool: pg.Pool) {
  const members = new Map<Socket, Member>()
  let schema: Promise<void> | undefined
  let timer: NodeJS.Timeout | undefined
  let syncing = false
  // A consulta sem parâmetros roda em uma única transação implícita do PostgreSQL.
  const setup = () => schema ??= pool.query(`
    SELECT pg_advisory_xact_lock(9318234);
    CREATE SCHEMA IF NOT EXISTS app_jogos;
    CREATE TABLE IF NOT EXISTS app_jogos.players (
      token uuid PRIMARY KEY, code char(6) NOT NULL, name text NOT NULL,
      color char(7) NOT NULL, joined timestamptz DEFAULT now(), seen timestamptz DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS players_code ON app_jogos.players(code);
    DELETE FROM app_jogos.players WHERE seen < now() - interval '1 hour'
  `).then(()=>{}).catch(error=>{ schema = undefined; throw error })

  async function enter(action: string, data: Partial<Player>): Promise<Member> {
    await setup()
    if (action === 'resume') {
      if (typeof data.token !== 'string' || !/^[a-f0-9-]{36}$/.test(data.token)) throw new Invalid(missing)
      const result = await pool.query(`UPDATE app_jogos.players SET seen=now()
        WHERE token=$1 AND ${active} RETURNING code, token`, [data.token])
      if (!result.rowCount) throw new Invalid('Sua sessão expirou. Entre novamente.')
      return result.rows[0]
    }
    const name = typeof data.name === 'string' ? data.name.trim() : ''
    if (!name || name.length > 20 || typeof data.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(data.color))
      throw new Invalid('Confira seu nome e sua cor.')
    const creating = action === 'create'
    if (!creating && (action !== 'join' || typeof data.code !== 'string' || !/^\d{6}$/.test(data.code)))
      throw new Invalid('Digite os seis números da sala.')
    const db = await pool.connect()
    try {
      await db.query('BEGIN')
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = creating ? String(randomInt(1000000)).padStart(6,'0') : data.code!
        // Serializa criação e entrada pelo mesmo código, inclusive em instâncias diferentes.
        await db.query('SELECT pg_advisory_xact_lock(7821, $1::int)', [code])
        const exists = await db.query(`SELECT 1 FROM app_jogos.players WHERE code=$1 AND ${active} LIMIT 1`,[code])
        if (creating && exists.rowCount) continue
        if (!creating && !exists.rowCount) throw new Invalid(missing)
        const token = randomUUID()
        await db.query('INSERT INTO app_jogos.players(token,code,name,color) VALUES($1,$2,$3,$4)',[token,code,name,data.color])
        await db.query('COMMIT')
        return { code, token }
      }
      throw Error('codes')
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    } finally { db.release() }
  }

  async function sync() {
    if (syncing || !members.size) return
    syncing = true
    try {
      const list = [...members.values()]
      await pool.query(`UPDATE app_jogos.players SET seen=now()
        WHERE token=ANY($1::uuid[]) AND ${active}
        AND seen < now() - interval '8 seconds'`, [list.map(p=>p.token)])
      const { rows } = await pool.query<Player>(`SELECT code,token,name,color FROM app_jogos.players
        WHERE code=ANY($1::char(6)[]) AND ${active} ORDER BY joined,token`, [[...new Set(list.map(p=>p.code))]])
      for (const [socket, member] of members) {
        if (!list.includes(member)) continue
        const players = rows.filter(p=>p.code===member.code)
        if (!players.some(p=>p.token===member.token)) {
          remove(socket)
          socket.emit('room:expired')
          continue
        }
        const roster = players.map(({name,color,token})=>({name,color,me:token===member.token}))
        const signature = JSON.stringify(roster)
        if (socket.data.last !== signature) {
          socket.data.last = signature
          socket.emit('room:players', roster)
        }
      }
    } catch { console.error('Erro ao atualizar salas') }
    finally { syncing = false }
  }

  function remove(socket: Socket) {
    members.delete(socket)
    socket.data.last = undefined
    if (!members.size) {
      clearInterval(timer)
      timer = undefined
    }
  }
  io.on('connection', socket=>{
    socket.on('disconnect', ()=>remove(socket))
    socket.on('room', async (action, data, ack)=>{
      if (typeof ack !== 'function') return
      if (socket.data.busy || (action !== 'leave' && Date.now() < socket.data.next))
        return ack({error:'Aguarde um instante e tente novamente.'})
      socket.data.busy = true
      socket.data.next = Date.now()+300
      try {
        const current = members.get(socket)
        if (action === 'leave') {
          if (current) await pool.query('DELETE FROM app_jogos.players WHERE token=$1',[current.token])
          remove(socket)
          ack({})
        } else {
          const member = current ?? await enter(action,data ?? {})
          if (!socket.connected) return
          members.set(socket,member)
          timer ??= setInterval(sync, 2000)
          ack(member)
        }
        void sync()
      } catch (error) {
        if (!(error instanceof Invalid)) console.error('Erro de sala', (error as NodeJS.ErrnoException).code)
        ack({error:error instanceof Invalid ? error.message : 'Não foi possível acessar a sala. Tente novamente.',
             expired:action==='resume' && error instanceof Invalid})
      } finally { socket.data.busy = false }
    })
  })
}
