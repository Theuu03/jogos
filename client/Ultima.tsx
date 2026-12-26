import React,{useEffect,useRef,useState} from 'react'
import {colors,identicalCommon,turnMs,type Face,type TableView,type Special,type Scene} from '../ultima-model.js'
import type {Quality} from './Performance.js'
import {Avatar} from './Avatar.js'
import './ultima.css'
import {feedback,sound} from './Sound.js'

const descriptions:Record<Special,[string,string]>={
  '+4':['+4 · Compra forçada','O próximo jogador compra 4 e perde a vez ou joga outro +4 para passar a compra acumulada. Quem jogar o último +4 escolhe a cor depois da compra.'],
  block:['Bloqueio','Pule a vez do próximo jogador.'],
  '+2':['+2 · Na mira','Escolha outra pessoa em 10 segundos. Ela compra duas cartas imediatamente. A ordem das jogadas continua a mesma.'],
  rain:['Chuva de Cartas','Todos os outros jogadores compram uma carta. A chuva não ativa nem desfaz conexões.'],
  reverse:['Inversão','Inverta o sentido das jogadas. Quem jogou antes de você passa a ser o próximo.'],
  link:['Conexão','Escolha duas pessoas diferentes em 10 segundos. Você pode participar. Novas conexões substituem as antigas. No próximo +2 ou +4 recebido, a dupla compra a mesma quantidade e a conexão acaba.']
}
const icons={
  rain:'M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 3.5 3.5 0 1 1 1 7H6ZM8 17l-2 4m7-4-2 4m7-4-2 4',
  block:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM6 6l12 12',
  reverse:'M3 8h17l-5-5m6 13H4l5 5',
  link:'M10 7l3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 0 1-7-7l3-3m1 6 8-8'
}
function SymbolMark({value}:{value:Face['value']}){
  if(value==='+2') return <svg className="aimTwo" viewBox="0 0 70 46" aria-hidden="true">
    <text x="0" y="30" fill="currentColor" fontFamily="Arial Black,Arial" fontWeight="1000" fontSize="31">+2</text>
    <path d="M10 36 Q32 46 48 27 M39 27 L49 25 49 35" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="59" cy="11" r="7" fill="currentColor"/><path d="M49 25 Q50 17 59 20 Q69 18 69 33 H54 V25Z" fill="currentColor"/>
  </svg>
  if(typeof value==='number'||value==='+4') return <>{value}</>
  return <svg className="blackMark" viewBox="0 0 24 24" aria-hidden="true"><path d={icons[value]}/></svg>
}
const Card=React.memo(function Card({face}:{face?:Face}){
  const gradient=React.useId()
  if(!face) return <span className="tile reverse" aria-hidden="true"><b>Última!</b></span>
  return <span className={'tile '+face.color} aria-hidden="true">
    <small><SymbolMark value={face.value}/></small>
    <strong>
      <svg className="faceSeal" viewBox="0 0 100 100" aria-hidden="true">
        {face.color==='preto' && <defs><linearGradient id={gradient} x2="100%" y2="90%">
          <stop stopColor="var(--yellow)"/><stop offset=".36" stopColor="var(--pink)"/>
          <stop offset=".68" stopColor="#85beff"/><stop offset="1" stopColor="var(--mint)"/>
        </linearGradient></defs>}
        <path d="M50 3 L62 14 79 9 83 26 97 35 90 51 96 67 80 75 75 92 57 87 42 97 30 84 12 83 14 65 3 52 13 38 9 21 27 20 35 6  Z"
          fill={face.color==='preto'?'url(#'+gradient+')':'var(--paper)'} stroke="var(--ink)" strokeWidth="4.5" strokeLinejoin="round"/>
      </svg>
      <SymbolMark value={face.value}/>
    </strong>
    <small><SymbolMark value={face.value}/></small>
  </span>
})
type Flight={seat:number;face?:Face;delay:number}
function purchases(before:TableView,r:TableView,quality:Quality){
  const flights:Flight[]=[]
  if(before.id!==r.id || before.me!==r.me || before.rev>=r.rev) return flights
  const limit={eco:1,balanced:3,full:6}[quality]
  const seats=r.players.map((_,i)=>i).sort((a,b)=>Number(b===r.me)-Number(a===r.me))
  for(const seat of seats){
    const count=Math.min(limit,r.players[seat].count-before.players[seat].count,limit*2-flights.length)
    for(let i=0;i<count;i++){
      const face=seat===r.me?r.hand[r.hand.length-count+i]:undefined
      flights.push({seat,face,delay:i*Math.min(110,550/Math.max(1,count-1))})
    }
  }
  return flights
}

function DrawFlights({flights,done,quality}:{flights:Flight[];done:()=>void;quality:Quality}){
  const simple=quality==='eco'
  const layer=useRef<HTMLDivElement>(null)
  React.useLayoutEffect(()=>{
    const root=layer.current!
    const table=root.parentElement!
    const stack=table.querySelector<HTMLElement>('.buyStack')!
    const source=stack.getBoundingClientRect()
    const row=table.querySelector<HTMLElement>('.seats')!
    const seatFor=(i:number)=>row.querySelector<HTMLElement>('[data-seat="'+i+'"]')
    const first=flights.find(f=>!f.face)
    const focus=first && seatFor(first.seat)
    if(focus && row.scrollWidth>row.clientWidth){
      const bounds=row.getBoundingClientRect(), box=focus.getBoundingClientRect()
      if(box.left<bounds.left||box.right>bounds.right)
        row.scrollTo({left:row.scrollLeft+box.left-bounds.left+(box.width-bounds.width)/2,behavior:'instant'})
    }
    const animations:Animation[]=[]
    const duration=simple?380:720
    const wait=table.querySelector('.sceneShade')?580:0
    const centerX=source.left+source.width/2, centerY=source.top+source.height/2
    const bounds=row.getBoundingClientRect()
    const width=root.children[0].getBoundingClientRect().width
    const height=root.children[0].getBoundingClientRect().height
    flights.forEach(({seat,face,delay},i)=>{
      const card=root.children[i] as HTMLElement
      const target=face?table.querySelector<HTMLElement>('[data-hand-card="'+face.id+'"]'):seatFor(seat)
      if(!target) return
      const box=target.getBoundingClientRect()
      const x=box.left+box.width/2
      const dx=(face?x:Math.max(bounds.left+20,Math.min(bounds.right-20,x)))-centerX
      const dy=box.top+box.height/2-centerY
      const matrix=new DOMMatrix(getComputedStyle(target).transform)
      const angle=face?Math.atan2(matrix.b,matrix.a)*180/Math.PI:0
      card.style.left=centerX-width/2+'px'
      card.style.top=centerY-height/2+'px'
      const timing={duration,delay:wait+delay,fill:'backwards' as const}
      animations.push(card.animate(simple?[
        {opacity:1,transform:'translate(0,0)'},
        {opacity:0,transform:'translate('+dx+'px,'+dy+'px) scale('+(face ? .9 : .2)+')'}
      ]:[
        {opacity:0,transform:'translate(0,0) rotateX(18deg) scale(.96)',offset:0},
        {opacity:1,transform:'translate(0,-7px) scale(1)',offset:.06,easing:'ease-out'},
        {opacity:1,transform:'translate('+ (dx*.42+22)+'px,'+(dy*.37-22)+'px) rotate(9deg) scale('+(face?1.12:.8)+')',offset:.46,easing:'cubic-bezier(.26,.55,.3,1)'},
        {opacity:face?1:0,transform:'translate('+dx+'px,'+dy+'px) rotate('+angle+'deg) scale('+(face?1:.16)+')'}
      ],timing))
      if(face){
        if(!simple) animations.push(card.firstElementChild!.animate([
          {transform:'rotateY(0deg)',offset:.1},
          {transform:'rotateY(180deg)',offset:.79}, {transform:'rotateY(180deg)'}
        ],{...timing,easing:'ease-in-out'}))
        animations.push(target.animate([{opacity:0},{opacity:0}],{duration:wait+delay+duration}))
      }else if(!simple && !delay){
        animations.push(target.animate([{boxShadow:'0 0 0 4px #ffdc47'},{boxShadow:'0 0 0 12px #ffdc4700'}],{duration:360,delay:wait+duration-120}))
      }
    })
    sound('card')
    const timer=setTimeout(done,wait+duration+Math.max(...flights.map(f=>f.delay))+20)
    return ()=>{clearTimeout(timer);animations.forEach(a=>a.cancel())}
  },[flights,done,simple])
  return <div className="drawFlights" ref={layer} aria-hidden="true">
    {flights.map(({face},i)=><div className="drawFlight" key={i}><div>
      <Card/>{!simple && face && <Card face={face}/>}
    </div></div>)}
  </div>
}

const HandFan=React.memo(function HandFan({hand,index,select}:{hand:Face[];index?:number;select:(i:number)=>void}){
  const [offset,setOffset]=useState(0)
  const fan=useRef<HTMLDivElement>(null)
  const [radius,setRadius]=useState(8)
  React.useLayoutEffect(()=>{
    const node=fan.current!
    const measure=()=>{
      const width=node.querySelector('button')?.offsetWidth
      if(width) setRadius(Math.ceil(node.clientWidth/(width*.88))+2)
    }
    measure()
    const observer=new ResizeObserver(measure)
    observer.observe(node)
    if(node.firstElementChild) observer.observe(node.firstElementChild)
    return ()=>observer.disconnect()
  },[hand.length])
  const frame=useRef(0)
  const pending=useRef(0)
  useEffect(()=>()=>cancelAnimationFrame(frame.current),[])
  const drag=useRef<{id:number;x:number;start:number;step:number;moved:boolean}|null>(null)
  const wheel=useRef({time:0,delta:0})
  const center=index??Math.floor(hand.length/2)
  const first=Math.max(0,center-radius)
  const clamp=(n:number)=>Math.max(0,Math.min(hand.length-1,n))
  function release(e:React.PointerEvent){
    if(drag.current?.id!==e.pointerId) return
    if(frame.current){
      cancelAnimationFrame(frame.current)
      frame.current=0
      select(Math.round(clamp(pending.current)))
    }
    setOffset(0)
    drag.current=null
  }
  return <div ref={fan} className="handScroll" role="group" aria-label="Sua mão"
    data-dragging={offset!==0}
    onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0||!hand.length) return
      const target=(e.target as HTMLElement).closest('button')??e.currentTarget
      target.setPointerCapture(e.pointerId)
      const width=e.currentTarget.querySelector('button')!.offsetWidth
      drag.current={id:e.pointerId,x:e.clientX,start:center+offset,step:width*.44,moved:false}
    }}
    onPointerMove={e=>{
      const d=drag.current
      if(!d||d.id!==e.pointerId) return
      const dx=d.x-e.clientX
      if(!d.moved && Math.abs(dx)<5) return
      if(!d.moved) e.currentTarget.setPointerCapture(e.pointerId)
      d.moved=true
      pending.current=clamp(d.start+dx/d.step)
      if(!frame.current) frame.current=requestAnimationFrame(()=>{
        frame.current=0
        const position=pending.current
        select(Math.round(position))
        setOffset(position-Math.round(position))
      })
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={e=>{
      if(e.target===e.currentTarget) release(e)
    }}
    onWheel={e=>{
      if(!hand.length||e.ctrlKey||drag.current) return
      const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY
      const w=wheel.current
      if(e.timeStamp-w.time>180||delta*w.delta<0) w.delta=0
      w.time=e.timeStamp
      w.delta+=e.deltaMode?delta*40:delta
      if(Math.abs(w.delta)>=40){
        select(clamp(center+Math.sign(w.delta)))
        w.delta=0
      }
    }}>
    {hand.slice(first,center+radius+1).map((c,n)=>{
      const i=first+n
      const distance=i-center-offset
      const arc=Math.min(5,Math.abs(distance))
      const spread=index===undefined?0:Math.max(-1,Math.min(1,distance))
      const lift=index===undefined?0:Math.max(0,1-arc)
      // Cada passo expõe 44% da carta. Ao selecionar, abrimos mais 70% de cada lado.
      const x=44*distance+70*spread
      const y=arc*arc*.55-16*lift
      return <button key={c.id} data-hand-card={c.id} aria-label={c.color==='preto'?descriptions[c.value][0]:c.value+' '+c.color}
        style={{transform:'translate('+x+'%, '+y+'px) rotate('+Math.sign(distance)*arc*2.6+'deg)'}}
        aria-pressed={index===i} tabIndex={center===i?0:-1}
        onClick={()=>select(i)}
        onKeyDown={e=>{
          if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight') return
          e.preventDefault()
          const next=clamp(i+(e.key==='ArrowLeft'?-1:1))
          select(next)
          e.currentTarget.parentElement!.querySelectorAll('button')[next-first].focus({preventScroll:true})
        }}><Card face={c}/></button>
    })}
  </div>
})
type Props={quality?:Quality;r:TableView;leader:boolean;busy:boolean;connected:boolean;offset:number;error:string;send:(action:string,value?:unknown)=>void}
export function Ultima({quality='eco',r,leader,busy,connected,offset,error,send}:Props){
  const previous=useRef(r)
  const [flights,setFlights]=useState<Flight[]>([])
  const finishDraw=React.useCallback(()=>setFlights([]),[])
  const [,refresh]=useState(0)
  const [selected,select]=useState<number>()
  const [dialog,show]=useState<'buy'|'menu'|'details'|'history'|'played'>()
  const [entry,setEntry]=useState<number>()
  const history=r.history??[]
  const played=entry===undefined?history.at(-1):history[entry]
  const index=selected===undefined||!r.hand.length?undefined:Math.min(selected,r.hand.length-1)
  const chosen=index===undefined?undefined:r.hand[index]
  const details=useRef<HTMLDialogElement>(null)
  React.useLayoutEffect(()=>{
    const batch=purchases(previous.current,r,quality)
    previous.current=r
    select(batch.some(f=>f.face)?r.hand.length-1:index)
    if(batch.length && !document.hidden && typeof Element.prototype.animate==='function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      setFlights(batch)
    else finishDraw()
    show(current=>current==='buy'||r.phase==='choice'||r.phase==='final'||(r.phase!=='turn'&&r.picker===r.me)?undefined:current)
  },[r.rev])
  useEffect(()=>{
    if(dialog==='details'||dialog==='history'||dialog==='played') details.current?.showModal()
    else details.current?.close()
  },[dialog])
  const now=Date.now()+offset
  const readyAt=r.readyAt??0
  const paused=now<readyAt
  const seconds=Math.max(0,Math.ceil((r.deadline-Math.max(readyAt,now))/1000))
  // Acorda apenas quando muda o segundo exibido ou termina uma etapa.
  const nextChange=Math.min(...[readyAt,r.scene?.until,r.notice?.until,
    !paused && seconds>0?r.deadline-(seconds-1)*1000:undefined
  ].filter((t):t is number=>t!==undefined && t>now))
  useEffect(()=>{
    if(!Number.isFinite(nextChange)) return
    const timer=setTimeout(()=>refresh(n=>n+1),Math.max(1,nextChange-offset-Date.now()+1))
    return ()=>clearTimeout(timer)
  },[nextChange,offset])
  const color=r.phase==='color'
  const picking=r.phase==='target'||r.phase==='link'
  const actor=color||picking?r.picker:r.turn
  const mine=r.me===actor
  const active=r.phase==='turn'
  const live=active && !paused && connected && !busy && seconds>0
  const can=live && mine
  const choosing=r.phase==='choice'
  const final=r.phase==='final'
  const top=r.pile.at(-1)!.card
  const cut=live && !mine && r.cut && !r.debt && history.length>0 && r.hand.find(c=>identicalCommon(c,top))
  const face=dialog==='details'?chosen:dialog==='played'?played?.card??top:undefined
  function explainTop(){setEntry(undefined);show('played')}
  const who=r.players[actor].name
  const instruction=picking?who+(r.phase==='link'?' escolhe a dupla':' escolhe quem compra'):
    color?(mine?'Escolha uma cor':who+' escolhe a cor'):
    r.debt?'Compre '+r.debt+' ou jogue +4':r.suit?'Jogue '+r.suit+' ou uma preta':
    'Jogue '+top.color+', '+top.value+' ou uma preta'
  const act=(action:string,value?:unknown)=>{show(undefined);send(action,value)}
  const problem=!connected?'Reconectando…':error
  const scene=r.scene && now<r.scene.until?r.scene:undefined
  const cue=paused && !scene && active
  const playedCount=useRef(history.length)
  useEffect(()=>{
    if(!scene && history.length>playedCount.current) sound('card')
    playedCount.current=history.length
  },[history.length])
  useEffect(()=>{
    if(scene) sound(scene.effect?'impact':scene.color?'flip':'card')
  },[scene?.until])
  useEffect(()=>{
    if(cue && mine) feedback('turn')
    else if(!paused && mine && (color||picking)) feedback('turn')
    else if(!paused && final){
      const winner=r.winners[0]??r.players.findIndex((_,i)=>!r.left.includes(i))
      feedback(winner===r.me?'win':'loss')
    }else if(!paused && choosing) sound('reveal')
  },[cue,mine,color,picking,paused,final,choosing])
  useEffect(()=>{if(index!==undefined) sound('slide')},[index])
  const otherTurn=active && !mine && !scene
  const currentSeat=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const seat=currentSeat.current
    const row=seat?.parentElement
    if(flights.length || scene || !seat || !row || row.scrollWidth<=row.clientWidth) return
    const left=row.scrollLeft+seat.getBoundingClientRect().left-row.getBoundingClientRect().left
    row.scrollTo({left:left+(seat.offsetWidth-row.clientWidth)/2,
      behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  },[actor,readyAt,!!scene,flights.length])
  const overlay=scene?<Impact rays={quality==='full'?12:quality==='balanced'?6:0} key={scene.until} {...scene} last={r.last?.until===scene.until && scene.title!=='Última!'?r.last.name:undefined}/>:
    cue && mine?<div className="turnCue" role="status"><b>Sua vez!</b></div>:null
  const info=dialog==='details'||dialog==='history'||dialog==='played'
  const notice=r.notice && now<r.notice.until?r.notice.text:''
  const modal=dialog==='buy'||dialog==='menu'||choosing||final||((color||picking)&&mine)
  return <div data-quality={quality} className={'ultima'+(mine&&!scene&&(active||color||picking)?' myTurn':'')}>
    <div className="utWrap" inert={modal||paused}>
      <div className="utHeader">
        <button aria-label="Opções da partida" onClick={()=>show('menu')}>☰</button>
        <div><small>ÚLTIMA! · ESPECIAL {r.direction===-1?'←':'→'}</small>
          <h2 key={readyAt} className={otherTurn?'turnName':''} aria-live="polite">
            {final?'Placar':choosing?'Fim de mão':mine?'Sua vez!':'Vez de '+who}
          </h2>
        </div>
        <b className={seconds<=5?'hot':''}>{seconds}s</b>
      </div>
      <div className={'seats'+(r.players.length<=3?' compactSeats':'')}>
        {r.players.map((p,i)=>r.left.includes(i)?null:<div key={p.id} data-seat={i} ref={actor===i?currentSeat:null}
          className={'seat'+(actor===i?' current':'')+(actor===i && cue && !mine?' announceSeat':'')}>
          <Avatar color={p.color}/><div><strong>{p.name}{i===r.me?' (você)':''}</strong>
          <div>{p.count?<><span className="miniDeck" aria-hidden="true">{Array.from({length:Math.min(3,p.count)},(_,n)=><span key={n}/>)}</span>
            {p.count} {p.count===1?'carta':'cartas'}</>:<b>{r.winners.indexOf(i)+1}º lugar</b>}</div></div>
        </div>)}
      </div>
      {!!r.links.length && <div className="linksBar">{r.links.map(([a,b])=><span key={a}><SymbolMark value="link"/>{r.players[a].name} + {r.players[b].name}</span>)}</div>}
      <div className="utTable">
        <div className="utHint" role="status">{problem||(cut?'Corte disponível · '+cut.value+' '+cut.color:notice)||(mine||!r.debt?instruction:'Compra de '+r.debt+' para '+who)}</div>
        <div className={'piles'+(scene?' struck':'')}>
          <div><button className="discard" aria-label="Explicar carta da mesa" onClick={explainTop}>
            {r.pile.map(({card,angle})=><div key={card.id} style={{transform:'rotate('+angle+'deg)'}}><Card face={card}/></div>)}
          </button><b className={r.suit??''}>{r.suit?'Cor · '+r.suit:'Na mesa'}</b></div>
          <div><button className="buyStack" aria-label={r.debt?'Comprar '+r.debt+' cartas':'Comprar uma carta'}
            disabled={!can||(!r.remaining&&!r.debt)} onClick={()=>show('buy')}>
            {Array.from({length:Math.ceil(r.remaining/14)},(_,n)=><span className="layer" key={n} style={{transform:'translateY('+((Math.ceil(r.remaining/14)-n)*1.8)+'px)'}}/>)}
            {r.remaining?<Card/>:<span>Vazio</span>}
          </button><b>Monte · {r.remaining}</b></div>
        </div>
      </div>
      <div className="utBottom">
        <div className="utCounts"><strong>Sua mão · {r.hand.length}</strong>
          <small>{r.winners.includes(r.me)?'Você terminou!':cut?'Você pode cortar!':active && mine?(r.debt?'Compra forçada +'+r.debt:'Compra livre'):'Aguarde sua vez'}</small>
        </div>
        <HandFan hand={r.hand} index={index} select={select}/>
        <div className="cardActions">
          {chosen && <button className="cardInfo" onClick={()=>show('details')}>Detalhes</button>}
          {active && mine && !!r.debt && <button disabled={!can} onClick={()=>show('buy')}>Comprar {r.debt}</button>}
          {cut?<button className="cutNow" onClick={()=>act('cut',cut.id)}>Cortar · {cut.value} {cut.color}</button>:
            <button disabled={!can||!chosen} onClick={()=>act('card',chosen?.id)}>Jogar carta</button>}
        </div>
      </div>
    </div>
    {flights.length>0 && <DrawFlights quality={quality} flights={flights} done={finishDraw}/>}
    <dialog className="faceInfo" ref={details} aria-label={dialog==='history'?'Histórico de jogadas':'Detalhes da carta'} onCancel={()=>show(undefined)}>
      {dialog==='history' && <>
        <h2>Histórico de jogadas</h2>
        {!history.length?<p>Ninguém jogou ainda.</p>:<div className="playLog">
          {history.map(({actor,card},i)=><button key={i} onClick={()=>{setEntry(i);show('played')}}>
            <span>#{i+1} · {r.players[actor].name}<br/><strong>{card.color==='preto'?descriptions[card.value][0]:card.value+' · '+card.color}</strong></span> ›
          </button>).reverse()}
        </div>}
      </>}
      {face && <>
        {dialog==='played' && <strong>{played?'Jogada por '+r.players[played.actor].name:'Carta da mesa'}</strong>}
        <Card face={face}/>
        {face.color==='preto'?<>
          <h2>{descriptions[face.value][0]}</h2>
          <p>{descriptions[face.value][1]}</p>
          {face.value!=='+4' && <p>Depois, escolha a próxima cor.</p>}
        </>:<><h2>Número {face.value} · Cor {face.color}</h2>
          <p>Sem efeito especial. Sobre ela, vale outra carta de cor {face.color}, de número {face.value} ou uma preta.</p></>}
        {dialog==='played' && <button className="back" onClick={()=>show('history')}>Ver histórico</button>}
      </>}
      {active && mine && <strong>Sua vez · {seconds}s</strong>}
      <button className="choice mint" onClick={()=>show(undefined)}>Voltar à mesa</button>
      {info && overlay}
    </dialog>
    {!info && overlay}
    {modal && !paused && <div className="utShade"><section role="dialog" aria-modal="true" className="panel">
      {problem && <p role="alert">{problem}</p>}
      {dialog==='menu'?<>
        <h2>Última! · Especial</h2>
        <button className="choice" onClick={explainTop}>{history.length?'Explicar última carta':'Explicar carta da mesa'}</button>
        <button className="choice" onClick={()=>show('history')}>Histórico de jogadas</button>
        <p>Combine cor ou número em até {turnMs/1000} segundos. Toque no monte para comprar sem passar a vez.</p>
        {r.cut && <p>Corte ativo. Fora da sua vez, use uma carta comum idêntica à última jogada para cortar. A ordem segue a partir de você.</p>}
        <p>Sobre uma compra forçada, jogue outro +4 ou compre e passe. Quem jogou o último +4 escolhe a cor.</p>
        <button className="choice mint" onClick={()=>show(undefined)}>Voltar à mesa</button>
      </>:dialog==='buy'?<>
        <h2>Comprar {r.debt?r.debt+' cartas':'uma carta'}?</h2>
        <p>{r.debt?'Você passa a vez.':'Você continua jogando.'} · {seconds}s</p>
        <button className="choice mint" disabled={!can} onClick={()=>act('buy')}>Sim, comprar</button>
        <button className="back" onClick={()=>show(undefined)}>Cancelar</button>
      </>:picking?<PickPlayers key={r.deadline} r={r} seconds={seconds} disabled={busy||!connected||!seconds} send={act}/>:color?<>
        {notice && <p>{notice}</p>}
        <h2>{instruction}</h2><strong>{seconds}s · Depois joga {r.players[r.turn].name}</strong>
        {mine && <div className="utColors">{colors.map(c=><button key={c} className={c} disabled={busy||!connected||!seconds} onClick={()=>act('color',c)}>{c}</button>)}</div>}
      </>:<>
        <h2>{final?'Ordem de chegada':r.players[r.winners.at(-1)!].name+' terminou!'}</h2>
        <button className="back" onClick={()=>show('history')}>Histórico de jogadas</button>
        {r.winners.map((i,n)=><div className="person" key={i}><b>{n+1}º</b><Avatar color={r.players[i].color}/>{r.players[i].name}</div>)}
        {final && <p>Sem colocação · {r.players.filter((_,i)=>!r.winners.includes(i)&&!r.left.includes(i)).map(p=>p.name).join(', ')||'—'}</p>}
        {final && !!r.left.length && <p>Saíram da mesa · {r.left.map(i=>r.players[i].name).join(', ')}</p>}
        {leader?<><button className="choice mint" disabled={busy||!connected} onClick={()=>act(final?'again':'continue')}>{final?'Jogar de novo':'Continuar a partida'}</button>
          <button className="choice" disabled={busy||!connected} onClick={()=>act(final?'finish':'end')}>{final?'Voltar ao lobby':'Encerrar e ver placar'}</button></>:
          <p>Aguardando o líder da sala.</p>}
      </>}
    </section></div>}
  </div>
}

function PickPlayers({r,seconds,disabled,send}:{r:TableView;seconds:number;disabled:boolean;send:Props['send']}){
  const [selected,set]=useState<number[]>([])
  const link=r.phase==='link'
  return <>
    <h2>{link?'Conectar duas pessoas':'Quem compra +2?'}</h2>
    <small>Sorteio automático em {seconds}s</small>
    <div className="pickList">{r.players.map((p,i)=>{
      if(r.left.includes(i)||r.winners.includes(i)||(!link&&i===r.me)) return null
      const marked=selected.includes(i)
      const partner=r.links.find(pair=>pair.includes(i))?.find(n=>n!==i)
      return <button key={p.id} disabled={disabled} aria-pressed={marked} onClick={()=>{
        if(!link) send('pick',[i])
        else set(current=>current.includes(i)?current.filter(n=>n!==i):[...current.slice(-1),i])
      }}><Avatar color={p.color}/><span>{p.name}{i===r.me?' (você)':''}
        {partner!==undefined && <small>Conexão com {r.players[partner].name}</small>}</span>{marked?'✓':''}</button>
    })}</div>
    {link && <button className="choice mint" disabled={disabled||selected.length!==2} onClick={()=>send('pick',selected)}>Conectar · {selected.length}/2</button>}
  </>
}
function Impact({title,text,effect,color,last,rays}:Scene & {last?:string;rays:number}){
  return <div className="sceneShade"><div className={'wildImpact '+(color??'')} role="status">
    <div aria-hidden="true">{Array.from({length:rays},(_,i)=><span key={i} style={{transform:'rotate('+i*360/rays+'deg)'}}/>)}</div>
    {effect==='+4'?<svg className="impactMark" viewBox="0 0 146 98" role="img" aria-label="+4">
      <path d="M24 20H42V40H61V58H42V78H24V58H5V40H24Z M105 5H128V51H139V68H128V84H107V68H70V51Z M92 51H107V30Z"
        fill="var(--yellow)" fillRule="evenodd" stroke="var(--ink)" strokeWidth="7" strokeLinejoin="round" paintOrder="stroke fill"/>
    </svg>:effect && <b className="specialPop"><SymbolMark value={effect}/></b>}
    <strong>{title}</strong>
    <p>{text}</p>
    {last && <small>Última carta de {last}!</small>}
  </div></div>
}
