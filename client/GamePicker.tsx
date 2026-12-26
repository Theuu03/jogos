import {Restore} from './Restore.js'
import React, { useState } from 'react'
import { games, type Command, type Match } from '../games.js'
import {StopOptions} from './StopSettings.js'
import {defaults,maxHand,maxTotal,specialCount,type DealSettings} from '../ultima-model.js'
import {defaultStop,type StopSettings} from '../stop-model.js'

type Props = {
  match: Match
  count: number
  leader?: string
  busy?: boolean
  local?: boolean
  configure?:(s:StopSettings|DealSettings|{lives:number})=>void
  send: (command: Command, id?: string,variant?:string) => void
}

export function GamePicker({match,count,leader,busy,send,local,configure}:Props) {
  const [open,setOpen] = useState(false)
  const selected = games.find(g=>g.id===match.game)
  const current = selected?.variants?.find(v=>v.id===match.variant) ?? selected?.variants?.[0]
  const evenPairs=current?.id==='pairs' && count%2===0
  const waiting = leader !== undefined
  const missing = selected ? selected.minPlayers-count : 0
  const deal=match.deal??defaults
  const lives=match.lives??1
  const options=selected?.id==='corrente'?<div className="dealOptions">
    <p>Digite uma palavra em português com pelo menos duas letras, sem repetir. Comece com a última letra da palavra anterior. Passe a bomba em 10 segundos ou perca uma vida.</p>
    <div><span>Vidas por pessoa</span>
      {!waiting && <button aria-label="Diminuir vidas" disabled={busy||lives<=1} onClick={()=>configure?.({lives:lives-1})}>−</button>}
      <b>{lives}</b>
      {!waiting && <button aria-label="Aumentar vidas" disabled={busy||lives>=9} onClick={()=>configure?.({lives:lives+1})}>+</button>}
      {!waiting && <Restore message="Cada pessoa começará com 1 vida." disabled={busy||lives===1} onRestore={()=>configure?.({lives:1})}>Padrão · 1</Restore>}
    </div>
  </div>:selected?.id==='ultima'?<div className="dealOptions">
    <strong>Cartas por pessoa</strong>
    {(['regular','special'] as const).map(key=>{
      const min=key==='regular'?1:0
      const max=key==='regular'?Math.min(maxHand(count),maxTotal(count)-deal.special):maxTotal(count)-deal.regular
      const label=key==='regular'?'Comuns':'Cartas pretas'
      return <div key={key}><span>{label}</span>
        {!waiting && <button aria-label={'Diminuir '+label} disabled={busy||deal[key]<=min}
          onClick={()=>configure?.({...deal,[key]:Math.min(max,deal[key]-1)})}>−</button>}
        <b>{deal[key]}</b>
        {!waiting && <button aria-label={'Aumentar '+label} disabled={busy||deal[key]>=max}
          onClick={()=>configure?.({...deal,[key]:deal[key]+1})}>+</button>}
        {!waiting && <Restore message={key==='regular'?'Cada pessoa receberá '+defaults.regular+' cartas comuns.':'Cada pessoa receberá '+defaults.special+' carta preta.'} disabled={busy||deal[key]===defaults[key]||defaults[key]>max}
          onRestore={()=>configure?.({...deal,[key]:defaults[key]})}>Padrão · {defaults[key]}</Restore>}
      </div>
    })}
    <small>80 comuns e {specialCount} pretas aleatórias</small>
    <label className="cutOption"><input type="checkbox" checked={!!deal.cut} disabled={waiting||busy}
      onChange={e=>configure?.({...deal,cut:e.target.checked})}/> Corte</label>
    {!waiting && <Restore message="O corte será desativado." disabled={busy||!deal.cut} onRestore={()=>configure?.({...deal,cut:false})}>Corte padrão · desligado</Restore>}
    <small>Fora da sua vez, jogue uma carta comum da mesma cor e número da última jogada. A partida segue a partir de você. Cartas pretas não valem.</small>
    {deal.special*count>specialCount && <small>Depois de distribuir todas as pretas, as vagas restantes recebem comuns.</small>}
    {!waiting && <Restore message={'Cada pessoa receberá '+defaults.regular+' cartas comuns e '+defaults.special+' carta preta. O corte será desativado.'} disabled={busy} onRestore={()=>configure?.(defaults)}>Restaurar tudo</Restore>}
  </div>:selected?.id==='stop' && <StopOptions value={match.settings??defaultStop} busy={busy} save={waiting?undefined:configure}/>

  if (match.started) return <section className="picker" aria-live="polite">
    <h2>{selected?.name ?? 'Partida em andamento'}</h2>
    <p>Partida iniciada!</p>
    {!waiting && <button className="choice" disabled={busy} onClick={()=>send('finish')}>Encerrar partida</button>}
  </section>

  if (waiting) return <section className="picker waiting" aria-live="polite">
    <strong>{selected?.name ?? 'Aguardando escolha do jogo'}{current && ' · '+current.name}</strong>
    {current?.description && <p>{current.description}</p>}
    {options}
    <p>{leader} vai {selected?'iniciar a partida':'escolher o jogo'}.</p>
  </section>

  return <section className="picker" aria-label="Partida">
    <button className="chooseGame" disabled={busy} aria-expanded={open} onClick={()=>setOpen(!open)}>
      <svg width="30" height="26" viewBox="0 0 36 26" aria-hidden="true">
        <path fill="var(--paper)" d="M10 3h16q5 0 6 7l2 10q-1 7-7 2l-5-5h-8l-5 5q-6 5-7-2l2-10q1-7 6-7Z"/>
        <path d="M8 11h6m-3-3v6m12-2h.5m3-3h.5"/>
      </svg>
      {selected?.name ?? 'Escolher jogo'}
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d={open?'M3 12l6-6 6 6':'M3 6l6 6 6-6'}/></svg>
    </button>
    {open && <div className="catalog">
      {games.length===0 && <p>Os primeiros jogos chegam em breve!</p>}
      {games.filter(g=>!local || !g.onlineOnly).map(g=><button key={g.id} disabled={busy} aria-pressed={selected===g}
        onClick={()=>{setOpen(false);send('select',g.id)}}>
        {g.name}<small>{g.minPlayers}+ jogadores</small>
      </button>)}
    </div>}
    {selected && current && !open && <div className="variants">
      <strong>Versão</strong>
      <div>{selected.variants?.map(v=><button key={v.id} disabled={busy || selected.variants?.length===1}
        aria-pressed={current===v} onClick={()=>send('select',selected.id,v.id)}>{v.name}</button>)}</div>
      {selected.variants && selected.variants.length>1 && !waiting && <Restore message={'A versão de '+selected.name+' mudará para '+selected.variants[0].name+'.'} disabled={busy||selected.variants[0]===current}
        onRestore={()=>send('select',selected.id,selected.variants![0].id)}>Padrão · {selected.variants[0].name}</Restore>}
      {current.description && <p>{current.description}</p>}
    </div>}
    {!open && options}
    {missing>0 && <p>{missing===1?'Falta 1 jogador':'Faltam '+missing+' jogadores'}.</p>}
    {evenPairs && <p>Duplas precisa de um número ímpar de jogadores.</p>}
    <button className="choice mint" disabled={evenPairs || !selected || missing>0 || busy}
      onClick={()=>send('start',selected?.id)}>Iniciar partida ▶</button>
  </section>
}
