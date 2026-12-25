import React,{useEffect,useRef,useState} from 'react'
import {colors,type Face,type TableView} from '../ultima-model.js'
import {Avatar} from './Avatar.js'
import './ultima.css'

function Card({face}:{face?:Face}){
  if(!face) return <span className="tile reverse" aria-hidden="true"><b>Última!</b></span>
  return <span className={'tile '+face.color} aria-hidden="true">
    <small>{face.value}</small>
    <strong>{face.value}</strong>
    <small>{face.value}</small>
  </span>
}
type Props={r:TableView;leader:boolean;busy:boolean;connected:boolean;offset:number;error:string;send:(action:string,value?:unknown)=>void}
export function Ultima({r,leader,busy,connected,offset,error,send}:Props){
  const [clock,setClock]=useState(Date.now)
  const [selected,select]=useState<number>()
  const [dialog,show]=useState<'buy'|'menu'|'details'>()
  const chosen=r.hand.find(c=>c.id===selected)
  const details=useRef<HTMLDialogElement>(null)
  const fan=useRef<HTMLDivElement>(null)
  const previous=useRef(r.hand.length)
  useEffect(()=>{
    const timer=setInterval(()=>setClock(Date.now()),100)
    return ()=>clearInterval(timer)
  },[])
  useEffect(()=>{
    if(!chosen) select(undefined)
    show(current=>current==='buy'||r.phase==='choice'||r.phase==='final'||(r.phase==='color'&&r.picker===r.me)?undefined:current)
    if(!chosen && r.hand.length>previous.current) fan.current?.lastElementChild?.scrollIntoView({inline:'end',block:'nearest'})
    previous.current=r.hand.length
  },[r.rev])
  useEffect(()=>{
    if(dialog==='details') details.current?.showModal()
    else details.current?.close()
  },[dialog])
  const now=clock+offset
  const seconds=Math.max(0,Math.ceil((r.deadline-now)/1000))
  const color=r.phase==='color'
  const actor=color?r.picker:r.turn
  const mine=r.me===actor
  const active=r.phase==='turn'
  const can=active && mine && connected && !busy && seconds>0
  const choosing=r.phase==='choice'
  const final=r.phase==='final'
  const top=r.pile.at(-1)!.card
  const who=r.players[actor].name
  const instruction=color?(mine?'Escolha uma cor':who+' escolhe a cor'):
    r.debt?'Compre '+r.debt+' ou jogue +4':r.suit?'Jogue '+r.suit+' ou +4':
    'Jogue '+top.color+', '+top.value+' ou +4'
  const act=(action:string,value?:unknown)=>{show(undefined);select(undefined);send(action,value)}
  const problem=!connected?'Reconectando…':error
  const flash=r.last && now<r.last.until
  const notice=r.notice && now<r.notice.until?r.notice.text:''
  const modal=dialog==='buy'||dialog==='menu'||choosing||final||(color&&mine)
  const impact=r.impact && now<r.impact.until?r.impact:undefined
  return <div className={'ultima'+(mine&&(active||color)?' myTurn':'')}>
    <div className="utWrap" inert={modal}>
      <div className="utHeader">
        <button aria-label="Opções da partida" onClick={()=>show('menu')}>☰</button>
        <div><small>ÚLTIMA! · ESPECIAL</small><h2>{final?'Placar':choosing?'Fim de mão':mine?'Sua vez!':'Vez de '+who}</h2></div>
        <b className={seconds<=5?'hot':''}>{seconds}s</b>
      </div>
      <div className={'seats'+(r.players.length<=3?' compactSeats':'')}>
        {r.players.map((p,i)=>r.left.includes(i)?null:<div key={p.id} className={'seat'+(actor===i?' current':'')}>
          <Avatar color={p.color}/><div><strong>{p.name}{i===r.me?' (você)':''}</strong>
          <div>{p.count?<><span className="miniDeck" aria-hidden="true">{Array.from({length:Math.min(3,p.count)},(_,n)=><span key={n}/>)}</span>
            {p.count} {p.count===1?'carta':'cartas'}</>:<b>{r.winners.indexOf(i)+1}º lugar</b>}</div></div>
        </div>)}
      </div>
      <div className="utTable">
        <div className="utHint" role="status">{problem||notice||(mine||!r.debt?instruction:'Compra de '+r.debt+' para '+who)}</div>
        <div className={'piles'+(impact?' struck':'')}>
          <div><div className="discard">
            {r.pile.map(({card,angle})=><div key={card.id} style={{transform:'rotate('+angle+'deg)'}}><Card face={card}/></div>)}
          </div><b className={r.suit??''}>{r.suit?'Cor · '+r.suit:'Na mesa'}</b></div>
          <div><button className="buyStack" aria-label={r.debt?'Comprar '+r.debt+' cartas':'Comprar uma carta'}
            disabled={!can||(!r.remaining&&!r.debt)} onClick={()=>show('buy')}>
            {Array.from({length:Math.ceil(r.remaining/9)},(_,n)=><span className="layer" key={n} style={{transform:'translateY('+((Math.ceil(r.remaining/9)-n)*1.8)+'px)'}}/>)}
            {r.remaining?<Card/>:<span>Vazio</span>}
          </button><b>Monte · {r.remaining}</b></div>
        </div>
      </div>
      <div className="utBottom">
        <div className="utCounts"><strong>Sua mão · {r.hand.length}</strong>
          <small>{r.winners.includes(r.me)?'Você terminou!':active && mine?(r.debt?'Compra forçada +'+r.debt:'Compra livre'):'Aguarde sua vez'}</small>
        </div>
        <div className="handScroll" ref={fan}>
          {r.hand.map(c=><button key={c.id} aria-label={c.value+' '+c.color}
            aria-pressed={selected===c.id} onClick={e=>{
              e.currentTarget.scrollIntoView({inline:'nearest',block:'nearest'})
              select(selected===c.id?undefined:c.id)
            }}><Card face={c}/></button>)}
        </div>
        <div className="cardActions">
          {chosen && <button className="cardInfo" onClick={()=>show('details')}>Detalhes</button>}
          {active && mine && !!r.debt && <button disabled={!can} onClick={()=>show('buy')}>Comprar {r.debt}</button>}
          <button disabled={!can||selected===undefined} onClick={()=>act('card',selected)}>Jogar carta</button>
        </div>
      </div>
    </div>
    <dialog className="faceInfo" ref={details} aria-label="Detalhes da carta" onCancel={()=>show(undefined)}>
      {chosen && <>
        <Card face={chosen}/>
        {chosen.color==='preto'?<>
          <h2>+4 · Compra forçada</h2>
          <p>O próximo jogador compra 4 cartas e perde a vez. Se jogar outro +4, passa a compra adiante e soma mais 4.</p>
          <p>Quem jogou o último +4 escolhe a cor depois da compra.</p>
        </>:<h2>Número {chosen.value} · Cor {chosen.color}</h2>}
        {active && mine && <strong>Sua vez · {seconds}s</strong>}
        <button className="choice mint" onClick={()=>show(undefined)}>Voltar à mesa</button>
      </>}
      {impact && <Impact key={impact.until} total={impact.total}/>}
    </dialog>
    {impact && dialog!=='details' && <Impact key={impact.until} total={impact.total}/>}
    {modal && <div className="utShade"><section role="dialog" aria-modal="true" className="panel">
      {problem && <p role="alert">{problem}</p>}
      {dialog==='menu'?<>
        <h2>Última! · Especial</h2>
        <p>Combine cor ou número em até 20 segundos. Toque no monte para comprar sem passar a vez.</p>
        <p>Sobre uma compra forçada, jogue outro +4 ou compre e passe. Quem jogou o último +4 escolhe a cor.</p>
        <button className="choice mint" onClick={()=>show(undefined)}>Voltar à mesa</button>
        <button className="back" onClick={()=>{if(confirm(leader?'Encerrar a partida para todos?':'Sair da sala?'))act(leader?'finish':'leave')}}>{leader?'Encerrar partida':'Sair da sala'}</button>
      </>:dialog==='buy'?<>
        <h2>Comprar {r.debt?r.debt+' cartas':'uma carta'}?</h2>
        <p>{r.debt?'Você passa a vez.':'Você continua jogando.'} · {seconds}s</p>
        <button className="choice mint" disabled={!can} onClick={()=>act('buy')}>Sim, comprar</button>
        <button className="back" onClick={()=>show(undefined)}>Cancelar</button>
      </>:color?<>
        {notice && <p>{notice}</p>}
        <h2>{instruction}</h2><strong>{seconds}s · Depois joga {r.players[r.turn].name}</strong>
        {mine && <div className="utColors">{colors.map(c=><button key={c} className={c} disabled={busy||!connected||!seconds} onClick={()=>act('color',c)}>{c}</button>)}</div>}
      </>:<>
        <h2>{final?'Ordem de chegada':r.players[r.winners.at(-1)!].name+' terminou!'}</h2>
        {r.winners.map((i,n)=><div className="person" key={i}><b>{n+1}º</b><Avatar color={r.players[i].color}/>{r.players[i].name}</div>)}
        {final && <p>Sem colocação · {r.players.filter((_,i)=>!r.winners.includes(i)&&!r.left.includes(i)).map(p=>p.name).join(', ')||'—'}</p>}
        {final && !!r.left.length && <p>Saíram da mesa · {r.left.map(i=>r.players[i].name).join(', ')}</p>}
        {leader?<><button className="choice mint" disabled={busy||!connected} onClick={()=>act(final?'again':'continue')}>{final?'Jogar de novo':'Continuar a partida'}</button>
          <button className="choice" disabled={busy||!connected} onClick={()=>act(final?'finish':'end')}>{final?'Voltar ao lobby':'Encerrar e ver placar'}</button></>:
          <><p>Aguardando o líder da sala.</p><button className="back" onClick={()=>act('leave')}>Sair da sala</button></>}
      </>}
    </section></div>}
    {flash && <div className="lastFlash" key={r.last!.until} role="status"><strong>Última!</strong><b>{r.last!.name}</b></div>}
  </div>
}

function Impact({total}:{total:number}){
  return <div className="wildImpact" role="status">
    <div aria-hidden="true">{Array.from({length:12},(_,i)=><span key={i} style={{transform:'rotate('+i*30+'deg)'}}/>)}</div>
    <b>+4</b>
    <strong>{total>4?'Acumulou! +'+total:'Compra forçada!'}</strong>
  </div>
}
