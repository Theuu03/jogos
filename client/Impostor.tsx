import React, { useEffect, useState } from 'react'
import type { RoundView } from '../impostor.js'
import { Avatar } from './Avatar.js'
import {feedback,sound} from './Sound.js'

type Props = {
  round:RoundView; leader:boolean; busy:boolean
  act:(action:string,value?:unknown)=>void
}

function Result({round:r,children}:{round:RoundView;children:React.ReactNode}) {
  const [step,setStep] = useState(0)
  useEffect(()=>{
    if (step === 4) return
    const timer = setTimeout(()=>setStep(step+1),2500)
    return ()=>clearTimeout(timer)
  },[step])
  const normalize = (s:string)=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const hit=normalize(r.word!)===normalize(r.guess!)
  useEffect(()=>{
    if(step===4) feedback((r.local?hit:hit===(r.spy===r.turn))?'win':'loss')
    else sound(step%2?'reveal':'suspense')
  },[step,hit])
  const dots = <span className="suspense" aria-hidden="true"><i/><i/><i/></span>
  return <><div className="answers" aria-live="polite">
    <p>A palavra era…</p>
    <strong className="ticket">{step?<span>{r.word}</span>:dots}</strong>
    {step>=2 && <><p>{r.people[r.spy!].name} achou que era…</p>
      <strong className="ticket pink">{step>=3?<span>{r.guess}</span>:dots}</strong></>}
    {step===4 && <h2>{hit?'O impostor acertou!':'O impostor errou!'}</h2>}
  </div>{step===4 && children}</>
}

export function Impostor({round:r,leader,busy,act}:Props) {
  const [guess,setGuess] = useState('')
  const [target,pick] = useState<number>()
  const [confirm,setConfirm] = useState('')
  const [ready,setReady] = useState(false)
  const [covered,cover] = useState(false)
  const {phase,local,people,turn} = r
  const player = people[turn]
  const spy = r.spy===undefined?undefined:people[r.spy]
  const active = people.filter(p=>!p.out).length
  const canGuess = local || r.spy===turn
  useEffect(()=>{
    if(phase==='cards' && r.open && !covered) sound('flip')
    if(phase==='verdict'||phase==='guess') sound('impact')
    if(phase==='guess' && canGuess) feedback('turn')
  },[phase,r.open,covered])
  useEffect(()=>{
    const protect = ()=>{ if(document.hidden) cover(true) }
    document.addEventListener('visibilitychange',protect)
    return ()=>document.removeEventListener('visibilitychange',protect)
  },[])
  function button(label:string,action:string,disabled=false,style='choice mint',value?:unknown) {
    return <button type="button" className={style} disabled={busy||disabled} onClick={()=>{
      if (action==='hide') cover(true)
      act(action,value)
    }}>{label}</button>
  }
  const reveal = <button className="choice" disabled={busy} onClick={()=>setConfirm('reveal')}>Revelar o impostor</button>
  const card = phase==='cards' && <>
    {r.read ? <>
      <h2>Você está pronto!</h2>
      <p>{r.seen} de {people.length} prontos. Se rever a carta, confirme de novo para começar.</p>
      <button className="choice" disabled={busy} onClick={()=>{cover(false);act('review')}}>Rever minha carta</button>
    </> : !r.open || covered ? <>
      <Avatar color={player.color}/>
      <h2>{local?'Vez de '+player.name:'Sua carta, '+player.name}</h2>
      <p>Só você pode olhar. Proteja a tela!</p>
      <button className="choice" disabled={busy} onClick={()=>{cover(false);if(!r.open)act('open')}}>
        {local?'Eu sou '+player.name:'Ver minha carta'}
      </button>
      {local && <small>{r.seen} de {people.length} prontos</small>}
      {local && !r.open && turn>0 && r.seen===turn && <details>
        <summary>Alguém quer rever a carta?</summary>
        <p>Passe o celular para quem vai rever. Essa pessoa precisa confirmar de novo.</p>
        {people.slice(0,turn).map((p,i)=><button key={i} className="candidate" disabled={busy}
          onClick={()=>act('review',i)}><Avatar color={p.color}/>{p.name}</button>)}
      </details>}
    </> : <>
      {spy ? <>
        <strong className="ticket pink">Você é o impostor!</strong>
        <p>Disfarce, ouça as pistas e tente descobrir a palavra.</p>
      </> : <>
        <p>Sua palavra secreta é…</p><strong className="ticket">{r.word}</strong>
        <p>Dê uma pista sem dizer a palavra.</p>
      </>}
      {button(local ? r.seen===people.length-1?'Ocultar e começar':'Estou pronto, passar o celular':'Estou pronto, ocultar carta','hide')}
    </>}
  </>
  const tally = <div className="tally">
    {people.map((p,i)=>!p.out && <div key={i} className="person">
      <Avatar color={p.color}/><strong>{p.name}</strong><small>{p.votes} {p.votes===1?'voto':'votos'}</small>
    </div>)}
  </div>

  const endActions = leader ? <>
    {button('Jogar de novo','again')}{button('Voltar ao lobby','finish',false,'back')}
  </> : <p>Aguardando o líder escolher a próxima partida.</p>
  return <section className="impostor">
    <div className="badge">
      <svg width="36" height="23" viewBox="0 0 40 24" aria-hidden="true">
        <path fill="var(--ink)" d="M1 5Q9 0 20 5Q31 0 39 5L36 15Q32 25 20 16Q8 25 4 15Z"/>
        <path fill="white" d="M7 8l9 3Q10 18 7 8M33 8l-9 3Q30 18 33 8"/>
      </svg> Impostor
    </div>
    {confirm ? <>
      <h2>{confirm==='reveal'?'Revelar o impostor agora?':'Encerrar a partida?'}</h2>
      <p>{confirm==='reveal'?'Todos vão descobrir quem é.':'A rodada será perdida.'}</p>
      {button(confirm==='reveal'?'Sim, revelar':'Sim, voltar ao lobby',confirm)}
      <button className="back" onClick={()=>setConfirm('')}>Cancelar</button>
    </> : <>
      {card}
      {phase==='talk' && <>
        <h2>Hora das pistas!</h2>
        <p>Ordem sugerida para as dicas</p>
        <div className="chips">{(r.order??people.map((_,i)=>i).filter(i=>!people[i].out)).map((i,n)=>
          <span key={i}><b>{n+1}º</b><Avatar color={people[i].color}/>{people[i].name}</span>)}</div>
        {people.some(p=>p.out) && <small>Fora da rodada · {people.filter(p=>p.out).map(p=>p.name).join(', ')}</small>}
        {local?reveal:leader?button('Iniciar votação','voteStart'):<p>Aguarde o líder abrir a votação.</p>}
      </>}
      {phase==='vote' && <>
        <h2>Quem é o impostor?</h2>
        <p>{r.votes} de {active} votos</p>
        {player.out ? <p>Você está fora da votação.</p> : r.choice!==undefined ? <p>Voto registrado!</p> : <>
          {people.map((p,i)=>!p.out && i!==turn && <button key={i} className="candidate" aria-pressed={target===i}
            disabled={busy} onClick={()=>pick(i)}><Avatar color={p.color}/>{p.name}{target===i?' ✓':''}</button>)}
          {button('Confirmar voto','vote',target===undefined,'choice mint',target)}
        </>}
        {leader?button('Mostrar resultado da votação','tally',r.votes!==active,'choice'):r.votes===active && <p>Aguardando o líder mostrar os votos.</p>}
      </>}
      {phase==='verdict' && <>
        <h2>{r.suspect===-1?'Empate!':people[r.suspect!].name+' não era o impostor!'}</h2>
        {tally}
        {leader ? <>
          <p>{r.suspect===-1?'Ninguém sai nesta rodada.':'Ao continuar, a pessoa mais votada fica fora das próximas votações.'}</p>
          {button('Continuar tentando','continue')}{reveal}
        </> : <p>Aguardando a decisão do líder.</p>}
      </>}
      {phase==='guess' && spy && <>
        {r.suspect===r.spy && tally}
        <Avatar color={spy.color}/>
        <h2>{spy.name} é o impostor!</h2>
        {canGuess ? <>
          {local && !ready ? <>
            <p>Passe o celular para {spy.name} dar o palpite em segredo.</p>
            <button className="choice" onClick={()=>setReady(true)}>Eu sou {spy.name}</button>
          </> : <form autoComplete="off" onSubmit={e=>{
            e.preventDefault()
            if (guess.trim()) {
              act('guess',guess.trim())
              setGuess('')
            }
          }}>
            <label htmlFor="guess">Sem mostrar a ninguém, qual era a palavra?</label>
            <input type="text" id="guess" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              maxLength={60} value={guess} placeholder="Seu palpite" onChange={e=>setGuess(e.target.value)}/>
            <button className="choice" disabled={!guess.trim()||busy}>Enviar palpite</button>
          </form>}
        </> : <p>Aguardando o palpite secreto de {spy.name}.</p>}
      </>}
      {phase==='sealed' && <>
        <h2>Palpite guardado!</h2>
        {canGuess ? <><p>Agora todos podem olhar.</p>{button('Mostrar resultado','show')}</> : <p>{spy?.name} vai mostrar o resultado.</p>}
      </>}
      {phase==='result' && <Result round={r}>{endActions}</Result>}
      {phase==='cancelled' && <><h2>Rodada interrompida</h2><p>Um jogador saiu. Voltem ao lobby ou comecem uma nova partida.</p>{endActions}</>}
    </>}
  </section>
}
