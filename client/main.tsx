import { Play } from './Play.js'
import {useInteractionSounds} from './Sound.js'
import { Art } from './Art.js'
import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { io } from 'socket.io-client'
import './style.css'

// Retire the old offline copy when a returning player visits the lobby.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistration('/confeitaria/').then(registration=>{
    if(registration?.scope===location.origin+'/confeitaria/')return registration.update()
  }).catch(()=>{})
}

const socket = io({ autoConnect: false, path: '/api/socket-io', addTrailingSlash: false, transports: ['websocket'] })
function Lobby() {
  useInteractionSounds()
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
  const [connected,setConnected] = useState<boolean>()
  useEffect(() => {
    const update = () => setConnected(socket.connected)
    if (socket.connected) update()
    socket.on('connect_error',update)
    socket.on('connect',update).on('disconnect',update)
    return () => { socket.off('connect',update).off('disconnect',update).off('connect_error',update) }
  }, [])
  return <>
    <header>
      <div className="brand"><img width="46" height="46" src="/dado.svg" alt=""/>Algum Jogo</div>
      <button className="status" title="Ver conexões" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
        <i className={online && db ? 'ok' : ''}/>
        {online && db ? online+' online' : connected === false || db === false ? 'Offline' : 'Conectando…'}
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5"/></svg>
      </button>
    </header>
    <main>
      <h1><span>Algum Jogo</span><Art/></h1>
      <Play socket={socket}/>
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
