import React, {useState} from 'react'
import {letters} from '../alphabet-model.js'
import {categoryLabel,defaultStop,equivalent,type StopSettings} from '../stop-model.js'
import './stop.css'

export function StopOptions({value,save,busy}:{value:StopSettings;save?:(v:StopSettings)=>void;busy?:boolean}) {
  const [name,setName]=useState('')
  const [error,setError]=useState('')
  const {categories,enabled}=value
  function toggle(key:'enabled'|'letters',item:string) {
    const list=value[key]
    if (list.length===1 && list.includes(item)) return setError(key==='letters'?'Mantenha uma letra ativa.':'Mantenha uma categoria ativa.')
    setError('')
    save?.({...value,[key]:list.includes(item)?list.filter(x=>x!==item):[...list,item]})
  }
  const option=(key:'enabled'|'letters',item:string)=><button type="button" key={item} disabled={!save || busy}
    aria-pressed={value[key].includes(item)} onClick={()=>toggle(key,item)}>{categoryLabel(item)}</button>
  return <details className="options">
    <summary>Configurações · {enabled.length} categorias · {value.letters.length} letras</summary>
    {!save && <p>Só o líder pode editar.</p>}
    <StopTimers key={value.duration+'-'+value.minimum} value={value} save={save} busy={busy}/>
    <h3>Categorias {save && <button className="restore" disabled={busy} onClick={()=>{setError('');save({...value,enabled:defaultStop.enabled})}}>Restaurar seleção padrão</button>}</h3>
    <div className="tags">{categories.map(c=>option('enabled',c))}</div>
    {save && <form onSubmit={e=>{
      e.preventDefault()
      const text=name.trim()
      if(!text || categories.some(c=>equivalent(c)===equivalent(text))) return setError('Escreva uma nova categoria.')
      setError('')
      save({...value,categories:[...categories,text],enabled:[...enabled,text]})
      setName('')
    }}>
      <input type="text" maxLength={40} placeholder="Nova categoria" value={name} aria-label="Nova categoria" onChange={e=>setName(e.target.value)}/>
      <button aria-label="Adicionar categoria" disabled={busy || !name.trim()}>+</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    <h3>Letras {save && <button className="restore" disabled={busy} onClick={()=>{setError('');save({...value,letters:defaultStop.letters})}}>Restaurar padrão</button>}</h3>
    <div className="tags initials">{letters.map(l=>option('letters',l))}</div>
    <p>Em verde, as opções ativas.</p>
  </details>
}

function StopTimers({value,save,busy}:React.ComponentProps<typeof StopOptions>){
  const {duration=defaultStop.duration,minimum=defaultStop.minimum}=value
  const [times,setTimes]=useState({duration:String(duration),minimum:String(minimum)})
  const changed=+times.duration!==duration||+times.minimum!==minimum
  const invalid=+times.minimum>=+times.duration
  return <form className="stopTimers" onSubmit={e=>{
    e.preventDefault()
    if(!invalid && changed) save?.({...value,duration:+times.duration,minimum:+times.minimum})
  }}>
    {(['duration','minimum'] as const).map(key=><div key={key}>
      <label htmlFor={key}>{key==='duration'?'Tempo da rodada':'Tempo mínimo para pedir Stop'} (s)</label>
      <input id={key} type="number" inputMode="numeric" required min={key==='duration'?1:0} max={3600}
        disabled={!save||busy} value={times[key]} onChange={e=>setTimes({...times,[key]:e.target.value})}/>
      {save && <button type="button" disabled={busy||times[key]===String(defaultStop[key])}
        onClick={()=>setTimes({...times,[key]:String(defaultStop[key])})}>Padrão · {defaultStop[key]} s</button>}
    </div>)}
    {invalid && <p role="alert">O tempo mínimo deve ser menor que o tempo da rodada.</p>}
    {save && changed && <button disabled={busy||invalid}>Salvar tempos</button>}
  </form>
}
