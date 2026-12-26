import { randomInt, randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import {countdownMs} from './games.js'

export class Invalid extends Error {}
export type Person = { name:string; color:string; token?:string }
export type Phase = 'cards'|'talk'|'vote'|'verdict'|'guess'|'sealed'|'result'|'cancelled'
export type Round = {
  countdownUntil?:number
  resultAt?:number
  id:string; people:Person[]; word:string; spy:number; phase:Phase
  seen:number[]; open:number[]; eliminated:number[]; poll:number; order?:number[]
  votes:Record<number,number>; suspect?:number; guess?:string
}
export type Move = { id:string; action:string; value?:unknown; poll:number; turn:number }

export async function draw(db:PoolClient,people:Person[],previous?:Round):Promise<Round> {
  if (people.length<3) throw new Invalid('O Impostor precisa de pelo menos três pessoas.')
  const {rows} = await db.query('SELECT word FROM app_jogos.words ORDER BY (word = $1) ASC, random() LIMIT 1',[previous?.word??''])
  if (!rows.length) throw new Invalid('O banco de palavras está vazio.')
  // No celular compartilhado a ordem é fixa. Na sala, a lista pode mudar.
  const lastToken=previous?.people[previous.spy].token
  const excluded=lastToken ? people.findIndex(p=>p.token===lastToken) : previous?.spy
  const candidates=people.map((_,i)=>i).filter(i=>i!==excluded)
  return {
    id:randomUUID(),people:people.map(({name,color,token})=>({name,color,token})),
    word:rows[0].word, spy:candidates[randomInt(candidates.length)], phase:'cards',
    countdownUntil:Date.now()+countdownMs,seen:[],open:[],eliminated:[],poll:0,votes:{}
  }
}

function active(r:Round) {
  return r.people.map((_,i)=>i).filter(i=>!r.eliminated.includes(i))
}
function startClues(r:Round) {
  const order=active(r).filter(i=>i!==r.spy)
  for(let i=order.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[order[i],order[j]]=[order[j],order[i]]
  }
  // Todas as posições depois da primeira têm a mesma chance.
  order.splice(randomInt(1,order.length+1),0,r.spy)
  r.order=order
  r.phase='talk'
}
function phoneTurn(r:Round) {
  const next=r.people.findIndex((_,i)=>!r.seen.includes(i))
  return next===-1?r.people.length:next
}
export function interrupted(r:Round,tokens:string[]) {
  if (r.phase==='result') return false
  const needed = ['guess','sealed'].includes(r.phase) ? [r.spy] : active(r)
  return needed.some(i=>!tokens.includes(r.people[i].token!))
}
export function move(r:Round,m:Move,actor:number,leader:boolean,local:boolean) {
  const {action,value} = m
  if(Date.now()<(r.countdownUntil??0)) throw new Invalid('Aguarde a contagem regressiva.')
  const turn = local ? phoneTurn(r) : actor
  const alive = active(r)
  if (m.id!==r.id || m.poll!==r.poll || (local && m.turn!==turn)) throw new Invalid('Essa etapa já passou.')
  if (r.phase==='cards' && action==='review') {
    const who=local?value:actor
    if(typeof who!=='number'||!r.seen.includes(who)|| (local && (r.open.length || who>=turn)))
      throw new Invalid('Não é possível rever essa carta agora.')
    r.seen=r.seen.filter(i=>i!==who)
    if(!local) r.open.push(actor)
    return
  }
  if (r.phase==='cards' && r.people[turn] && !r.seen.includes(turn)) {
    if (action==='open' && !r.open.includes(turn)) {
      r.open.push(turn)
      return
    }
    if (action==='hide' && r.open.includes(turn)) {
      r.open = r.open.filter(i=>i!==turn)
      r.seen.push(turn)
      if (r.seen.length===r.people.length) startClues(r)
      return
    }
  }
  if (leader && action==='reveal' && ((local && r.phase==='talk') || r.phase==='verdict')) {
    r.phase='guess'
    return
  }
  if (!local && leader && action==='voteStart' && r.phase==='talk') {
    r.poll++
    r.votes={}
    r.phase='vote'
    return
  }
  if (!local && r.phase==='vote') {
    if (action==='vote' && alive.includes(actor) && typeof value==='number' &&
        value!==actor && alive.includes(value) && r.votes[actor]===undefined) {
      r.votes[actor]=value
      return
    }
    if (leader && action==='tally' && alive.every(i=>r.votes[i]!==undefined)) {
      const counts = alive.map(i=>Object.values(r.votes).filter(v=>v===i).length)
      const top = Math.max(...counts)
      const winners = alive.filter((_,i)=>counts[i]===top)
      r.suspect=winners.length===1?winners[0]:-1
      r.phase=r.suspect===r.spy?'guess':'verdict'
      return
    }
  }
  if (!local && leader && r.phase==='verdict' && action==='continue' && r.suspect!==undefined) {
    if (r.suspect>=0) r.eliminated.push(r.suspect)
    r.votes={}
    delete r.suspect
    startClues(r)
    return
  }
  if (local || actor===r.spy) {
    if (r.phase==='guess' && action==='guess') {
      if (typeof value!=='string' || !value.trim() || value.length>60) throw new Invalid('Escreva um palpite de até 60 caracteres.')
      r.guess=value.trim()
      r.phase='sealed'
      return
    }
    if (r.phase==='sealed' && action==='show') {
      r.phase='result'
      r.resultAt=Date.now()+10000
      return
    }
  }
  throw new Invalid('Ação indisponível nesta etapa.')
}

// Só este recorte pode sair do servidor. Nem o líder recebe os segredos dos demais.
export function view(r:Round, actor:number, local:boolean, cancelled=false) {
  const turn = local ? phoneTurn(r) : actor
  const phase:Phase = cancelled?'cancelled':r.phase
  const open = phase==='cards' && r.open.includes(turn)
  const reveal = ['guess','sealed','result'].includes(phase)
  const tally = phase==='verdict' || (phase==='guess' && r.suspect===r.spy)
  return {
    id:r.id,phase,turn,poll:r.poll,local,countdownUntil:r.countdownUntil,
    order:phase==='talk'?r.order:undefined,
    people:r.people.map(({name,color},i)=>({name,color,out:r.eliminated.includes(i),
      votes:tally?Object.values(r.votes).filter(v=>v===i).length:undefined})),
    seen:r.seen.length, read:r.seen.includes(turn),open,
    votes:Object.keys(r.votes).length, choice:r.votes[actor],
    suspect:tally?r.suspect:undefined,
    spy:reveal || (open && turn===r.spy) ? r.spy : undefined,
    word:phase==='result' || (open && turn!==r.spy) ? r.word : undefined,
    guess:phase==='result'?r.guess:undefined
  }
}
export type RoundView = ReturnType<typeof view>
