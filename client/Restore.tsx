import React,{useRef} from 'react'
import {createPortal} from 'react-dom'

type Props={
  message:string
  disabled?:boolean
  onRestore:()=>void
  children:React.ReactNode
  className?:string
}

export function Restore({message,disabled,onRestore,children,className='restore'}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  return <>
    <button type="button" className={className} disabled={disabled} aria-haspopup="dialog"
      onClick={()=>dialog.current?.showModal()}>{children}</button>
    {createPortal(<dialog ref={dialog} className="matchDialog" aria-label="Restaurar padrão">
      <button type="button" className="back" onClick={()=>dialog.current?.close()}>Cancelar</button>
      <h2>Restaurar o padrão?</h2>
      <p>{message}</p>
      <button type="button" className="confirmExit" disabled={disabled} onClick={()=>{
        dialog.current?.close()
        onRestore()
      }}>Sim, restaurar</button>
    </dialog>,document.body)}
  </>
}
