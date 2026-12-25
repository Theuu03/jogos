import React, {useState} from 'react'
import {letters} from '../alphabet-model.js'
import {equivalent,type StopSettings} from '../stop-model.js'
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
    aria-pressed={value[key].includes(item)} onClick={()=>toggle(key,item)}>{item}</button>
  return <details className="options">
    <summary>Configurações · {enabled.length} categorias · {value.letters.length} letras</summary>
    {!save && <p>Só o líder pode editar.</p>}
    <h3>Categorias</h3>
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
    <h3>Letras</h3>
    <div className="tags initials">{letters.map(l=>option('letters',l))}</div>
    <p>Em verde, as opções ativas.</p>
  </details>
}
