import {randomInt,randomUUID} from 'node:crypto'
import type pg from 'pg'
import {Invalid} from './impostor.js'
import {countdownMs} from './games.js'
import {turnMs,cueMs,sceneMs,identicalCommon,type Special} from './ultima-model.js'
import type {Contestant} from './alphabet-model.js'
import {colors,maxHand,maxTotal,specials,copies,defaults,type DealSettings,type Face,type Played,type Color,type Table,type TableView} from './ultima-model.js'

// Catálogo imutável. Durante a partida só se movem os identificadores.
const common:Face[]=colors.flatMap((color,k)=>Array.from({length:20},(_,i)=>({id:20*k+i,color,value:i%10})))
const wild:Face[]=specials.flatMap(value=>Array.from({length:copies(value)},()=>value)).map((value,i)=>({id:80+i,color:'preto',value}))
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
  history?:{actor:number;id:number}[]
  kind:'ultima'; players:Contestant[]; hands:number[][]; stock:number[]; pile:Discard[]
  bought:boolean; pendingFinish?:boolean
}
function discard(id:number):Discard {return {id,angle:randomInt(-10,11)}}
export function checkSize(config:DealSettings,count:number){
  const n=config?.regular
  if(!Number.isInteger(n)||n<1||n>maxHand(count)) throw new Invalid('Escolha de 1 a '+maxHand(count)+' cartas comuns.')
  if(!Number.isInteger(config.special)||config.special<0||config.special+n>maxTotal(count))
    throw new Invalid('Reduza a quantidade de cartas por pessoa para caber no baralho.')
  if(config.cut!==undefined && typeof config.cut!=='boolean') throw new Invalid('Opção de corte inválida.')
  return {regular:n,special:config.special,cut:config.cut??false}
}
export function deal(players:Contestant[],config=defaults,now=Date.now()):Cards {
  if(players.length<2) throw new Invalid('São necessárias duas pessoas.')
  checkSize(config,players.length)
  const regular=mix(common.map(c=>c.id)), specials=mix(wild.map(c=>c.id))
  const hands=players.map(()=>regular.splice(0,config.regular))
  const order=mix(players.map((_,i)=>i))
  for(let n=0;n<config.special;n++){
    for(const i of order) hands[i].push(specials.pop()??regular.pop()!)
  }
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
  const countdownUntil=now+countdownMs
  const readyAt=countdownUntil+cueMs
  return {kind:'ultima',id:randomUUID(),players:players.map(({id,name,color})=>({id,name,color})),
    hands,stock,pile:[discard(top)],rev:0,turn:randomInt(players.length),phase:'turn',bought:false,
    cut:config.cut??false,countdownUntil,readyAt,deadline:readyAt+turnMs,winners:[],left:[],debt:0,picker:-1,direction:1,links:[]}
}
export function tableView(r:Cards,id:string):TableView {
  const me=r.players.findIndex(p=>p.id===id)
  const {rev,phase,turn,deadline,debt,picker,suit,winners,left,notice,last}=r
  return {id:r.id,rev,phase,turn,deadline,debt,picker,suit,winners,left,notice,last,me,cut:r.cut,readyAt:r.readyAt,scene:r.scene,
    direction:r.direction??1,links:r.links??[],countdownUntil:r.countdownUntil,
    history:(r.history??[]).map(({actor,id})=>({actor,card:deck[id]})),
    players:r.players.map((p,i)=>({...p,count:r.hands[i].length})),
    hand:(r.hands[me]??[]).map(i=>deck[i]),remaining:r.stock.length,capacity:deck.length,
    pile:r.pile.slice(-5).map(({id,angle}):Played=>({card:deck[id],angle}))}
}
function replenish(r:Cards){
  if(r.stock.length || r.pile.length<2) return
  const oldest=r.pile.splice(0,Math.floor(r.pile.length/2))
  r.stock=mix(oldest.map(p=>p.id))
}
function take(r:Cards,n:number,target=r.turn){
  let count=0
  while(count<n){
    replenish(r)
    if(!r.stock.length) break
    r.hands[target].push(r.stock.pop()!)
    count++
  }
  replenish(r)
  return count
}
function advance(r:Cards,now:number){
  do {r.turn=(r.turn+(r.direction??1)+r.players.length)%r.players.length} while(r.winners.includes(r.turn)||r.left.includes(r.turn))
  r.bought=false
  r.deadline=now+turnMs
}
// A cena e o aviso de vez vêm antes da janela de decisão de todos os clientes.
function present(r:Cards,now:number,title:string,text:string,effect?:Special,color?:Color){
  r.scene={title,text,effect,color,until:now+sceneMs}
}
function schedule(r:Cards,now:number){
  const after=Math.max(now,r.scene?.until??0,r.countdownUntil??0)
  r.readyAt=after+(r.phase==='turn'?cueMs:0)
  if(r.deadline) r.deadline+=r.readyAt-now
}
function activeSeats(r:Cards){
  return r.players.map((_,i)=>i).filter(i=>!r.winners.includes(i)&&!r.left.includes(i))
}
function disconnectPairs(r:Cards,seats:number[]){
  r.links=(r.links??[]).filter(pair=>!pair.some(i=>seats.includes(i)))
}
function forcedDraw(r:Cards,target:number,n:number){
  const partner=r.links?.find(pair=>pair.includes(target))?.find(i=>i!==target)
  const drawn=take(r,n,target)
  let extra=''
  if(partner!==undefined && drawn){
    disconnectPairs(r,[target])
    const copied=take(r,drawn,partner)
    extra=' · Conexão: '+r.players[partner].name+' +'+copied
  }
  return {drawn,extra}
}
function charge(r:Cards,now:number,late:boolean){
  const forced=r.debt
  const penalty=late?(forced||r.bought?1:2):0
  const {drawn,extra}=forced?forcedDraw(r,r.turn,forced):{drawn:0,extra:''}
  const n=drawn+take(r,penalty)
  const name=r.players[r.turn].name
  const reason=forced?'Compra forçada de '+forced+(late?' + 1 por tempo esgotado':''):
    (r.bought?'Tempo esgotado após comprar':'Tempo esgotado sem comprar')
  r.notice={text:name+' comprou '+n+(n===1?' carta':' cartas')+'. '+reason+extra+(n<forced+penalty?' · Monte esgotado':''),until:now+4800}
  present(r,now,late?'Tempo esgotado!':'Compra forçada!',(forced && r.picker>=0?r.players[r.picker].name+' → ':'')+name+' comprou '+n+(n===1?' carta':' cartas')+extra)
  r.debt=0
  advance(r,now)
  if(forced && r.picker>=0) {
    askColor(r,now)
    if(r.left.includes(r.picker)) choose(r,colors[randomInt(colors.length)],now)
  }
}
function startNext(r:Cards,now:number){
  r.phase=activeSeats(r).length<=1?'final':r.pendingFinish?'choice':'turn'
  r.deadline=r.phase==='turn'?now+turnMs:0
  r.pendingFinish=false
}
function choose(r:Cards,color:Color,now:number){
  const auto=r.left.includes(r.picker)||now>=r.deadline
  present(r,now,'Cor · '+color,auto?'Cor sorteada automaticamente':r.players[r.picker].name+' escolheu '+color,undefined,color)
  r.suit=color
  r.picker=-1
  startNext(r,now)
}
function askColor(r:Cards,now:number){
  r.phase='color'
  r.deadline=now+20000
}
function resolvePick(r:Cards,value:unknown,now:number,auto=false){
  const link=r.phase==='link'
  const seats=activeSeats(r).filter(i=>link || i!==r.picker)
  const count=link?2:1
  const ids=auto?mix(seats.slice()).slice(0,count):value
  if(!Array.isArray(ids)||ids.length!==count||new Set(ids).size!==count||!ids.every(i=>seats.includes(i)))
    throw new Invalid('Escolha participantes diferentes que ainda estejam jogando.')
  const [a,b]=ids
  let text=auto?'Sorteio · ':''
  const author=r.players[r.picker].name
  if(link){
    disconnectPairs(r,ids)
    r.links.push([a,b])
    text+=(auto?'Dupla de ':'')+(auto?'':author+' conectou ')+r.players[a].name+' e '+r.players[b].name
  } else {
    const {drawn,extra}=forcedDraw(r,a,2)
    text+=(auto?'':author+' → ')+r.players[a].name+' comprou '+drawn+(drawn===1?' carta':' cartas')+extra
  }
  r.notice={text,until:now+4800}
  present(r,now,link?'Conexão!':'Na mira!',text,link?'link':'+2')
  if(activeSeats(r).length<=1) startNext(r,now)
  else askColor(r,now)
}
export function expire(r:Cards,now:number){
  if(!r.deadline || now<r.deadline) return false
  if(r.phase==='color'){
    choose(r,colors[randomInt(colors.length)],now)
    r.notice={text:'Tempo esgotado. Cor sorteada: '+r.suit,until:now+4000}
  } else if(r.phase==='target'||r.phase==='link') resolvePick(r,null,now,true)
  else if(r.phase==='turn') charge(r,now,true)
  else return false
  schedule(r,now)
  r.rev++
  return true
}

export function cardMove(r:Cards,id:string,leader:boolean,action:string,value:unknown,rev:number,now=Date.now()){
  if(r.rev!==rev || (r.deadline && now>=r.deadline)) throw new Invalid('A mesa mudou. Aguarde a atualização.')
  if(now<(r.readyAt??0)) throw new Invalid('Aguarde o fim da animação.')
  const actor=r.players.findIndex(p=>p.id===id)
  if(actor<0 || r.left.includes(actor)) throw new Invalid('Jogador indisponível.')
  if(r.phase==='choice' && leader && (action==='continue'||action==='end')){
    r.phase=action==='end'?'final':'turn'
    if(r.phase==='turn') r.deadline=now+turnMs
  } else if((r.phase==='target'||r.phase==='link') && actor===r.picker && action==='pick'){
    resolvePick(r,value,now)
  } else if(r.phase==='color' && actor===r.picker && action==='color' && colors.includes(value as Color)){
    choose(r,value as Color,now)
  } else if(r.phase==='turn' && (actor===r.turn || action==='cut')){
    const hand=r.hands[actor]
    const cutting=action==='cut'
    const name=r.players[actor].name
    if(cutting && (!r.cut||actor===r.turn||r.winners.includes(actor)||!r.history?.length||r.debt||
      typeof value!=='number'||!hand.includes(value)||!identicalCommon(deck[value],deck[r.pile.at(-1)!.id])))
      throw new Invalid('Para cortar, use uma carta comum idêntica à última jogada fora da sua vez.')
    if(action==='buy'){
      if(r.debt) charge(r,now,false)
      else {
        if(!take(r,1)) throw new Invalid('Não há cartas disponíveis no monte.')
        r.bought=true
        r.rev++
        return
      }
    } else if((action==='card'||cutting) && typeof value==='number' && hand.includes(value)){
      const card=deck[value], top=deck[r.pile.at(-1)!.id]
      if(r.debt && card.value!=='+4') throw new Invalid('Jogue um +4 ou aceite a compra.')
      if(card.color!=='preto'){
        const color=r.suit??top.color
        if(color!=='preto' && card.color!==color && card.value!==top.value)
          throw new Invalid('Essa carta não combina com a cor nem com o número.')
      }
      if(cutting) r.turn=actor
      hand.splice(hand.indexOf(value),1)
      r.pile.push(discard(value))
      r.history??=[]
      r.history.push({actor,id:value})
      replenish(r)
      r.suit=undefined
      r.notice=undefined
      if(hand.length===1) r.last={name,until:now+sceneMs}
      if(!hand.length){
        r.winners.push(actor)
        r.pendingFinish=true
        disconnectPairs(r,[actor])
      }
      if(card.value==='reverse') r.direction=r.direction===-1?1:-1
      advance(r,now)
      if(card.color==='preto'){
        r.picker=actor
        if(card.value==='+4') r.debt+=4
        const titles:Record<Special,string>={block:'Bloqueio!',reverse:'Inversão!',rain:'Chuva de cartas!',link:'Conexão!', '+2':'Na mira!', '+4':'Compra de +'+r.debt}
        let text=name+' jogou '+(card.value==='link'?'Conexão':card.value)
        if(card.value==='block'){
          text=name+' bloqueou '+r.players[r.turn].name
          r.notice={text:r.players[r.turn].name+' perdeu a vez!',until:now+4800}
          advance(r,now)
        } else if(card.value==='rain'){
          text=name+' fez os demais comprarem uma carta'
          for(const i of activeSeats(r)) if(i!==actor) take(r,1,i)
          r.notice={text:'Chuva de Cartas! +1 para os demais jogadores.',until:now+4800}
        } else if(card.value==='reverse'){
          text=name+' inverteu a ordem'
          r.notice={text:'Ordem invertida! Depois joga '+r.players[r.turn].name,until:now+4800}
        }
        if(card.value==='+4') text=name+' passou a compra para '+r.players[r.turn].name
        present(r,now,titles[card.value],text,card.value)
        if(card.value==='+2'||(card.value==='link' && activeSeats(r).length>=2)){
          r.phase=card.value==='+2'?'target':'link'
          r.deadline=now+10000
        } else if(card.value!=='+4' && activeSeats(r).length>1) askColor(r,now)
        else startNext(r,now)
      } else {
        if(cutting) present(r,now,'Corte!',name+' cortou com '+card.value+' '+card.color,undefined,card.color)
        else if(hand.length===1) present(r,now,'Última!',name+' tem uma carta')
        startNext(r,now)
      }
    } else throw new Invalid('Escolha uma carta da sua mão.')
  } else throw new Invalid('Aguarde a sua vez.')
  schedule(r,now)
  r.rev++
}

export function departures(r:Cards,present:Set<string>,now:number){
  if(r.phase==='final') return false
  const gone=r.players.map((_,i)=>i).filter(i=>!r.left.includes(i)&&!r.winners.includes(i)&&!present.has(r.players[i].id))
  if(!gone.length) return false
  r.left.push(...gone)
  disconnectPairs(r,gone)
  for(const i of gone) r.stock.push(...r.hands[i].splice(0))
  mix(r.stock)
  if(r.left.length+r.winners.length>=r.players.length-1){
    r.phase='final'
    r.deadline=0
  } else if(r.left.includes(r.turn)){
    const deadline=r.deadline
    advance(r,now)
    if(r.phase!=='turn') r.deadline=deadline
    else schedule(r,now)
  }
  if((r.phase==='target'||r.phase==='link') && r.left.includes(r.picker)) resolvePick(r,null,now,true)
  if(r.phase==='color' && r.left.includes(r.picker)){
    choose(r,colors[randomInt(colors.length)],now)
    schedule(r,now)
  }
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
