import React, { useEffect, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import { letters, initial, normalize, standings, reviewAt, approved, type Alphabet, type AlphabetAction } from '../alphabet-model.js'
import {feedback,scoreFeedback,sound} from './Sound.js'
import { Avatar } from './Avatar.js'
import './alphabet.css'

type Props = {
  board:Alphabet; socket:Socket; me:string; leader:boolean; busy:boolean
  connected:boolean; offset:number; error:string; command:(action:'again'|'finish')=>void
}

export function AlphabetGame({board:r,socket,me,leader,busy,connected,offset,error,command}:Props) {
  const field = useRef<HTMLInputElement>(null)
  const shell = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDialogElement>(null)
  const [clock,setClock]=useState(Date.now)
  const [delta,setDelta]=useState(offset)
  const [word,setWord]=useState('')
  const [warning,warn]=useState({text:'',until:0})
  const [review,showReview]=useState(false)
  const [pending,setPending]=useState(false)
  useEffect(()=>{
    const tick=()=>setClock(Date.now())
    const timer=setInterval(tick,100)
    const resize=()=>{
      const v=window.visualViewport
      if(!v || !shell.current) return
      shell.current.style.height=v.height+'px'
      shell.current.style.top=v.offsetTop+'px'
    }
    resize()
    window.visualViewport?.addEventListener('resize',resize)
    window.visualViewport?.addEventListener('scroll',resize)
    return ()=>{
      clearInterval(timer)
      window.visualViewport?.removeEventListener('resize',resize)
      window.visualViewport?.removeEventListener('scroll',resize)
    }
  },[])
  useEffect(()=>{
    if(!connected) return
    let live=true
    const before=Date.now()
    socket.timeout(4000).emitWithAck('alphabet:time').then(server=>{
      if(live) setDelta(server-(Date.now()+before)/2)
    }).catch(()=>{})
    return ()=>{live=false}
  },[socket,connected])
  const now=clock+delta
  const countdown=Math.ceil((r.starts-now)/1000)
  const seconds=Math.max(0,Math.ceil((r.ends-now)/1000))
  const step=seconds===0?reviewAt(r,now):undefined
  const author=step && r.players.find(p=>p.id===step.entry.player)
  const finished=seconds===0 && !step
  const beat=Math.max(0,countdown)
  const priorBeat=useRef(beat)
  useEffect(()=>{
    if(beat) sound('tick')
    else if(priorBeat.current) feedback('go')
    priorBeat.current=beat
  },[beat])
  useEffect(()=>{
    if(finished) scoreFeedback(ranking.map(p=>p.points),ranking.findIndex(p=>p.id===me))
    else if(step) sound(step.index===0?'stop':'flip')
  },[finished,step?.index])
  const verdict=step?.result ? (approved(r,step.entry)?'accepted':'rejected') : undefined
  const accepted=verdict==='accepted'
  useEffect(()=>{if(seconds===0) menu.current?.close()},[seconds===0])
  const queue=(r.challenges??[]).map(k=>r.entries[k]).filter(e=>e && e.player!==me && !r.reviews?.[e.id].voters.includes(me))
  const poll=queue[0]
  const ranking=standings(r,finished)
  const winners=ranking.filter(p=>p.points===ranking[0].points)
  const mine=ranking.find(p=>p.id===me)
  const [onlyFree,setOnlyFree]=useState(false)
  const message=(text:string)=>warn({text,until:Date.now()+2000})
  const visibleLetters=onlyFree && !finished?letters.filter(l=>!r.entries[l]):letters

  async function send(action:AlphabetAction['action'],data:Partial<AlphabetAction>) {
    if (!socket.connected) return message('Reconectando…')
    if(action!=='word') setPending(true)
    try {
      const result=await socket.timeout(5000).emitWithAck('alphabet:action',{id:r.id,action,...data})
      if(result.error) message(result.error)
    } catch { message('Sem resposta. Confira o quadro.') }
    finally { if(action!=='word') setPending(false) }
  }
  const keep=(e:React.PointerEvent)=>{if(document.activeElement===field.current)e.preventDefault()}
  const submit=(e:React.FormEvent)=>{
    e.preventDefault()
    field.current?.focus({preventScroll:true})
    const text=word.trim()
    if(!text || !seconds || countdown>0) return
    if (r.letter && initial(text)!==r.letter) return message('Comece com '+r.letter+'.')
    if(r.banned?.includes(normalize(text))) {
      field.current?.select()
      return message('Palavra removida nesta rodada.')
    }
    if(r.entries[r.letter?normalize(text):initial(text)]) {
      field.current?.select()
      return message(r.letter?'Essa palavra já foi enviada.':initial(text)+' já foi preenchida.')
    }
    setWord('')
    warn({text:'',until:0})
    void send('word',{word:text})
  }
  const scores=<div className="rank">
    {ranking.map(p=><div className="person" key={p.id}>
      <Avatar color={p.color}/><strong>{p.name}{p.id===me?' (você)':''}</strong>
      <small>{p.points} pt{p.points===1?'':'s'}</small>
    </div>)}
  </div>

  return <div className="alphabet" ref={shell}>
    <div className="arena" data-verdict={verdict}>
      <div className="abar">
        <button onClick={()=>menu.current?.showModal()} aria-label="Ver placar e opções">☰</button>
        <div><small>ALFABETO</small><h2>{r.theme}</h2></div>
        <strong className={seconds<=10?'urgent':''}>{step?(step.result?(accepted?'✓':'✕'):Math.ceil((step.deadline-now)/1000)+'s'):finished?'Fim':seconds>=60?'1:00':'0:'+String(seconds%60).padStart(2,'0')}</strong>
      </div>
      {!connected && <p role="status">Reconectando…</p>}
      {error && <p role="alert">{error}</p>}
      {countdown>0 ? <div className="ready">
        <h2>Prepare-se!</h2>
        <b key={countdown}>{Math.min(3,countdown)}</b>
        {r.letter && <strong>Letra {r.letter}</strong>}
        <p>{r.letter?'Escreva palavras do tema que comecem com '+r.letter+'.':'Envie uma palavra do tema para cada letra livre.'}</p>
      </div> : step ? <div className="finalBoard" key={step.entry.id}>
        <div className="panel wordVote" aria-live="polite">
          <strong>Palavra {step.index+1} de {step.total}{r.letter?' · Letra '+r.letter:''}</strong>
          <h2>{step.entry.word}</h2>
          {author && <div className="person"><Avatar color={author.color}/><strong>{author.name}{author.id===me?' (você)':''}</strong></div>}
          {step.result ? <>
            <div className="voteStamp">
              <svg aria-hidden="true" viewBox="0 0 40 40">
                <path d={accepted?'M6 21l10 10L34 9':'M9 9l22 22M31 9L9 31'}/>
              </svg>
              <div><h3>{accepted?'Valeu!':'Não valeu!'}</h3>
                <strong>{accepted?'+1 ponto':'0 pontos'}</strong>
              </div>
            </div>
            <p>{step.vote?.yes??0} a favor · {(step.vote?.voters.length??0)-(step.vote?.yes??0)} contra</p>
          </> : <>
            {step.entry.player===me?<p>Sua palavra! A turma está votando.</p>:step.vote?.voters.includes(me)?<p>Voto confirmado!</p>:
              [true,false].map(valid=><button key={String(valid)} className={'choice '+(valid?'mint':'pink')} disabled={!connected || pending}
                onClick={()=>send('review',{entry:step.entry.id,valid})}>{valid?'Vale':'Não vale'}</button>)}
            <small>{step.vote?.voters.length??0}/{r.players.length-1} votos</small>
            {warning.until>clock && <p role="alert">{warning.text}</p>}
          </>}
        </div>
      </div> : finished && !review ? <div className="finalBoard">
        <div className="panel">
          <h2>{!ranking[0].points?'Ninguém pontuou!':winners.length>1?'Empate!':winners[0].name+' venceu!'}</h2>
          {scores}
          <button className="copy" onClick={()=>showReview(true)}>Ver palavras</button>
          {leader ? <>
            <button className="choice mint" disabled={busy || !connected} onClick={()=>command('again')}>Jogar de novo</button>
            <button className="back" disabled={busy || !connected} onClick={()=>command('finish')}>Voltar ao lobby</button>
          </> : <p>Aguardando o líder da sala.</p>}
        </div>
      </div> : <>
        <div className="asummary">
          <span>{mine?.points??0} pts</span><b>{r.letter?'Letra '+r.letter:'Só tema'}</b>
          <span>{Object.keys(r.entries).length}{r.letter?' palavras':'/26'}</span>
        </div>
        {!finished && <div className="alerts">
          <div>{!r.letter && <button className="freeFilter" aria-pressed={onlyFree} onPointerDown={keep}
            onClick={()=>setOnlyFree(v=>!v)}>Só letras livres {onlyFree?'✓':'○'}</button>}</div>
          {poll && <div className="ballot">
            <strong title={poll.word}>{poll.word}?</strong>
            <small>{queue.length} pend.</small>
            <div>{[true,false].map(valid=><button disabled={pending} key={String(valid)} onPointerDown={keep}
              onClick={()=>send('vote',{entry:poll.id,valid})}>{valid?'Vale':'Não vale'}</button>)}</div>
          </div>}
        </div>}
        {!finished && warning.until>clock && <small role="alert">{warning.text}</small>}
        <div className={'letters'+(r.letter?' stream':'')}>
          {r.letter && !Object.keys(r.entries).length && <p>Quem vai mandar a primeira palavra com {r.letter}?</p>}
          {!r.letter && !visibleLetters.length && <p>Todas as letras foram preenchidas!</p>}
          {(r.letter?Object.keys(r.entries).sort((a,b)=>r.entries[b].seq-r.entries[a].seq):visibleLetters).map(l=>{
            const e=r.entries[l]
            const player=e && r.players.find(p=>p.id===e.player)
            return <div key={l} className={'letter'+(e?' filled':'')+(finished && e && !approved(r,e)?' rejected':'')}>
              <b>{r.letter||l}</b>
              {e && <>
                <div><strong>{e.word}</strong><small>{player?.name}</small></div>
                {finished && <strong>{approved(r,e)?'+1':'0'}</strong>}
                {!finished && !e.reviewed && me!==e.player && <button title="Questionar a palavra" onPointerDown={keep}
                  aria-label={'Vale '+e.word+'?'} disabled={pending} onClick={()=>send('challenge',{entry:e.id})}>Vale?</button>}
              </>}
            </div>
          })}
        </div>
        {finished?<button className="choice" onClick={()=>showReview(false)}>Voltar ao placar</button>:
        <form className="answerBar" onSubmit={submit}>
          <input ref={field} aria-label="Sua palavra" placeholder="Digite uma palavra…" autoComplete="off"
            autoCorrect="off" spellCheck={false} enterKeyHint="send" maxLength={40} value={word} onChange={e=>setWord(e.target.value)}/>
          <button type="submit" disabled={!connected} onPointerDown={keep}>Enviar ↑</button>
        </form>}
      </>}
      <dialog ref={menu} className="scoreMenu">
        <h2>Placar</h2>{scores}
        <p>Use “Vale?” para votar contra. Durante a rodada, a palavra só sai se todos os outros votarem contra. Na revisão final, os votos anteriores contam. Só a maioria contra tira o ponto. Quem escreveu não vota.</p>
        <button className="choice mint" onClick={()=>menu.current?.close()}>Fechar</button>
      </dialog>
    </div>
  </div>
}
