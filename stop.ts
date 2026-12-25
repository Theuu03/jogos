import { randomInt, randomUUID } from 'node:crypto'
import type pg from 'pg'
import { letters, type Contestant } from './alphabet-model.js'
import { Invalid } from './impostor.js'
import { complete, defaults, equivalent, type Group, type Score, type StopSettings, type StopAction, type StopView } from './stop-model.js'

export type StopRound = {
  kind:'stop'; id:string; players:Contestant[]; categories:string[]; letter:string; starts:number
  closed?:number;reason?:string;requests:string[]; drafts:Record<string,string[]>
  voteEnds?:Record<number,number>
  ballots:Record<number,Record<string,Score[]>>; revision:number; sealed:string[]
}
export function settings(data:StopSettings):StopSettings {
  if(!data || !Array.isArray(data.categories) || !Array.isArray(data.enabled) || !Array.isArray(data.letters))
    throw new Invalid('Configuração inválida.')
  const categories=data.categories.map(c=>{
    if(typeof c!=='string'||!c.trim()||c.length>40) throw new Invalid('Confira o nome da categoria.')
    return c.trim()
  })
  if(!defaults.every((c,i)=>categories[i]===c) || new Set(categories.map(equivalent)).size!==categories.length)
    throw new Invalid('Há categorias repetidas ou ausentes.')
  const enabled=categories.filter(c=>data.enabled.includes(c))
  const allowed=letters.filter(l=>data.letters.includes(l))
  if(!enabled.length || !allowed.length) throw new Invalid('Mantenha pelo menos uma letra e uma categoria.')
  return {categories,enabled,letters:allowed}
}

export function drawStop(roster:Contestant[],config:StopSettings,previous?:string):StopRound {
  if(roster.length<2) throw new Invalid('O Stop precisa de pelo menos duas pessoas.')
  const opts=settings(config)
  const pool=opts.letters.filter(l=>l!==previous || opts.letters.length===1)
  return {kind:'stop',id:randomUUID(),letter:pool[randomInt(pool.length)],starts:Date.now(),
    categories:opts.enabled,players:roster.map(({id,name,color})=>({id,name,color})),
    requests:[],drafts:{},ballots:{},revision:0,sealed:[]}
}

export function award(votes:Score[]):Score {
  const valid=votes.filter(v=>v!==0)
  if(valid.length*2<=votes.length) return 0
  return valid.filter(v=>v===10).length*2>valid.length?10:5
}

// A transição depende do relógio do servidor, inclusive após uma reconexão.
export function phaseAt(r:StopRound,now:number):Pick<StopView,'phase'|'deadline'|'index'> {
  const closed=r.closed??r.starts+90000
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
    const key=equivalent(text)
    const card=all.get(key)??{text,authors:[]}
    card.authors.push(p.id)
    all.set(key,card)
  }
  const cards=[...all.values()]
  if(scored) cards.forEach((card,i)=>{
    const eligible=Object.entries(r.ballots[index]??{}).filter(([id])=>!card.authors.includes(id))
    card.points=card.text?award(eligible.map(([,scores])=>scores[i])):0
  })
  return cards
}

export function stopView(r:StopRound,id:string,now:number):StopView {
  const timing=phaseAt(r,now)
  const {phase,index}=timing
  const votes=r.ballots[index]??{}
  const v:StopView={id:r.id,letter:r.letter,players:r.players,categories:r.categories,starts:r.starts,
    ends:r.starts+90000,...timing,reason:phase==='write'?'':r.reason??'Tempo esgotado!',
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
    if(m.action!=='draft' && now<r.starts+60000) throw new Invalid('Aguarde o primeiro minuto.')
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
    const scores=m.scores
    if(r.ballots[index]?.[id]) throw new Invalid('Votação já confirmada.')
    if(!Array.isArray(scores)||scores.length!==cards.length) throw new Invalid('Confira seus votos.')
    const ballot=cards.map((c,i)=>{
      if(!c.text||c.authors.includes(id)) return 0
      if(![0,5,10].includes(scores[i])) throw new Invalid('Avalie todas as respostas disponíveis.')
      return scores[i]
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
