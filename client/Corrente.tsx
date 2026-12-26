import React,{useEffect,useState} from 'react'
import type {Chain} from '../corrente.js'
import {Avatar} from './Avatar.js'
import {feedback,sound} from './Sound.js'
import './corrente.css'

type Props={r:Chain;me?:string;leader:boolean;busy:boolean;connected:boolean;offset:number;error:string;send:(action:string,value?:string)=>void}

function Bomb({letter}:{letter:string}){
  return <svg className="chainBomb" viewBox="0 0 200 190" aria-label={'Letra '+letter} role="img">
    <ellipse cx="96" cy="180" rx="66" ry="7" fill="#27142c33"/>
    <g stroke="#211936" strokeWidth="6" strokeLinejoin="round">
      <path d="M118 47Q126 10 145 26T172 20" fill="none" strokeWidth="10"/>
      <path d="M118 47Q126 10 145 26T172 20" fill="none" stroke="#ffbe57" strokeDasharray="5 3" strokeWidth="5"/>
      <rect x="98" y="36" width="41" height="28" rx="6" fill="#76618e" transform="rotate(19 119 50)"/>
      <circle cx="95" cy="111" r="65" fill="#393050"/>
      <path d="M42 145Q145 182 153 83A65 65 0 0 1 42 145" fill="#211936" stroke="none"/>
      <path d="M52 86Q60 68 81 62" stroke="#b8a6de" strokeLinecap="round" fill="none"/>
    </g>
    <path className="fuseSpark" d="M172 1l5 13 16-7-9 13 15 6-17 2 4 15-13-11-10 13 1-17-16-1 14-8-6-13 13 8Z" fill="#ffdc47" stroke="#ff552c" strokeWidth="3"/>
    <text x="95" y="136" textAnchor="middle" fontSize="74" fontWeight="900" fill="#ffdc47">{letter}</text>
  </svg>
}

export function Corrente({r,me,leader,busy,connected,offset,error,send}:Props){
  const [time,setTime]=useState(Date.now)
  const [word,setWord]=useState('')
  const now=time+offset
  const scene=now<r.starts
  const final=r.finished&&!scene
  const current=r.players[r.turn]
  const mine=!!current&&current.id===me&&!r.finished
  const active=mine&&!scene&&now<r.ends
  const left=Math.max(0,Math.min(10000,r.ends-now))
  const seconds=Math.ceil(left/1000)
  const last=r.words.at(-1)
  const prev=r.event&&r.players[r.event.player]
  const boom=scene&&r.event?.type==='boom'
  useEffect(()=>{
    if(final) return
    const id=setInterval(()=>setTime(Date.now()),70)
    return ()=>clearInterval(id)
  },[final])
  useEffect(()=>{
    if(r.event?.type!=='left'||!mine) setWord('')
    if(r.event?.type==='boom'){
      sound('impact')
      if(prev && prev.id===me && prev.lives===0 && !r.finished) feedback('loss')
    }
    if(r.event?.type==='pass') sound('slide')
  },[r.rev])
  useEffect(()=>{
    if(active) feedback('turn')
    if(final) feedback(!current?'draw':current.id===me?'win':'loss')
  },[active,final])
  useEffect(()=>{
    if(active && seconds<=5 && seconds>0) sound('tick')
  },[active,seconds])
  return <section className={'panel chainGame'+(active?' armed':'')+(seconds<=3?' dangerTime':'')}>
    <div className="chainHead"><strong>Corrente</strong><span>{r.words.length} {r.words.length===1?'palavra':'palavras'}</span></div>
    {final?<><h2>{current?current.name+' venceu!':'Partida encerrada'}</h2>
      {current && <div className="chainChampion"><Avatar color={current.color}/></div>}
      {leader?<><button className="choice mint" disabled={busy||!connected} onClick={()=>send('again')}>Jogar de novo</button>
        <button className="back" disabled={busy} onClick={()=>send('finish')}>Voltar ao lobby</button></>:<p>Aguardando o líder.</p>}
    </>:scene && prev && r.event?.type!=='pass'?<div key={r.rev} className="chainBlast" role="status">
      <strong>{boom?'BUM!':'Saiu'}</strong>
      <h2>{prev.name} {boom?'perdeu uma vida!':'saiu da partida.'}</h2>
      <b>{prev.lives?'♥ '+prev.lives+' '+(prev.lives===1?'vida restante':'vidas restantes'):'Fora da rodada!'}</b>
    </div>:<>
      <h2 key={r.rev} role="status">{scene&&r.event?.type==='pass'?prev?.name+' → '+current?.name:mine?'A bomba é sua!':'Vez de '+current?.name}</h2>
      {r.event?.type==='left' && !scene && <small>{prev?.name} saiu da partida.</small>}
      <div className="chainStage">
        <div key={r.starts} className="bombArrival"><Bomb letter={r.letter}/></div>
        <div className="chainClock"><strong>{seconds}s</strong><span>Comece com <b>{r.letter}</b></span>
          {last && <small>Anterior · {last.word.slice(0,-1)}<b>{last.word.slice(-1)}</b></small>}
        </div>
      </div>
      <div className="chainMeter"><div style={{width:left/100+'%'}}/></div>
      {mine?<form key={r.turn} onSubmit={e=>{
        e.preventDefault()
        if(active&&connected&&!busy&&word.trim()) send('word',word)
      }}>
        <input type="text" aria-label="Sua palavra" placeholder={r.letter+'…'} autoComplete="off" autoCapitalize="none" maxLength={64}
          autoFocus value={word} onChange={e=>setWord(e.target.value)} enterKeyHint="send"/>
        {connected && error && <p role="alert">{error}</p>}
        <button className="choice" disabled={!active||!connected||busy||!word.trim()}>Passar a bomba →</button>
      </form>:<p>{r.players.find(p=>p.id===me)?.lives===0?'Você está fora. Acompanhe a partida!':'Prepare sua palavra para a próxima letra.'}</p>}
    </>}
    {(!connected||(!mine&&error)) && <p role="alert">{connected?error:'Reconectando…'}</p>}
    <ol className="chainOrder" aria-label="Ordem da rodada">
      {r.players.map((p,i)=><li key={p.id} aria-current={i===r.turn&&!final} className={p.lives?'':'out'}>
        <span>{i+1}</span><Avatar color={p.color}/><strong>{p.name}{p.id===me?' (você)':''}</strong><b>{p.lives?'♥ '+p.lives:'Fora'}</b>
      </li>)}
    </ol>
    {!!last && <details className="chainHistory"><summary>Palavras usadas ({r.words.length})</summary>
      {r.words.slice().reverse().map((w,i)=><div key={w.word}><b>{w.word}</b><span>{r.players[w.player].name}</span></div>)}
    </details>}
  </section>
}
