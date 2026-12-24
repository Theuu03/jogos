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
  return <main>
    <header><b>⚄</b> AppJogos <small>LOBBY</small></header>
    <section>
      <small>● &nbsp; SESSÕES ONLINE</small>
      <h1>{String(online).padStart(2,'0')}</h1>
      <p>Abra o lobby em outro dispositivo para ver o contador mudar.</p>
      <svg viewBox="0 0 200 160" aria-hidden="true">
        <g transform="rotate(-14 100 80)">
          <path fill="#302366" d="M20 44H36V28H164V44H180V124H164V140H132V124H116V108H84V124H68V140H36V124H20Z"/>
          <path fill="#f4efff" d="M20 32H36V16H164V32H180V112H164V128H132V112H116V96H84V112H68V128H36V112H20Z"/>
          <path fill="#302366" d="M52 38H68V54H84V70H68V86H52V70H36V54H52Z"/>
          <path fill="#ff6088" d="M118 62h18v18h-18z"/>
          <path fill="#7954ef" d="M140 40h18v18h-18z"/>
        </g>
      </svg>
    </section>
    <article><h2>Conexões</h2>
      {(['API Express','PostgreSQL','Socket.IO']).map((name,i) => {
        const ok = [api,db,online > 0][i]
        return <div key={name}>{name}<span className={ok ? 'ok' : ''}>
          {ok === undefined ? 'Aguardando' : ok ? i === 2 && ping !== undefined ? ping + ' ms' : 'Online' : 'Offline'}
        </span></div>
      })}
    </article>
  </main>
}
createRoot(document.getElementById('root')!).render(<Lobby />)
