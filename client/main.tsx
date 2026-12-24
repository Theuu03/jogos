import { Art } from './Art.js'
import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { io } from 'socket.io-client'
import './style.css'

const socket = io({ autoConnect: false, path: '/api/socket-io', addTrailingSlash: false, transports: ['websocket'] })
function Lobby() {
  const [online, presence] = useState(0)
  const [api, setApi] = useState<boolean>()
  const [db, setDb] = useState<boolean>()
  const [ping, setPing] = useState<number>()
  async function check() {
    try {
      const res = await fetch('/api/status', { signal: AbortSignal.timeout(6000) })
      const data = await res.json()
      setApi(true)
      setDb(data.database)
    } catch { setApi(false); setDb(undefined) }
    if (socket.connected) {
      const start = performance.now()
      try {
        await socket.timeout(4000).emitWithAck('ping:lobby')
        setPing(Math.round(performance.now() - start))
      } catch { setPing(undefined) }
    }
  }
  useEffect(() => {
    socket.on('presence', presence).on('connect', check)
      .on('disconnect', () => { presence(0); setPing(undefined) }).connect()
    check()
    const timer = setInterval(check, 15000)
    return () => { clearInterval(timer); socket.off().disconnect() }
  }, [])
  const dialog = React.useRef<HTMLDialogElement>(null)
  const [copied,setCopied] = useState(false)
  const [manual,setManual] = useState(false)
  const [connected,setConnected] = useState(false)
  useEffect(() => {
    const update = () => setConnected(socket.connected)
    update()
    socket.on('connect',update).on('disconnect',update)
    return () => { socket.off('connect',update).off('disconnect',update) }
  }, [])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(()=>setCopied(false),2500)
    return () => clearTimeout(timer)
  }, [copied])
  const link = location.origin
  async function invite() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch { setManual(true) }
  }
  return <>
    <header>
      <div className="brand"><img width="46" height="46" src="/dado.svg" alt=""/>Algum Jogo</div>
      <button className="status" title="Ver conexões" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
        <i className={online && db ? 'ok' : ''}/>
        {online && db ? online+' online' : !connected || db === false ? 'Offline' : 'Conectando…'}
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5"/></svg>
      </button>
    </header>
    <main>
      <h1><span>Algum Jogo</span><Art/></h1>
      <p>O primeiro jogo vem aí!</p>
      <button className="invite" onClick={invite} aria-live="polite">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path d={copied?'M4 12l6 6L21 6':'M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2'}/>
        </svg>
        {copied?'Link copiado!':'Copiar link do lobby'}
      </button>
      {manual && <input aria-label="Link do lobby" readOnly value={link} onFocus={e=>e.target.select()} autoFocus/>}
    </main>
    <dialog ref={dialog} aria-labelledby="title">
      <form method="dialog"><h2 id="title">Conexões</h2><button aria-label="Fechar">×</button></form>
      <p>O contador inclui cada aba aberta no lobby.</p>
      {['API Express','PostgreSQL','Socket.IO'].map((name,i)=>{
        const ok = [api,db,connected][i]
        return <div className="row" key={name}>{name}<strong>
          {ok === undefined ? 'Aguardando' : ok ? i === 2 && ping !== undefined ? ping + ' ms' : 'Online' : 'Offline'}
        </strong></div>
      })}
    </dialog>
  </>
}
createRoot(document.getElementById('root')!).render(<Lobby />)
