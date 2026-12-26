import React,{useState} from 'react'

const modes={
  eco:['Econômico','Brilho fixo, compras sem virada e cenas simples.'],
  balanced:['Equilibrado','Brilho pulsante, virada de cartas e menos partículas.'],
  full:['Completo','Brilho em movimento, virada de cartas e todos os efeitos.']
}
export type Quality=keyof typeof modes
const key='algumjogo-ultima-desempenho'

export function useQuality(){
  const [quality,set]=useState<Quality>(()=>{
    try{
      const value=localStorage.getItem(key)
      if(value==='full'||value==='balanced') return value
    }catch{}
    return 'eco'
  })
  const [temporary,warn]=useState(false)
  function change(value:Quality){
    set(value)
    try{localStorage.setItem(key,value);warn(false)}
    catch{warn(true)}
  }
  return {quality,change,temporary}
}

export function Performance({quality,change,temporary}:ReturnType<typeof useQuality>){
  return <div className="utPerformance">
    <label htmlFor="utQuality">Desempenho · Última!</label>
    <select id="utQuality" value={quality} onChange={e=>change(e.target.value as Quality)}>
      {Object.entries(modes).map(([id,[name]])=><option key={id} value={id}>{name}</option>)}
    </select>
    <small>{modes[quality][1]}</small>
    {temporary && <small role="alert">Não foi possível salvar neste navegador. A escolha vale nesta sessão.</small>}
  </div>
}
