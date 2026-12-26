import {randomInt,randomUUID} from 'node:crypto'
import type pg from 'pg'
import { Invalid } from './impostor.js'
import {countdownMs} from './games.js'
import {initial,normalize,letters,reviewAt,type Alphabet,type AlphabetAction,type Contestant} from './alphabet-model.js'

const themes = [
  'Animais','Comidas e bebidas','Cidades','Países','Objetos de casa','Profissões',
  'Nomes de pessoas','Filmes e séries','Coisas da escola','Frutas e vegetais',
  'Marcas','Personagens','Esportes e brincadeiras','Coisas que cabem na mochila',
  'Lugares','Coisas do supermercado','Plantas','Cantores e bandas'
]

export function drawAlphabet(people:Contestant[],variant?:string,previous?:Alphabet):Alphabet {
  if (people.length<2) throw new Invalid('São necessárias duas pessoas.')
  const choices=themes.filter(t=>t!==previous?.theme)
  // Iniciais frequentes em português para permitir várias respostas em um minuto.
  const initials=Array.from('ABCFMPRST').filter(l=>l!==previous?.letter)
  const starts=Date.now()+countdownMs
  return {kind:'alfabeto',id:randomUUID(),theme:choices[randomInt(choices.length)],
    letter:variant==='theme-letter'?initials[randomInt(initials.length)]:undefined,starts,ends:starts+60000,version:0,
    players:people.map(({id,name,color})=>({id,name,color})),entries:{}}
}

export function decide(r:Alphabet,player:string,input:AlphabetAction,now:number) {
  if(input.action==='review' && now>=r.ends){
    const step=reviewAt(r,now)
    if(!step || step.result || input.entry!==step.entry.id || typeof input.valid!=='boolean')
      throw new Invalid('Votação encerrada.')
    if(step.entry.player===player || step.vote?.voters.includes(player)) throw new Invalid('Voto não permitido.')
    const vote=step.vote??{voters:[],yes:0}
    vote.voters.push(player)
    if(input.valid) vote.yes++
    if(vote.voters.length===r.players.length-1) vote.closed=now
    r.reviews??={}
    r.reviews[step.entry.id]=vote
    r.version++
    return
  }
  if (now<r.starts || now>=r.ends) throw new Invalid('Fora do tempo.')
  const pair=Object.entries(r.entries).find(([,e])=>e.id===input.entry)
  if(!pair || pair[1].player===player) throw new Invalid('Essa palavra não pode ser revisada.')
  const [key,entry]=pair
  const vote=r.reviews?.[entry.id]??{voters:[],yes:0}
  if(input.action==='challenge' && !entry.reviewed){
    entry.reviewed=true
    r.challenges??=[]
    r.challenges.push(key)
  } else if(input.action!=='vote' || !entry.reviewed || typeof input.valid!=='boolean' || vote.voters.includes(player)){
    throw new Invalid('Voto não permitido.')
  }
  vote.voters.push(player)
  if(input.action==='vote' && input.valid) vote.yes++
  r.reviews??={}
  r.reviews[entry.id]=vote
  if(vote.voters.length===r.players.length-1){
    r.challenges=r.challenges?.filter(k=>k!==key)
    const removed=vote.yes===0
    if(removed){
      r.banned??=[]
      r.banned.push(normalize(entry.word))
      delete r.entries[key]
      delete r.reviews[entry.id]
    }
  }
  r.version++
}

// A disputa por uma inicial exige uma única instrução. Após esperar por outra
// escrita, o PostgreSQL reavalia a condição na versão atual da linha.
export async function submit(pool:pg.Pool,code:string,token:string,input:AlphabetAction):Promise<Alphabet> {
  if(typeof input?.id!=='string' || input.id.length!==36) throw new Invalid('Partida inválida.')
  const params=[code,token,input.id]
  const where=`m.code=$1 AND p.token=$2 AND p.code=m.code AND NOT p.removed
    AND p.seen>now()-interval '45 seconds' AND m.game='alfabeto' AND m.started
    AND m.round->>'id'=$3 AND m.round->'players' @> jsonb_build_array(jsonb_build_object('id',p.id))`
  const clock='floor(extract(epoch from clock_timestamp())*1000)::bigint'
  if(input.action==='word') {
    const word=typeof input.word==='string'?input.word.normalize('NFC').trim().replace(/\s+/g,' '):''
    const letter=initial(word)
    if(!letters.includes(letter) || word.length>40 || !/^\p{L}+(?:[ ’'-]\p{L}+)*$/u.test(word))
      throw new Invalid('Use letras, espaços ou hífen.')
    const key=`(CASE WHEN m.variant='theme-letter' THEN $7::text ELSE $4::text END)`
    const {rows}=await pool.query(`UPDATE app_jogos.matches m SET round=m.round || jsonb_build_object(
      'version',(m.round->>'version')::int+1,
      'entries',(m.round->'entries') || jsonb_build_object(${key},jsonb_build_object(
        'id',$5::text,'player',p.id,'word',$6::text,'seq',(m.round->>'version')::int+1)))
      FROM app_jogos.players p WHERE ${where}
      AND ${clock}>=(m.round->>'starts')::bigint AND ${clock}<(m.round->>'ends')::bigint
      AND (m.variant='theme' OR m.round->>'letter'=$4::text)
      AND NOT (COALESCE(m.round->'banned','[]'::jsonb) ? $7::text)
      AND NOT ((m.round->'entries') ? ${key}) RETURNING m.round`,[...params,letter,randomUUID(),word,normalize(word)])
    if (!rows.length) throw new Invalid('Resposta repetida ou fora do tempo.')
    return rows[0].round
  }
  const db=await pool.connect()
  try {
    await db.query('BEGIN')
    const {rows}=await db.query(`SELECT m.round,p.id FROM app_jogos.matches m
      JOIN app_jogos.players p ON p.code=m.code WHERE ${where} FOR UPDATE OF m`,params)
    if (!rows.length) throw new Invalid('Partida encerrada.')
    const {round,id}=rows[0]
    decide(round,id,input,Date.now())
    await db.query('UPDATE app_jogos.matches SET round=$2 WHERE code=$1',[code,round])
    await db.query('COMMIT')
    return round
  } catch(error) {
    await db.query('ROLLBACK')
    throw error
  } finally { db.release() }
}
