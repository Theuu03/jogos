import React,{useRef,useState} from 'react'
import {games,type Match,type Recommendation} from '../games.js'
import {Avatar} from './Avatar.js'
import './suggestions.css'

type Player={id?:string;name:string;color:string;me?:boolean;leader?:boolean;recommendation?:Recommendation}
type Props={
  players:Player[];match:Match;busy:boolean;error:string
  send:(action:'recommend'|'select',game?:string,variant?:string)=>Promise<void>
}

export function GameSuggestions({players,match,busy,error,send}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [results,setResults]=useState(false)
  const [choices,setChoices]=useState<Record<string,string>>({})
  const me=players.find(p=>p.me)
  const mine=me?.recommendation
  const groups=games.map(game=>({game,voters:players.filter(p=>p.recommendation?.game===game.id)}))
    .filter(g=>g.voters.length).sort((a,b)=>b.voters.length-a.voters.length)
  const total=players.filter(p=>p.recommendation).length
  function open(tab:boolean){
    setResults(tab)
    setChoices(mine?{[mine.game]:mine.variant??''}:{})
    dialog.current?.showModal()
  }
  return <>
    <div className="suggestButtons">
      <button onClick={()=>open(false)}>Ver todos os jogos</button>
      <button onClick={()=>open(true)}>Sugestões <b>{total}</b></button>
    </div>
    <dialog ref={dialog} className="suggestions" aria-label="Jogos da sala">
      <div className="suggestTitle"><h2>Jogos da sala</h2>
        <button aria-label="Fechar" onClick={()=>dialog.current?.close()}>×</button>
      </div>
      <div className="suggestButtons">
        <button aria-pressed={!results} onClick={()=>setResults(false)}>Catálogo</button>
        <button aria-pressed={results} onClick={()=>setResults(true)}>Sugestões <b>{total}</b></button>
      </div>
      {error && <small role="alert">{error}</small>}
      <div className="suggestList" key={String(results)}>
        {!results?<>
          <p>Escolha um jogo e uma versão. Cada pessoa pode trocar ou retirar sua sugestão.</p>
          {games.map(game=>{
            const variant=choices[game.id]??(mine?.game===game.id?mine.variant??'':'')
            const selected=mine?.game===game.id && variant===(mine.variant??'')
            return <section key={game.id}>
              <h3>{game.name}<small>{game.minPlayers}+ jogadores</small></h3>
              <p>{game.description}</p>
              {game.variants?.map(v=><p key={v.id}><strong>{v.name}</strong> · {v.description}</p>)}
              {game.variants?.length?<select aria-label={'Versão de '+game.name} value={variant}
                onChange={e=>setChoices({...choices,[game.id]:e.target.value})}>
                <option value="">Qualquer versão</option>
                {game.variants.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
              </select>:<small>Versão única</small>}
              <button disabled={busy} className={selected?'withdraw':'suggestAction'} onClick={async()=>{
                if(selected) await send('recommend')
                else {await send('recommend',game.id,variant||undefined);setResults(true)}
              }}>{selected?'Retirar sugestão':mine?.game===game.id?'Atualizar versão':'Quero esse jogo'}</button>
            </section>
          })}
        </>:<>
          <p aria-live="polite">{!total?'Ainda não há sugestões. Escolha um jogo no catálogo.':
            me?.leader?'Escolha a sugestão que vai para o lobby. A partida só começa quando você iniciar.':
            'O líder pode trocar o jogo da sala. As sugestões mais populares aparecem primeiro.'}</p>
          {groups.map(({game,voters})=><section key={game.id}>
            <h3>{game.name}<small>{voters.length} {voters.length===1?'pessoa':'pessoas'}</small></h3>
            {[{id:'',name:game.variants?.length?'Qualquer versão':'Versão única'},...(game.variants??[])].map(v=>{
              const people=voters.filter(p=>(p.recommendation?.variant??'')===v.id)
              if(!people.length) return null
              const current=match.game===game.id && (!v.id||match.variant===v.id)
              return <div className="suggestGroup" key={v.id}>
                <strong>{v.name} · {people.length}</strong>
                <div>{people.map(p=><span key={p.id}><Avatar color={p.color}/>{p.name}{p.me?' (você)':''}</span>)}</div>
                {current?<small>✓ Jogo atual</small>:me?.leader && <button className="suggestAction" disabled={busy}
                  onClick={()=>send('select',game.id,v.id||undefined)}>
                  Escolher {game.name}{v.id?' · '+v.name:''}
                </button>}
                {people.some(p=>p.me) && <button className="withdraw" disabled={busy} onClick={()=>send('recommend')}>Retirar sugestão</button>}
              </div>
            })}
          </section>)}
        </>}
      </div>
    </dialog>
  </>
}
