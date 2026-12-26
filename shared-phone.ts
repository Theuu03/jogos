import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { draw, Invalid, move, view, type Person, type Round, type Move } from './impostor.js'

type Request = Move & { key?:string; variant?:string; people?:Person[] }

// Uma chave privada por partida compartilhada. O aparelho só recebe a carta da vez.
export async function sharedPhone(pool:Pool,data:Request) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    let key = data.key
    let round:Round
    if (data.action==='start') {
      if (!Array.isArray(data.people)) throw new Invalid('Confira os jogadores.')
      const people = data.people.map(p=>{
        if (!p || typeof p.name!=='string' || !p.name.trim() || p.name.length>20 ||
            typeof p.color!=='string' || !/^#[a-f0-9]{6}$/i.test(p.color)) throw new Invalid('Confira os perfis.')
        return {name:p.name.trim(),color:p.color}
      })
      key=randomUUID()
      round=await draw(db,people,undefined,data.variant)
      await db.query('INSERT INTO app_jogos.shared_phone(id,state) VALUES($1,$2)',[key,round])
    } else {
      if (typeof key!=='string' || !/^[0-9a-f-]{36}$/.test(key)) throw new Invalid('Sessão inválida.')
      const result = await db.query(`SELECT state FROM app_jogos.shared_phone
        WHERE id=$1 AND updated>now()-interval '1 day' FOR UPDATE`,[key])
      if (!result.rowCount) throw new Invalid('A partida expirou.')
      round=result.rows[0].state
      if (data.action==='finish') {
        await db.query('DELETE FROM app_jogos.shared_phone WHERE id=$1',[key])
        await db.query('COMMIT')
        return {}
      }
      if (data.action==='again' && round.phase==='result' && data.id===round.id) {
        round=await draw(db,round.people,round)
      } else if (data.action!=='resume') move(round,data,0,true,true)
      await db.query('UPDATE app_jogos.shared_phone SET state=$2,updated=now() WHERE id=$1',[key,round])
    }
    await db.query('COMMIT')
    return {key,round:view(round,-1,true),serverTime:Date.now()}
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally { db.release() }
}
