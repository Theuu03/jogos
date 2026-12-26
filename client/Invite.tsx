import React,{useState} from 'react'
import type {Socket} from 'socket.io-client'
import {QRCodeSVG} from 'qrcode.react'

export function inviteCode(){
  const value=new URL(location.href).searchParams.get('sala')
  return value && /^\d{6}$/.test(value)?value:''
}

export function clearInvite(){
  const url=new URL(location.href)
  if(!url.searchParams.has('sala')) return
  url.searchParams.delete('sala')
  history.replaceState(history.state,'',url)
}

export function Invite({code,socket}:{code:string;socket:Socket}){
  const [qr,showQr]=useState(false)
  const [status,setStatus]=useState('')
  const [hold,setHold]=useState('')
  const [manual,setManual]=useState('')
  const link=new URL('/?sala='+code,location.origin).href
  const text='Vem jogar comigo no Algum Jogo! Sala '+code
  async function reserve(){
    try{
      if(socket.connected && await socket.timeout(5000).emitWithAck('room:invite')){
        setHold('Vaga reservada por 5 minutos. Volte a esta aba depois de compartilhar.')
        return
      }
    }catch{}
    setHold('Não foi possível reservar sua vaga. Confira a conexão.')
  }
  async function copy(value:string){
    void reserve()
    setManual('')
    try{
      await navigator.clipboard.writeText(value)
      setStatus(value===code?'Código copiado!':'Link copiado!')
    }catch{
      setStatus('Selecione e copie o convite abaixo.')
      setManual(value)
    }
  }
  async function share(){
    void reserve()
    try{await navigator.share({title:'Algum Jogo',text,url:link})}
    catch(e){if(!(e instanceof Error && e.name==='AbortError')) setStatus('Use Copiar link para compartilhar.')}
  }
  return <div className="invite">
    <button className="copy" onClick={()=>copy(code)}>Copiar código</button>
    <div className="inviteActions">
      <button onClick={()=>copy(link)}>Copiar link</button>
      <a href={'https://wa.me/?text='+encodeURIComponent(text+'\n'+link)} target="_blank" rel="noopener noreferrer"
        onClick={()=>void reserve()}>WhatsApp ↗</a>
      {typeof navigator.share==='function' && <button onClick={share}>Compartilhar</button>}
      <button aria-expanded={qr} onClick={()=>showQr(!qr)}>{qr?'Ocultar':'Mostrar'} QR Code</button>
    </div>
    {qr && <div className="inviteQr">
      <QRCodeSVG value={link} level="M" marginSize={4} size={216} title={'Convite para a sala '+code}/>
      <span>Aponte a câmera do celular e abra o link para entrar.</span>
    </div>}
    {status && <strong role="status">{status}</strong>}
    {manual && <input aria-label="Convite para copiar" readOnly type="text" value={manual} onFocus={e=>e.target.select()}/>}
    {hold && <small>{hold}</small>}
  </div>
}
