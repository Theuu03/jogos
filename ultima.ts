import {randomInt,randomUUID} from 'node:crypto'
import type pg from 'pg'
import {Invalid} from './impostor.js'
import type {Contestant} from './alphabet-model.js'
import {colors,maxHand,specialCount,defaults,type DealSettings,type Face,type Played,type Color,type Table,type TableView} from './ultima-model.js'

// Catálogo imutável. Durante a partida só se movem os identificadores.
const common:Face[]=colors.flatMap((color,k)=>Array.from({length:20},(_,i)=>({id:20*k+i,color,value:i%10})))
const wild:Face[]=Array.from({length:specialCount},(_,i)=>({id:80+i,color:'preto',value:'+4'}))
const deck:readonly Face[]=Object.freeze([...common,...wild])
function mix(ids:number[]){
  for(let i=ids.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[ids[i],ids[j]]=[ids[j],ids[i]]
  }
  return ids
}
type Discard={id:number;angle:number}
export type Cards=Table & {
  kind:'ultima'; players:Contestant[]; hands:number[][]; stock:number[]; pile:Discard[]
  bought:boolean
}
function discard(id:number):Discard {return {id,angle:randomInt(-10,11)}}
export function checkSize(config:DealSettings,count:number){
  const n=config?.regular
  if(!Number.isInteger(n)||n<1||n>maxHand(count)) throw new Invalid('Escolha de 1 a '+maxHand(count)+' cartas comuns.')
  if(!Number.isInteger(config.special)||config.special<0||config.special*count>specialCount)
    throw new Invalid('Não há cartas pretas suficientes para todos.')
  return {regular:n,special:config.special}
}
export function deal(players:Contestant[],config=defaults,now=Date.now()):Cards {
  if(players.length<2) throw new Invalid('São necessárias duas pessoas.')
  checkSize(config,players.length)
  const regular=mix(common.map(c=>c.id)), specials=mix(wild.map(c=>c.id))
  const hands=players.map(()=>[...regular.splice(0,config.regular),...specials.splice(0,config.special)])
  const stock=mix([...regular,...specials])
  let top=stock.pop()!
  if(deck[top].color==='preto'){
    stock.push(top)
    const available=stock.filter(id=>deck[id].color!=='preto')
    top=available[randomInt(available.length)]
    stock.splice(stock.indexOf(top),1)
    mix(stock)
  }
  if(!stock.length) throw new Invalid('Deixe pelo menos uma carta no monte de compra.')
  return {kind:'ultima',id:randomUUID(),players:players.map(({id,name,color})=>({id,name,color})),
    hands,stock,pile:[discard(top)],rev:0,turn:randomInt(players.length),phase:'turn',bought:false,
    deadline:now+20000,winners:[],left:[],debt:0,picker:-1}
}
export function tableView(r:Cards,id:string):TableView {
  const me=r.players.findIndex(p=>p.id===id)
  const {rev,phase,turn,deadline,debt,picker,suit,winners,left,notice,last}=r
  return {id:r.id,rev,phase,turn,deadline,debt,picker,suit,winners,left,notice,last,me,impact:r.impact,
    players:r.players.map((p,i)=>({...p,count:r.hands[i].length})),
    hand:(r.hands[me]??[]).map(i=>deck[i]),remaining:r.stock.length,capacity:deck.length,
    pile:r.pile.slice(-5).map(({id,angle}):Played=>({card:deck[id],angle}))}
}
function replenish(r:Cards){
  if(r.stock.length || r.pile.length<2) return
  const oldest=r.pile.splice(0,Math.floor(r.pile.length/2))
  r.stock=mix(oldest.map(p=>p.id))
}
function take(r:Cards,n:number){
  let count=0
  while(count<n){
    replenish(r)
    if(!r.stock.length) break
    r.hands[r.turn].push(r.stock.pop()!)
    count++
  }
  replenish(r)
  return count
}
function advance(r:Cards,now:number){
  do {r.turn=(r.turn+1)%r.players.length} while(r.winners.includes(r.turn)||r.left.includes(r.turn))
  r.bought=false
  r.deadline=now+20000
}
function charge(r:Cards,now:number,late:boolean){
  const forced=r.debt
  const penalty=late?(forced||r.bought?1:2):0
  const n=take(r,forced+penalty)
  const name=r.players[r.turn].name
  const reason=forced?'Compra forçada de '+forced+(late?' + 1 por tempo esgotado':''):
    (r.bought?'Tempo esgotado após comprar':'Tempo esgotado sem comprar')
  r.notice={text:name+' comprou '+n+(n===1?' carta':' cartas')+'. '+reason+(n<forced+penalty?' · Monte esgotado':''),until:now+4800}
  r.debt=0
  advance(r,now)
  if(forced && r.picker>=0) r.phase='color'
}
function choose(r:Cards,color:Color,now:number){
  r.suit=color
  r.phase='turn'
  r.picker=-1
  r.deadline=now+20000
}
export function expire(r:Cards,now:number){
  if(!r.deadline || now<r.deadline) return false
  if(r.phase==='color'){
    choose(r,colors[randomInt(4)],now)
    r.notice={text:'Tempo esgotado. Cor sorteada: '+r.suit,until:now+4000}
  } else if(r.phase==='turn') charge(r,now,true)
  else return false
  r.rev++
  return true
}

export function cardMove(r:Cards,id:string,leader:boolean,action:string,value:unknown,rev:number,now=Date.now()){
  if(r.rev!==rev || (r.deadline && now>=r.deadline)) throw new Invalid('A mesa mudou. Aguarde a atualização.')
  const actor=r.players.findIndex(p=>p.id===id)
  if(actor<0 || r.left.includes(actor)) throw new Invalid('Jogador indisponível.')
  if(r.phase==='choice' && leader && (action==='continue'||action==='end')){
    r.phase=action==='end'?'final':'turn'
    if(r.phase==='turn') r.deadline=now+20000
  } else if(r.phase==='color' && actor===r.picker && action==='color' && colors.includes(value as Color)){
    choose(r,value as Color,now)
  } else if(r.phase==='turn' && actor===r.turn){
    const hand=r.hands[actor]
    if(action==='buy'){
      if(r.debt) charge(r,now,false)
      else {
        if(!take(r,1)) throw new Invalid('Não há cartas disponíveis no monte.')
        r.bought=true
      }
    } else if(action==='card' && typeof value==='number' && hand.includes(value)){
      const card=deck[value], top=deck[r.pile.at(-1)!.id]
      if(card.color!=='preto'){
        if(r.debt) throw new Invalid('Jogue um +4 ou aceite a compra.')
        const color=r.suit??top.color
        if(color!=='preto' && card.color!==color && card.value!==top.value)
          throw new Invalid('Essa carta não combina com a cor nem com o número.')
      }
      hand.splice(hand.indexOf(value),1)
      r.pile.push(discard(value))
      replenish(r)
      r.suit=undefined
      if(card.color==='preto'){
        r.debt+=4
        r.picker=actor
        r.impact={until:now+1300,total:r.debt,actor}
      }
      if(hand.length===1) r.last={name:r.players[actor].name,until:now+2000}
      if(!hand.length) r.winners.push(actor)
      advance(r,now)
      if(!hand.length){
        r.phase=r.winners.length+r.left.length===r.players.length-1?'final':'choice'
        r.deadline=0
      }
    } else throw new Invalid('Escolha uma carta da sua mão.')
  } else throw new Invalid('Aguarde a sua vez.')
  r.rev++
}

export function departures(r:Cards,present:Set<string>,now:number){
  if(r.phase==='final') return false
  const gone=r.players.map((_,i)=>i).filter(i=>!r.left.includes(i)&&!r.winners.includes(i)&&!present.has(r.players[i].id))
  if(!gone.length) return false
  r.left.push(...gone)
  for(const i of gone) r.stock.push(...r.hands[i].splice(0))
  mix(r.stock)
  if(r.left.length+r.winners.length>=r.players.length-1){
    r.phase='final'
    r.deadline=0
  } else if(r.left.includes(r.turn)){
    const deadline=r.deadline
    advance(r,now)
    if(r.phase!=='turn') r.deadline=deadline
  }
  if(r.phase==='color' && r.left.includes(r.picker)) choose(r,colors[randomInt(4)],now)
  r.notice={text:gone.map(i=>r.players[i].name).join(', ')+' · saiu da mesa',until:now+4000}
  r.rev++
  return true
}

// Só uma instância pode aplicar uma transição automática à mesma versão.
export async function tick(pool:pg.Pool,code:string,r:Cards,present?:Set<string>){
  const rev=r.rev
  if(present?!departures(r,present,Date.now()):!expire(r,Date.now())) return true
  const result=await pool.query(`UPDATE app_jogos.matches SET round=$2
    WHERE code=$1 AND started AND game='ultima' AND round->>'id'=$3 AND round->>'rev'=$4`,
    [code,r,r.id,String(rev)])
  return !!result.rowCount
}
