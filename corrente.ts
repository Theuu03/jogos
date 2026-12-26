import {randomInt,randomUUID} from 'node:crypto'
import type {Pool} from 'pg'
import {normalize,letters,type Contestant} from './alphabet-model.js'
import {countdownMs} from './games.js'
import {Invalid} from './impostor.js'

export type Chain={
  kind:'corrente'; id:string; rev:number; countdownUntil:number; starts:number; ends:number
  players:(Contestant & {lives:number})[]; turn:number; letter:string
  words:{player:number;word:string}[]; finished:boolean
  event?:{player:number;type:'pass'|'boom'|'left'}
}
let loading:Promise<import('hunspell-wasm').Hunspell>|undefined
async function dictionary(){
  const [{default:pt},{createHunspellFromStrings}]=await Promise.all([import('dictionary-pt'),import('hunspell-wasm')])
  const decode=new TextDecoder()
  return createHunspellFromStrings(decode.decode(pt.aff),decode.decode(pt.dic))
}
function load(){
  return loading??=dictionary().catch(()=>{
    loading=undefined
    throw new Invalid('Dicionário indisponível. Tente de novo.')
  })
}
export function checkLives(n:unknown){
  if(typeof n!=='number'||!Number.isInteger(n)||n<1||n>9) throw new Invalid('Escolha de 1 a 9 vidas.')
  return n
}
export async function startChain(rows:Contestant[],lives=1):Promise<Chain>{
  if(rows.length<2) throw new Invalid('Corrente precisa de pelo menos duas pessoas.')
  checkLives(lives)
  await load()
  const players=rows.map(({id,name,color})=>({id,name,color,lives}))
  for(let i=players.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[players[i],players[j]]=[players[j],players[i]]
  }
  const starts=Date.now()+countdownMs
  return {kind:'corrente',id:randomUUID(),rev:0,countdownUntil:starts,starts,ends:starts+10000,
    players,turn:0,letter:letters[randomInt(letters.length)],words:[],finished:false}
}
function advance(r:Chain,type:'pass'|'boom'|'left',now:number,player=r.turn){
  const outOfTurn=player!==r.turn
  r.event={type,player}
  r.rev++
  const alive=r.players.filter(p=>p.lives>0)
  r.finished=alive.length<=1
  if(!alive.length) r.turn=-1
  else if(player===r.turn){
    do { r.turn=(r.turn+1)%r.players.length } while(!r.players[r.turn].lives)
  }
  if(outOfTurn && !r.finished) return
  r.starts=now+(type==='pass'?850:2100)
  r.ends=r.starts+10000
}
export async function chainWord(r:Chain,id:string,rev:number,input:unknown,now=Date.now()){
  if(r.finished||r.rev!==rev||r.players[r.turn].id!==id) throw new Invalid('A bomba não está com você.')
  if(now<r.starts||now>=r.ends) throw new Invalid('Fora do tempo da vez.')
  const word=typeof input==='string'?input.trim().normalize('NFC').toLowerCase():''
  if(word.length<2||word.length>64||!/^\p{L}+(?:-\p{L}+)*$/u.test(word)) throw new Invalid('Digite uma palavra de 2 a 64 letras.')
  if(r.words.some(w=>w.word===word)) throw new Invalid('Essa palavra já foi usada!')
  if(normalize(word)[0]!==r.letter) throw new Invalid('Comece com a letra '+r.letter+'.')
  if(!(await load()).testSpelling(word)) throw new Invalid('Palavra não encontrada em português. Confira os acentos.')
  r.words.push({player:r.turn,word})
  r.letter=normalize(word).slice(-1)
  advance(r,'pass',Date.now())
}
export function chainTimeout(r:Chain,now:number,connected?:Set<string>){
  if(r.finished) return false
  if(connected){
    const absent=r.players.findIndex(p=>p.lives>0&&!connected.has(p.id))
    if(absent>=0){
      r.players[absent].lives=0
      advance(r,'left',now,absent)
      return true
    }
  }
  if(now<r.ends) return false
  r.players[r.turn].lives--
  advance(r,'boom',now)
  return true
}
// A versão impede que dois servidores descontem uma vida ou sobrescrevam uma palavra.
export async function tickChain(pool:Pool,code:string,r:Chain,connected?:Set<string>){
  if(!chainTimeout(r,Date.now(),connected)) return true
  const result=await pool.query(`UPDATE app_jogos.matches SET round=$1 WHERE code=$2
    AND round->>'id'=$3 AND round->>'rev'=$4`,[r,code,r.id,String(r.rev-1)])
  return result.rowCount===1
}
