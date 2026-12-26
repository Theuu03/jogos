import type {Chain} from './corrente.js'
import type pg from 'pg'
import {reviewAt,standings,type Alphabet} from './alphabet-model.js'
import {phaseAt,stopView,type StopRound} from './stop.js'
import type {Cards} from './ultima.js'
import {pairRanking,type Round} from './impostor.js'

export type ChatMessage={
  id:number; at:number; text:string; author?:string; name?:string; reply?:number
  event?:'join'|'leave'|'start'|'result'
}
export const chatLimit=50

// A linha da sala serializa os envios, inclusive entre instâncias diferentes.
export async function appendChat(db:pg.PoolClient|pg.Pool,code:string,
  message:Omit<ChatMessage,'id'|'at'>,resultId?:string){
  await db.query(`UPDATE app_jogos.matches SET
    chat=(CASE WHEN jsonb_array_length(chat)>=$3 THEN chat - 0 ELSE chat END)
      || jsonb_build_array($2::jsonb || jsonb_build_object('id',chat_seq+1,'at',floor(extract(epoch FROM clock_timestamp())*1000))),
    chat_seq=chat_seq+1, chat_result=coalesce($4,chat_result)
    WHERE code=$1 AND ($4::text IS NULL OR (round->>'id'=$4 AND chat_result IS DISTINCT FROM $4))`,
    [code,message,chatLimit,resultId])
}

function podium(game:string,ranking:{points:number;name:string}[]){
  const best=Math.max(...ranking.map(p=>p.points))
  if(!best) return game+' · Ninguém pontuou.'
  const names=ranking.filter(p=>p.points===best).map(p=>p.name)
  return game+' · '+(names.length===1?names[0]+' venceu!':'Empate entre '+names.join(', '))+' · '+best+' pts'
}

export function outcome(r:Round|Alphabet|StopRound|Cards|Chain,now:number){
  if(!('kind' in r)){
    if(r.phase!=='result'||now<(r.resultAt??0)) return
    if(r.pairs) return podium('Impostor · Duplas',pairRanking(r))+' · '+r.people[r.spy].name+(r.spy===r.suspect?' foi descoberto!':' venceu como impostor!')
    const clean=(s:string)=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    return 'Impostor · '+(clean(r.word)===clean(r.guess!)?r.people[r.spy].name+' venceu como impostor!':
      'Os inocentes venceram! '+r.people.filter((_,i)=>i!==r.spy).map(p=>p.name).join(', '))
  }
  if(r.kind==='corrente'){
    if(!r.finished||now<r.starts) return
    return 'Corrente · '+(r.turn<0?'Partida encerrada':r.players[r.turn].name+' venceu!')
  }
  if(r.kind==='ultima'){
    if(r.phase!=='final'||now<(r.readyAt??0)) return
    const winner=r.winners[0]??r.players.findIndex((_,i)=>!r.left.includes(i))
    return 'Última! · '+(winner<0?'Partida encerrada':r.players[winner].name+' venceu!')
  }
  if(r.kind==='alfabeto'){
    if(now<r.ends||reviewAt(r,now)) return
    return podium('Alfabeto',standings(r,true))
  }
  if(phaseAt(r,now).phase!=='final') return
  const totals=stopView(r,r.players[0].id,now).totals!
  return podium('Stop',r.players.map((p,i)=>({name:p.name,points:totals.reduce((sum,row)=>sum+row[i],0)})))
}
