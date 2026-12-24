import React, { useEffect, useState } from 'react'
import type {Socket} from 'socket.io-client'

type Profile = { name:string; color:string; me?:boolean }
type Room = { token:string; code:string }
type Page = 'home'|'local'|'online'|'join'|'room'
const colors = ['#ff789d','#ffdc47','#56e3b2','#4e53db','#a178ff','#211936']
const names = ['Rosa','Amarelo','Menta','Azul','Lilás','Roxo escuro']

function contrast(color:string) {
  const [r,g,b] = color.slice(1).match(/../g)!.map(hex=>{
    const v = parseInt(hex,16)/255
    return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4
  })
  return r*.2126+g*.7152+b*.0722 > .179 ? '#000' : '#fff'
}

function Avatar({color}:{color:string}) {
  return <svg className="avatar" aria-hidden="true" viewBox="0 0 80 80"
    style={{background:color,fill:contrast(color)}}>
    <circle cx="40" cy="28" r="16"/>
    <path d="M8 80C8 35 72 35 72 80Z"/>
  </svg>
}

function Editor({value,change,extra=false}:{value:Profile;change:(p:Profile)=>void;extra?:boolean}) {
  const {color,name} = value
  return <div className="profile">
    <Avatar color={color}/>
    <div className="fields">
      <input type="text" maxLength={20} autoComplete="off" aria-label={extra?'Nome do jogador':'Seu nome'}
        placeholder={extra?'Nome do jogador':'Seu nome'} value={name}
        onChange={e=>change({color,name:e.target.value})}/>
      <div className="colors" role="group" aria-label="Cor do perfil">
        {colors.map((c,i)=><button type="button" key={c} title={names[i]} aria-label={names[i]}
          aria-pressed={color===c} style={{background:c,color:contrast(c)}} onClick={()=>change({name,color:c})}>
          {color===c?'✓':''}
        </button>)}
        <label title="Outra cor" className="custom" style={colors.includes(color)?{}:{background:color,color:contrast(color)}}>
          {colors.includes(color)?'+':'✓'}
          <input aria-label="Escolher outra cor" type="color" value={color} onChange={e=>change({name,color:e.target.value})}/>
        </label>
      </div>
    </div>
  </div>
}

function Players({players,remove}:{players:Profile[];remove?:(index:number)=>void}) {
  return <section className="players" aria-live="polite">
    <h3>Jogadores ({players.length})</h3>
    {players.map((p,i)=><div key={i} className="person">
      <Avatar color={p.color}/><strong>{p.name}</strong>{p.me && <small>Você</small>}
      {remove && i>0 && <button aria-label={'Remover '+p.name} onClick={()=>remove(i)}>×</button>}
    </div>)}
  </section>
}

function Phone({multiple=false}) {
  const phone = <g><rect x="10" y="3" width="19" height="32" rx="4" fill="var(--paper)"/>
    <path d="M17 30h5M17 7h5"/></g>
  return <svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
    {multiple && <g transform="translate(-6 0) rotate(-13 18 20)">{phone}</g>}
    <g transform={multiple?'translate(7 2) rotate(12 20 20)':'rotate(-9 20 20)'}>{phone}</g>
  </svg>
}

function read<T>(key:string, fallback:T):T {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') ?? fallback }
  catch { return fallback }
}
function save(key:string, value:unknown) {
  try { sessionStorage.setItem(key, JSON.stringify(value)) } catch { /* uso sem armazenamento */ }
}

export function Play({socket}:{socket:Socket}) {
  const [profile,edit] = useState<Profile>(()=>read('profile',{name:'',color:colors[0]}))
  const [room,setRoom] = useState<Room|null>(()=>read('room',null))
  const [page,setPage] = useState<Page>(room?'room':'home')
  const [code,setCode] = useState('')
  const [error,report] = useState('')
  const [players,setPlayers] = useState<Profile[]>([])
  const [local,setLocal] = useState<Profile[]>(()=>read('local',[]))
  const [extra,setExtra] = useState({name:'',color:colors[1]})
  const [busy,setBusy] = useState(false)
  const [copied,setCopied] = useState(false)
  const [connected,setConnected] = useState(socket.connected)
  const me = {...profile,name:profile.name.trim(),me:true}
  const go = (p:Page)=>{report('');setPage(p);setCopied(false)}
  function reset() {
    save('room',null)
    setRoom(null)
    setPlayers([])
    setCode('')
    go('online')
  }

  async function request(action:string) {
    if (!socket.connected) return report('Sem conexão. Tente novamente em instantes.')
    setBusy(true)
    report('')
    try {
      const data = action==='resume' ? room : {name:me.name,color:me.color,code}
      const result = await socket.timeout(10000).emitWithAck('room',action,data)
      if (result.error) {
        if (result.expired) reset()
        report(result.error)
      } else if (action==='leave') reset()
      else {
        save('room',result)
        setRoom(result)
        go('room')
      }
    } catch { report('A sala não respondeu. Tente de novo.') }
    finally { setBusy(false) }
  }

  useEffect(()=>{
    function online() {
      setConnected(true)
      if (room) void request('resume')
      else report('')
    }
    function offline() { setConnected(false) }
    function expired() { reset();report('Sua sessão expirou. Entre novamente.') }
    socket.on('connect',online).on('disconnect',offline).on('room:players',setPlayers).on('room:expired',expired)
    return ()=>{socket.off('connect',online).off('disconnect',offline).off('room:players',setPlayers).off('room:expired',expired)}
  },[room])
  useEffect(()=>{save('local',local)},[local])
  function choose(mode:Page) {
    if (!me.name) return report('Digite seu nome para jogar.')
    save('profile',me)
    go(mode)
  }
  const back = <button className="back" disabled={busy} onClick={()=>go(page==='join'?'online':'home')}>← Voltar</button>
  return <div className="panel">
    {page==='home' && <>
      <Editor value={profile} change={p=>{edit(p);report('')}}/>
      <h2>Como vocês vão jogar?</h2>
      <button className="choice" onClick={()=>choose('local')}><Phone/>Jogar em um único celular</button>
      <button className="choice mint" onClick={()=>choose('online')}><Phone multiple/>Cada um no seu celular</button>
    </>}
    {page==='local' && <>
      <h2>Um único celular</h2>
      <Players players={[me,...local]} remove={i=>setLocal(local.filter((_,j)=>j!==i-1))}/>
      <form onSubmit={e=>{
        e.preventDefault()
        if (!extra.name.trim()) return report('Digite o nome do jogador.')
        setLocal([...local,{...extra,name:extra.name.trim()}])
        setExtra({name:'',color:colors[(local.length+2)%colors.length]})
        report('')
      }}>
        <Editor extra value={extra} change={setExtra}/>
        <button className="choice">+ Adicionar jogador</button>
      </form>
      {back}
    </>}
    {page==='online' && <>
      <h2>Cada um no seu celular</h2>
      <button className="choice" disabled={busy} onClick={()=>request('create')}>+ Criar nova sala</button>
      <button className="choice mint" disabled={busy} onClick={()=>go('join')}>Entrar em uma sala →</button>
      {back}
    </>}
    {page==='join' && <>
      <h2>Entrar em uma sala</h2>
      <form onSubmit={e=>{e.preventDefault();void request('join')}}>
        <label htmlFor="code">Código de 6 dígitos</label>
        <input className="code" id="code" inputMode="numeric" autoComplete="one-time-code"
          value={code} placeholder="000000" autoFocus onChange={e=>{setCode(e.target.value.replace(/\D/g,'').slice(0,6));report('')}}/>
        <button disabled={busy || code.length!==6} className="choice mint">Entrar na sala →</button>
      </form>
      {back}
    </>}
    {page==='room' && room && <>
      <h2>Código da sala</h2>
      <div className="code">{room.code}</div>
      <button className="copy" onClick={async()=>{
        try { await navigator.clipboard.writeText(room.code);setCopied(true);setTimeout(()=>setCopied(false),2200) }
        catch { report('Selecione o código acima para copiar.') }
      }}>{copied?'Copiado!':'Copiar código'}</button>
      {!connected ? <p>Reconectando…</p> : !players.length ? <p>Carregando jogadores…</p> : <Players players={players}/>}
      {error && connected && <button className="choice" disabled={busy} onClick={()=>request('resume')}>Reconectar</button>}
      <button className="back" disabled={busy} onClick={()=>connected?request('leave'):reset()}>Sair da sala</button>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>
}
