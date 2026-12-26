import { randomInt, randomUUID } from 'node:crypto'
import type pg from 'pg'
import { letters, type Contestant } from './alphabet-model.js'
import { Invalid } from './impostor.js'
import {countdownMs} from './games.js'
import { canVote, complete, defaults, defaultStop, introMs, revealMs, equivalent, type Group, type Score, type StopSettings, type StopAction, type StopView } from './stop-model.js'

export type StopRound = {
  usedLetters:string[]
  kind:'stop'; id:string; players:Contestant[]; categories:string[]; letter:string; starts:number
  closed?:number;reason?:string;requests:string[]; drafts:Record<string,string[]>
  voteEnds?:Record<number,number>
  ends?:number; unlocks?:number
  ballots:Record<number,Record<string,boolean[]>>; revision:number; sealed:string[]
}
export function settings(data:StopSettings):StopSettings {
  if(!data || !Array.isArray(data.categories) || !Array.isArray(data.enabled) || !Array.isArray(data.letters))
    throw new Invalid('Configuração inválida.')
  const submitted=data.categories.map(c=>{
    if(typeof c!=='string'||!c.trim()||c.length>40) throw new Invalid('Confira o nome da categoria.')
    return c.trim()
  })
  if(!defaults.slice(0,5).every((c,i)=>submitted[i]===c) || new Set(submitted.map(equivalent)).size!==submitted.length)
    throw new Invalid('Há categorias repetidas ou ausentes.')
  // Salas antigas podem ter cadastrado Animal ou Cor como categorias próprias.
  const categories=[...defaults,...submitted.filter(c=>!defaults.some(d=>equivalent(d)===equivalent(c)))]
  const enabled=categories.filter(c=>{
    const original=submitted.find(s=>equivalent(s)===equivalent(c))
    return original===undefined || data.enabled.includes(original)
  })
  const allowed=letters.filter(l=>data.letters.includes(l))
  if(!enabled.length || !allowed.length) throw new Invalid('Mantenha pelo menos uma letra e uma categoria.')
  const {duration=defaultStop.duration,minimum=defaultStop.minimum}=data
  if(!Number.isInteger(duration)||duration<1||duration>3600||!Number.isInteger(minimum)||minimum<0||minimum>=duration)
    throw new Invalid('Use de 1 a 3600 segundos e um tempo mínimo entre zero e a duração da rodada, sem igualá-la.')
  return {categories,enabled,letters:allowed,duration,minimum}
}

export function drawStop(roster:Contestant[],config:StopSettings,used:string[]=[]):StopRound {
  if(roster.length<2) throw new Invalid('O Stop precisa de pelo menos duas pessoas.')
  const opts=settings(config)
  const remaining=opts.letters.filter(l=>!used.includes(l))
  const pool=remaining.length?remaining:opts.letters.filter(l=>l!==used.at(-1)||opts.letters.length===1)
  const letter=pool[randomInt(pool.length)]
  const starts=Date.now()+countdownMs+introMs
  return {kind:'stop',id:randomUUID(),letter,usedLetters:remaining.length?[...used,letter]:[letter],starts,
    ends:starts+opts.duration*1000,unlocks:starts+opts.minimum*1000,
    categories:opts.enabled,players:roster.map(({id,name,color})=>({id,name,color})),
    requests:[],drafts:{},ballots:{},revision:0,sealed:[]}
}

const endTime=(r:StopRound)=>r.ends??r.starts+defaultStop.duration*1000
const unlockTime=(r:StopRound)=>r.unlocks??r.starts+defaultStop.minimum*1000

export function award(votes:boolean[],authors:number):Score {
  if(votes.filter(Boolean).length*2<=votes.length) return 0
  return authors>1?5:10
}

// A transição depende do relógio do servidor, inclusive após uma reconexão.
export function phaseAt(r:StopRound,now:number):Pick<StopView,'phase'|'deadline'|'index'> {
  if(now<r.starts) return {phase:'intro',deadline:r.starts,index:-1}
  const closed=r.closed??endTime(r)
  if(now<closed) return {phase:'write',deadline:closed,index:-1}
  const first=closed+2500
  if(now<first) return {phase:'closed',deadline:first,index:-1}
  let start=first
  for(let index=0;index<r.categories.length;index++){
    const end=r.voteEnds?.[index]??start+10000
    if(now<end) return {phase:'vote',deadline:end,index}
    start=end+4000
    if(now<start) return {phase:'points',deadline:start,index}
  }
  return {phase:'final',deadline:0,index:r.categories.length}
}

function groups(r:StopRound,index:number,scored:boolean) {
  const all=new Map<string,Group>()
  for(const p of r.players) {
    const text=(r.drafts[p.id]?.[index]??'').trim()
    if(!text) continue
    const key=equivalent(text)
    const card=all.get(key)??{text,authors:[]}
    card.authors.push(p.id)
    all.set(key,card)
  }
  const cards=[...all.values()]
  if(scored) cards.forEach((card,i)=>{
    const eligible=Object.entries(r.ballots[index]??{}).filter(([id])=>canVote(card,id))
    card.points=award(eligible.map(([,votes])=>votes[i]),card.authors.length)
  })
  return cards
}

export function stopView(r:StopRound,id:string,now:number):StopView {
  const timing=phaseAt(r,now)
  const {phase,index}=timing
  const votes=r.ballots[index]??{}
  const v:StopView={id:r.id,letter:now<r.starts-revealMs?'':r.letter,players:r.players,categories:r.categories,starts:r.starts,
    countdownUntil:r.starts-introMs,ends:endTime(r),unlocks:unlockTime(r),...timing,reason:phase==='write'||phase==='intro'?'':r.reason??'Tempo esgotado!',
    closeVotes:r.requests.length,requested:r.requests.includes(id),confirmed:Object.keys(votes).length,voted:!!votes[id]}
  if(phase==='write') v.own=r.drafts[id]
  if(phase==='vote'||phase==='points') v.groups=groups(r,index,phase==='points')
  if(phase==='final') {
    v.totals=r.categories.map((_,i)=>{
      const cards=groups(r,i,true)
      return r.players.map(p=>cards.find(c=>c.authors.includes(p.id))?.points??0)
    })
  }
  return v
}

export function stopMove(r:StopRound,id:string,m:StopAction,now:number) {
  const p=r.players.find(player=>player.id===id)
  if(!p || m.id!==r.id) throw new Invalid('Partida indisponível.')
  const {phase,index}=phaseAt(r,now)
  const seal=phase==='closed' && m.action==='seal' && !r.sealed.includes(id)
  if(seal || (phase==='write' && ['draft','stop','close'].includes(m.action))) {
    const answers=m.answers
    if(!Array.isArray(answers)||answers.length!==r.categories.length||
        answers.some(s=>typeof s!=='string'||s.length>60)) throw new Invalid('Respostas inválidas.')
    if(m.action!=='draft' && now<unlockTime(r)) throw new Invalid('Aguarde o tempo mínimo para pedir Stop.')
    if(seal) r.sealed.push(id)
    if(m.action==='stop') {
      if(!answers.every(text=>complete(text,r.letter))) throw new Invalid('Complete todas as categorias com a letra '+r.letter+'.')
      r.closed=now
      r.sealed.push(id)
      r.reason=p.name+' pediu STOP!'
    }
    if(m.action==='close') {
      if(!r.requests.includes(id)) r.requests.push(id)
      if(r.requests.length===r.players.length) {
        r.closed=now
        r.reason='Todos votaram para encerrar!'
      }
    }
    r.drafts[id]=answers
  } else if(phase==='vote' && m.action==='confirm' && m.index===index) {
    const cards=groups(r,index,false)
    const votes=m.votes
    if(r.ballots[index]?.[id]) throw new Invalid('Votação já confirmada.')
    if(!Array.isArray(votes)||votes.length!==cards.length) throw new Invalid('Confira seus votos.')
    const ballot=cards.map((c,i)=>{
      if(!canVote(c,id)) return false
      if(typeof votes[i]!=='boolean') throw new Invalid('Avalie todas as respostas disponíveis.')
      return votes[i]
    })
    r.ballots[index]??={}
    r.ballots[index][id]=ballot
    if(Object.keys(r.ballots[index]).length===r.players.length){
      r.voteEnds??={}
      r.voteEnds[index]=now
    }
  } else throw new Invalid('Essa etapa já terminou.')
  r.revision++
}

export async function updateStop(pool:pg.Pool,code:string,token:string,input:StopAction) {
  const db=await pool.connect()
  try {
    await db.query('BEGIN')
    const {rows}=await db.query(`SELECT m.round,p.id FROM app_jogos.matches m
      JOIN app_jogos.players p ON p.code=m.code
      WHERE m.code=$1 AND p.token=$2 AND NOT p.removed AND p.seen>now()-interval '45 seconds'
      AND m.started AND m.game='stop' FOR UPDATE OF m`,[code,token])
    if(!rows.length) throw new Invalid('Partida indisponível.')
    const {round,id}=rows[0]
    stopMove(round,id,input,Date.now())
    await db.query('UPDATE app_jogos.matches SET round=$2 WHERE code=$1',[code,round])
    await db.query('COMMIT')
    return round as StopRound
  } catch(e) {
    await db.query('ROLLBACK')
    throw e
  } finally { db.release() }
}
