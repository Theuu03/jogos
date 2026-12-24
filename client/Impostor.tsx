import React, { useEffect, useState } from 'react'
import type { RoundView } from '../impostor.js'
import { Avatar } from './Avatar.js'

type Props = {
  round:RoundView; leader:boolean; busy:boolean
  act:(action:string,value?:unknown)=>void
}

function Result({round:r}:{round:RoundView}) {
  const [step,setStep] = useState(0)
  useEffect(()=>{
    const first = setTimeout(()=>setStep(1),1000)
    const next = setTimeout(()=>setStep(2),2000)
    return ()=>{ clearTimeout(first);clearTimeout(next) }
  },[])
  const normalize = (s:string)=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const hit=normalize(r.word!)===normalize(r.guess!)
  return <div className="answers" aria-live="polite">
    <p>A palavra era…</p>
    <strong className="ticket">{step?r.word:'•••'}</strong>
    {step>0 && <><p>{r.people[r.spy!].name} achou que era…</p>
      <strong className="ticket pink">{step===2?r.guess:'•••'}</strong></>}
    {step===2 && <h2>{hit?'O impostor acertou!':'O impostor errou!'}</h2>}
  </div>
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
  const end = phase==='result'||phase==='cancelled'
  useEffect(()=>{
    if (phase!=='result') return
    const timer = setTimeout(()=>setReady(true),2200)
    return ()=>clearTimeout(timer)
  },[phase])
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
      <h2>Segredo guardado!</h2>
      <p>{r.seen} de {people.length} já viram a carta. Aguarde o restante da turma.</p>
    </> : !r.open || covered ? <>
      <Avatar color={player.color}/>
      <h2>{local?'Vez de '+player.name:'Sua carta, '+player.name}</h2>
      <p>Só você pode olhar. Proteja a tela!</p>
      <button className="choice" disabled={busy} onClick={()=>{cover(false);if(!r.open)act('open')}}>
        {local?'Eu sou '+player.name:'Ver minha carta'}
      </button>
      {local && <small>{turn+1} de {people.length}</small>}
    </> : <>
      {spy ? <>
        <strong className="ticket pink">Você é o impostor!</strong>
        <p>Disfarce, ouça as pistas e tente descobrir a palavra.</p>
      </> : <>
        <p>Sua palavra secreta é…</p><strong className="ticket">{r.word}</strong>
        <p>Dê uma pista sem dizer a palavra.</p>
      </>}
      {button(local ? turn===people.length-1?'Ocultar e começar':'Passar pra próxima pessoa':'Já vi, ocultar carta','hide')}
    </>}
  </>
  const tally = <div className="tally">
    {people.map((p,i)=>!p.out && <div key={i} className="person">
      <Avatar color={p.color}/><strong>{p.name}</strong><small>{p.votes} {p.votes===1?'voto':'votos'}</small>
    </div>)}
  </div>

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
        <p>Em ordem, deem uma pista cada. Quem está disfarçando?</p>
        <div className="chips">{people.map((p,i)=><span key={i} className={p.out?'out':''}>
          <Avatar color={p.color}/>{p.name}{p.out?' · fora':''}</span>)}</div>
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
      {phase==='result' && <Result round={r}/>}
      {phase==='cancelled' && <><h2>Rodada interrompida</h2><p>Um jogador saiu. Voltem ao lobby ou comecem uma nova partida.</p></>}
      {end && (ready || phase==='cancelled') && (leader ? <>
        {button('Jogar de novo','again')}{button('Voltar ao lobby','finish',false,'back')}
      </> : <p>Aguardando o líder escolher a próxima partida.</p>)}
      {!end && leader && <button className="back" disabled={busy} onClick={()=>setConfirm('finish')}>Encerrar partida</button>}
    </>}
  </section>
}
