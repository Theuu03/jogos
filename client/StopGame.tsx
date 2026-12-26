import React,{useEffect,useRef,useState} from 'react'
import type {Socket} from 'socket.io-client'
import {canVote,complete,categoryLabel,type StopAction,type StopView} from '../stop-model.js'
import {scoreFeedback,sound} from './Sound.js'
import {Avatar} from './Avatar.js'

type Props={r:StopView;socket:Socket;me:string;leader:boolean;busy:boolean;connected:boolean
  offset:number;error:string;command:(action:'again'|'finish')=>void}
type Send=(m:Omit<StopAction,'id'>)=>void

function Ballot({r,me,send,disabled}:{r:StopView;me:string;send:Send;disabled:boolean}) {
  const [votes,setVotes]=useState<Record<number,boolean>>({})
  const results=r.phase==='points'
  const groups=r.groups!
  const eligible=(i:number)=>canVote(groups[i],me)
  const ready=groups.every((_,i)=>!eligible(i)||votes[i]!==undefined)
  return <>
    <p className="caption">{results?'Pontuação da categoria':r.confirmed+'/'+r.players.length+' já confirmaram'}</p>
    <div className="stopList" key={r.index}>
      {!groups.length && <p>Ninguém respondeu nesta categoria.</p>}
      {groups.map((g,i)=><article className="response" key={i}>
        <strong>{g.text}</strong>
        <div className="authors">{r.players.filter(p=>g.authors.includes(p.id)).map(p=>
          <span key={p.id}><Avatar color={p.color}/>{p.name}{p.id===me?' (você)':''}</span>)}</div>
        {results?<b className={'award pts'+g.points}>{g.points} pts</b>:
          !eligible(i)?<small>Sua resposta · sem voto</small>:
          <div className="marks" role="group" aria-label={'Avaliar '+g.text}>
            {[true,false].map(valid=><button key={String(valid)} className={valid?'pts10':'pts0'} aria-pressed={votes[i]===valid}
              aria-label={valid?'Vale':'Não vale'} disabled={disabled||r.voted} onClick={()=>setVotes({...votes,[i]:valid})}>{valid?'✓':'✕'}</button>)}
          </div>}
      </article>)}
    </div>
    {!results && <button className="choice mint" disabled={!ready||disabled||r.voted}
      onClick={()=>send({action:'confirm',index:r.index,votes:groups.map((_,i)=>votes[i]??false)})}>
      {r.voted?'Votos confirmados ✓':'Confirmar votos'}
    </button>}
  </>
}

function Ranking({r}: {r:StopView}) {
  const ranking=r.players.map((p,i)=>({...p,points:r.totals!.reduce((n,row)=>n+row[i],0)}))
    .sort((a,b)=>b.points-a.points)
  return <div className="stopList">
    <h2>{ranking[0].points===ranking[1].points?'Empate!':ranking[0].name+' venceu!'}</h2>
    {ranking.map(p=><div key={p.id} className="person">
      <Avatar color={p.color}/><strong>{p.name}</strong><small>{p.points} pts</small>
    </div>)}
    {r.categories.map((name,i)=><details key={name} className="detailsScore"><summary>{categoryLabel(name)}</summary>
      {r.players.map((p,j)=><div className="row" key={p.id}>{p.name}<b>{r.totals![i][j]} pts</b></div>)}
    </details>)}
  </div>
}

export function StopGame({r,socket,me,connected,leader,offset,busy,error,command}:Props){
  const [values,setValues]=useState(()=>r.own??r.categories.map(()=>''))
  const latest=useRef(values)
  const [delta,setDelta]=useState(offset)
  const [time,tick]=useState(Date.now)
  const [message,report]=useState('')
  const [sending,setSending]=useState(false)
  const menu=useRef<HTMLDialogElement>(null)
  const shell=useRef<HTMLDivElement>(null)
  const pending=useRef<Promise<unknown>>(Promise.resolve())
  const touched=useRef(false)
  const now=time+delta
  const seconds=Math.max(0,Math.ceil((r.deadline-now)/1000))
  const unlocked=now>=r.unlocks
  const disabled=busy || sending || !connected || !seconds
  const all=values.every(v=>complete(v,r.letter))
  const vote=r.phase==='vote'||r.phase==='points'
  const final=r.phase==='final'
  useEffect(()=>{
    if(r.phase==='intro' && r.letter) sound('reveal')
    if(r.phase==='write') sound('go')
    if(r.phase==='closed') sound('stop')
    if(r.phase==='vote') sound('flip')
    if(r.phase==='final' && r.totals) scoreFeedback(
      r.players.map((_,i)=>r.totals!.reduce((sum,row)=>sum+row[i],0)),r.players.findIndex(p=>p.id===me))
  },[r.phase,r.letter])
  useEffect(()=>{
    const id=setInterval(()=>tick(Date.now()),100)
    const viewport=window.visualViewport
    function resize(){
      if(!viewport || !shell.current)return
      shell.current.style.height=viewport.height+'px'
      shell.current.style.top=viewport.offsetTop+'px'
      shell.current.classList.toggle('compact',viewport.height<550)
      if(document.activeElement instanceof HTMLInputElement)
        document.activeElement.scrollIntoView({block:'nearest'})
    }
    resize()
    viewport?.addEventListener('resize',resize)
    viewport?.addEventListener('scroll',resize)
    return ()=>{
      clearInterval(id)
      viewport?.removeEventListener('resize',resize)
      viewport?.removeEventListener('scroll',resize)
    }
  },[])
  useEffect(()=>{
    if(!connected)return
    const before=Date.now()
    socket.timeout(4000).emitWithAck('alphabet:time').then(server=>setDelta(server-(Date.now()+before)/2)).catch(()=>{})
  },[connected,socket])

  // Envia em ordem. Durante uma digitação rápida, conserva só o rascunho mais recente.
  const send:Send=(m)=>{
    if (m.action!=='draft' && m.action!=='seal') setSending(true)
    pending.current=pending.current.then(async()=>{
      if(m.action==='draft' && latest.current!==m.answers)return
      try {
        if(!socket.connected) throw Error()
        const ack=await socket.timeout(4500).emitWithAck('stop:move',{...m,id:r.id})
        if(m.action!=='seal') report(ack.error??'')
      } catch { report('Não foi possível enviar. Confira a conexão.') }
      finally { if(m.action!=='draft' && m.action!=='seal')setSending(false) }
    })
  }
  useEffect(()=>{
    report('')
    if(!connected||!touched.current)return
    if(r.phase==='closed')send({action:'seal',answers:latest.current})
    if(r.phase==='write')send({action:'draft',answers:latest.current})
  },[r.phase,r.index,connected])

  return <div className="stopGame" ref={shell}>
    <section className="stopSheet">
      <div className="stopHead">
        <button aria-label="Opções da partida" onClick={()=>menu.current?.showModal()}>☰</button>
        <b>STOP!</b>
        <strong>{final?'Fim':r.phase==='intro'?'Sorteio':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}</strong>
      </div>
      {!connected && <p>Reconectando…</p>}
      {(error||message) && <p role="alert">{error||message}</p>}
      {r.phase==='intro' && <div className="stopIntro" role="status">
        <h2>A letra sorteada é…</h2>
        {r.letter?<strong>{r.letter}</strong>:<span aria-hidden="true">?</span>}
      </div>}
      {r.phase==='write' && <>
        <div className="prompt"><b>{r.letter}</b><div>Comece com {r.letter}<small>
          {unlocked?'Complete tudo para pedir Stop!':'Stop e votação em '+Math.ceil((r.unlocks-now)/1000)+'s'}
        </small></div></div>
        <div className="stopList">
          {r.categories.map((name,i)=><label className="answer" key={name}>{categoryLabel(name)}
            <input value={values[i]} type="text" maxLength={60} autoComplete="off" autoCorrect="off"
              readOnly={!seconds} spellCheck={false} placeholder={r.letter+'…'}
              className={!values[i]?'':complete(values[i],r.letter)?'good':'incomplete'}
              enterKeyHint={i===values.length-1?'done':'next'}
              onKeyDown={e=>{
                if(e.key==='Enter' && !e.nativeEvent.isComposing){
                  e.preventDefault()
                  const fields=e.currentTarget.closest('.stopList')!.querySelectorAll('input')
                  if(fields[i+1])fields[i+1].focus()
                  else e.currentTarget.blur()
                }
              }}
              onChange={e=>{
                const next=values.slice()
                next[i]=e.target.value
                touched.current=true
                latest.current=next
                setValues(next)
                send({action:'draft',answers:next})
              }}/>
          </label>)}
        </div>
        {r.closeVotes>0 && <p className="caption" aria-live="polite">{r.closeVotes}/{r.players.length} votos para encerrar</p>}
        <div className="stopActions">
          <button className="choice" disabled={!unlocked||disabled||r.requested}
            onClick={()=>send({action:'close',answers:values})}>{r.requested?'Voto registrado ✓':'Votar para encerrar'}</button>
          <button className="choice stopCall" disabled={!unlocked||disabled||!all}
            onClick={()=>send({action:'stop',answers:values})}>STOP!</button>
        </div>
      </>}
      {r.phase==='closed' && <div className="closeSplash"><h2>{r.reason}</h2><p>Vamos conferir as respostas!</p></div>}
      {vote && <>
        <h2>{categoryLabel(r.categories[r.index])}</h2>
        <small>Categoria {r.index+1} de {r.categories.length} · Letra {r.letter}</small>
        <Ballot key={r.index} r={r} me={me} send={send} disabled={disabled}/>
      </>}
      {final && <>
        <Ranking r={r}/>
        {leader?<><button disabled={busy||!connected} className="choice mint" onClick={()=>command('again')}>Jogar de novo</button>
          <button className="back" disabled={busy||!connected} onClick={()=>command('finish')}>Voltar ao lobby</button></>:
          <p>Aguardando o líder da sala.</p>}
      </>}
      <dialog ref={menu} className="scoreMenu">
        <h2>Stop{r.letter && ' · Letra '+r.letter}</h2>
        <p>Vocês têm {(r.ends-r.starts)/1000} s para responder. {r.unlocks===r.starts?'Desde o início': 'Após '+(r.unlocks-r.starts)/1000+' s'}, quem completou a ficha pode pedir Stop. Todos podem votar para encerrar por unanimidade.</p>
        <p>Vocês têm 10 segundos por categoria. Só os votos confirmados contam. Respostas aprovadas valem 10 pontos se forem únicas ou 5 por pessoa se forem repetidas.</p>
        <button className="choice mint" onClick={()=>menu.current?.close()}>Fechar</button>
      </dialog>
    </section>
  </div>
}
