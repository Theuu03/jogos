import React,{useRef,useState} from 'react'
import {Performance,type useQuality} from './Performance.js'
import {SoundToggle,VibrationToggle} from './Sound.js'

type Props={
  graphics?:ReturnType<typeof useQuality>
  code?:string; lobby?:boolean; busy:boolean
  leave?:()=>void; finish?:()=>void
}
export function MatchControls({graphics,code,lobby,busy,leave,finish}:Props){
  const panel=useRef<HTMLDialogElement>(null)
  const [mode,setMode]=useState<'settings'|'leave'|'finish'>('settings')
  function show(next:typeof mode){
    setMode(next)
    panel.current?.showModal()
  }
  const exit=leave?'Sair da sala':'Encerrar partida'
  return <>
    <div className={lobby?'lobbyTools':'matchTools'}>
      {!lobby && <>
        <strong>{code?'Sala '+code:'Algum Jogo'}</strong>
        <button title="Configurações" aria-label="Configurações" onClick={()=>show('settings')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/>
            <path d="M10 2h4l.6 2.6 2 .9 2.3-1.2 2.8 3-1.5 2.2.5 2 2.3 1v3l-2.8.6-1.1 1.7.6 2.2-3.5 2-2-1.9H10L8 22l-3.5-2 .6-2.2L4 16.1 1 15.5v-3l2.3-1 .5-2-1.5-2.2 2.8-3 2.3 1.2 2-.9Z"/>
          </svg>
        </button>
      </>}
      <button className="exitRoom" disabled={busy} title={exit} aria-label={exit} onClick={()=>show(leave?'leave':'finish')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/></svg>
      </button>
    </div>
    <dialog ref={panel} className="matchDialog" aria-label={mode==='settings'?'Configurações':exit}>
      <button className="back" onClick={()=>panel.current?.close()}>{mode==='settings'?'Fechar':'Cancelar'}</button>
      {mode==='settings'?<>
        <h2>Configurações</h2>
        <SoundToggle/>
        <VibrationToggle/>
        {graphics && <Performance {...graphics}/>}
        {finish && leave && <button className="back" onClick={()=>setMode('finish')}>Encerrar para todos</button>}
      </>:<>
        <h2>{mode==='leave'?'Sair da sala?':leave?'Encerrar para todos?':'Encerrar a partida?'}</h2>
        <p>{mode==='leave'?
          (lobby?'Você precisará entrar de novo para jogar.':'Você não poderá voltar enquanto a partida estiver em andamento.'):
          'A partida será encerrada e todos voltarão ao lobby.'}</p>
        <button className="confirmExit" disabled={busy} onClick={()=>{
          panel.current?.close()
          if(mode==='leave') leave?.()
          else finish?.()
        }}>{mode==='leave'?'Sim, sair da sala':'Sim, encerrar partida'}</button>
      </>}
    </dialog>
  </>
}
