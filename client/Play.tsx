import React, { useEffect, useState } from 'react'
import type {Socket} from 'socket.io-client'
import {Corrente} from './Corrente.js'
import type {Chain} from '../corrente.js'
import { GamePicker } from './GamePicker.js'
import {GameSuggestions} from './GameSuggestions.js'
import type {Recommendation} from '../games.js'
import {RoomChat} from './RoomChat.js'
import {sound,feedback} from './Sound.js'
import {MatchControls} from './MatchControls.js'
import {Invite,inviteCode,clearInvite} from './Invite.js'
import type {ChatMessage} from '../chat.js'
import { changeMatch, emptyMatch } from '../games.js'
import { AlphabetGame } from './Alphabet.js'
import {StopGame} from './StopGame.js'
import {useQuality} from './Performance.js'
import {Ultima} from './Ultima.js'
import type {TableView} from '../ultima-model.js'
import type {StopView} from '../stop-model.js'
import type { Alphabet } from '../alphabet-model.js'
import { Avatar, contrast } from './Avatar.js'
import { Impostor } from './Impostor.js'
import type { RoundView } from '../impostor.js'

type Profile = { name:string; color:string; me?:boolean; leader?:boolean; id?:string; recommendation?:Recommendation }
type Management = 'kick'|'transfer'
type Manage = (action:Management,id:string)=>Promise<void>
type Room = { token:string; code:string }
type Page = 'home'|'local'|'join'|'room'
const colors = ['#ff789d','#ffdc47','#56e3b2','#4e53db','#a178ff','#211936']
const names = ['Rosa','Amarelo','Menta','Azul','Lilás','Roxo escuro']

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

const profileKey='algumjogo-perfil'
function savedProfile():Profile|undefined {
  try {
    const p=JSON.parse(localStorage.getItem(profileKey)??'null')
    if(typeof p?.name==='string' && p.name.trim() && p.name.length<=20 &&
      typeof p.color==='string' && /^#[a-f0-9]{6}$/i.test(p.color)) return {name:p.name,color:p.color}
  } catch { /* Armazenamento bloqueado ou dados inválidos. */ }
}

function MyProfile({value,change}:{value:Profile;change:(p:Profile)=>void}){
  const [saved,setSaved]=useState(savedProfile)
  const [notice,setNotice]=useState('')
  const name=value.name.trim()
  const same=saved?.name===name && saved.color===value.color
  function persist(remove:boolean){
    try {
      if(remove){
        localStorage.removeItem(profileKey)
        sessionStorage.removeItem('profile')
        setSaved(undefined)
        setNotice('Perfil removido deste navegador.')
      }else{
        const profile={name,color:value.color}
        localStorage.setItem(profileKey,JSON.stringify(profile))
        setSaved(profile)
        setNotice('')
      }
    }catch{setNotice('Não foi possível alterar os dados salvos. Confira as permissões do navegador.')}
  }
  return <div className="myProfile">
    <Editor value={value} change={p=>{setNotice('');change(p)}}/>
    <div className="profileActions">
      {same?<small role="status">✓ Perfil salvo neste navegador</small>:
        <button type="button" disabled={!name} onClick={()=>persist(false)}>{saved?'Atualizar perfil salvo':'Salvar perfil neste navegador'}</button>}
      {saved && <button type="button" className="forgetProfile" onClick={()=>persist(true)}>Remover</button>}
    </div>
    {notice && <small role="status">{notice}</small>}
  </div>
}

function PlayerMenu({player,manage,busy}:{player:Profile;manage:Manage;busy?:boolean}) {
  const modal = React.useRef<HTMLDialogElement>(null)
  const [action,choose] = useState<Management>()
  const kick = action==='kick'
  return <>
    <button className="more" aria-label={'Gerenciar '+player.name} aria-haspopup="dialog" disabled={busy}
      onClick={()=>{choose(undefined);modal.current?.showModal()}}>•••</button>
    <dialog ref={modal} className="manage" aria-label={'Gerenciar '+player.name}>
      <div>
        <Avatar color={player.color}/>
        <h2>{action ? kick?'Remover '+player.name+' da sala?':'Passar a liderança para '+player.name+'?' : player.name}</h2>
        {action ? <>
          <p>{kick?'Essa pessoa poderá entrar novamente com o código.':'Você continua na sala como participante e perde os controles de líder.'}</p>
          <button className={'choice '+(kick?'danger':'')} onClick={()=>{
            modal.current?.close()
            void manage(action,player.id!)
          }}>{kick?'Sim, remover':'Sim, transferir'}</button>
        </> : <>
          <button className="choice" onClick={()=>choose('transfer')}>♛ Tornar líder</button>
          <button className="choice danger" onClick={()=>choose('kick')}>Remover da sala</button>
        </>}
        <button className="back" onClick={()=>modal.current?.close()}>Cancelar</button>
      </div>
    </dialog>
  </>
}

function Players({players,remove,manage,busy}:{players:Profile[];remove?:(index:number)=>void;manage?:Manage;busy?:boolean}) {
  return <section className="players" aria-live="polite">
    <h3>Jogadores ({players.length})</h3>
    {players.map((p,i)=><div key={p.id??i} className="person">
      <Avatar color={p.color}/><strong>{p.name}</strong>
      {p.leader ? <small className="leader">♛ Líder{p.me?' · Você':''}</small> : p.me && <small>Você</small>}
      {remove && i>0 && <button aria-label={'Remover '+p.name} onClick={()=>remove(i)}>×</button>}
      {manage && !p.me && p.id && <PlayerMenu player={p} manage={manage} busy={busy}/>}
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

function useCountdown(until:number,offset:number){
  const [tick,refresh]=useState(0)
  const left=until-Date.now()-offset
  const count=Math.max(0,Math.ceil(left/1000))
  useEffect(()=>{
    if(!count) return
    const timer=setTimeout(()=>refresh(n=>n+1),until-offset-Date.now()-(count-1)*1000)
    return ()=>clearTimeout(timer)
  },[until,offset,count,tick])
  return count
}

export function Play({socket}:{socket:Socket}) {
  const [profile,edit] = useState<Profile>(()=>savedProfile()??read('profile',{name:'',color:colors[0]}))
  const [room,setRoom] = useState<Room|null>(()=>read('room',null))
  const [phone,setPhone] = useState<string|null>(()=>read('phone',null))
  const [page,setPage] = useState<Page>(()=>room?'room':phone?'local':inviteCode()?'join':'home')
  const [board,setBoard]=useState<Alphabet|null>(null)
  const [stop,setStop]=useState<StopView|null>(null)
  const [chain,setChain]=useState<Chain|null>(null)
  const graphics=useQuality()
  const [cards,setCards]=useState<TableView|null>(null)
  const [offset,setOffset]=useState(0)
  const [round,setRound] = useState<RoundView|null>(null)
  const [code,setCode] = useState(inviteCode)
  const [error,report] = useState('')
  const [players,setPlayers] = useState<Profile[]>([])
  const [chat,setChat]=useState<{code:string;messages:ChatMessage[]}>()
  useEffect(()=>{
    socket.on('room:chat',setChat)
    return ()=>{socket.off('room:chat',setChat)}
  },[socket])
  const [match,setMatch] = useState(emptyMatch)
  const [localMatch,setLocalMatch] = useState(emptyMatch)
  const leader = players.find(p=>p.leader)
  const [local,setLocal] = useState<Profile[]>(()=>read('local',[]))
  const [extra,setExtra] = useState({name:'',color:colors[1]})
  const [busy,setBusy] = useState(false)
  const [connected,setConnected] = useState(socket.connected)
  useEffect(()=>{
    if(!room) return
    function closing(e:PageTransitionEvent){
      if(!e.persisted) socket.disconnect()
    }
    window.addEventListener('pagehide',closing)
    return ()=>window.removeEventListener('pagehide',closing)
  },[room,socket])
  const me = {...profile,name:profile.name.trim(),me:true}
  const go = (p:Page)=>{report('');setPage(p)}
  function reset() {
    save('room',null)
    setRoom(null)
    setPlayers([])
    setChat(undefined)
    setBoard(null)
    setStop(null)
    setCards(null)
    setChain(null)
    setMatch(emptyMatch)
    setRound(null)
    setCode(inviteCode())
    go(inviteCode()?'join':'home')
  }

  function closePhone() {
    save('phone',null)
    setPhone(null)
    setRound(null)
    setLocalMatch({game:'impostor',started:false,variant:round?.pairs?'pairs':'default'})
    report('')
  }
  async function request(action:string, game?:string, move?:string,value?:unknown) {
    if (!socket.connected) return report('Sem conexão. Tente novamente em instantes.')
    setBusy(true)
    report('')
    try {
      const data = action==='resume' ? room : action==='phone' || action==='play'
        ? {action:move,value,key:phone,id:chain?.id ?? cards?.id ?? stop?.id ?? board?.id ?? round?.id,turn:round?.turn,poll:chain?.rev??cards?.rev??round?.poll,
           variant:action==='phone'?localMatch.variant:undefined,people:action==='phone' && move==='start'?[me,...local]:undefined}
        : action==='configure'?{settings:value}:action==='kick'||action==='transfer' ? {target:value} : {name:me.name,color:me.color,code,game,variant:move}
      const result = await socket.timeout(10000).emitWithAck('room',action,data)
      if (result.error) {
        if (result.expired) reset()
        report(result.error)
      } else if(action==='configure') setMatch(prev=>prev.game==='corrente'?{...prev,lives:result.settings.lives}:prev.game==='ultima'?{...prev,deal:result.settings}:{...prev,settings:result.settings})
      else if (action==='phone') {
        if (move==='finish') closePhone()
        else {
          save('phone',result.key)
          setPhone(result.key)
          if(result.serverTime) setOffset(result.serverTime-Date.now())
          setRound(result.round)
        }
      } else if (action==='leave') reset()
      else if (result.token) {
        if(result.code===inviteCode()) clearInvite()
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
      else if (phone) void request('phone',undefined,'resume')
      else report('')
    }
    function updateBoard(data:Alphabet|null,time:number){setBoard(data);setOffset(time-Date.now())}
    function updateRound(data:RoundView|null,time:number){setRound(data);if(data && time)setOffset(time-Date.now())}
    function updateStop(data:StopView|null,time:number){setStop(data);if(data)setOffset(time-Date.now())}
    socket.on('stop:view',updateStop)
    function updateChain(data:Chain|null,time:number){setChain(data);if(data){setOffset(time-Date.now());report('')}}
    socket.on('chain:view',updateChain)
    function updateCards(data:TableView|null,time:number){setCards(data);if(data){setOffset(time-Date.now());report('')}}
    socket.on('cards:view',updateCards)
    socket.on('alphabet:board',updateBoard)
    function offline() { setConnected(false) }
    function expired(reason:string) {
      reset()
      report(reason==='removed'?'O líder removeu você da sala.':'Sua sessão expirou. Entre novamente.')
    }
    socket.on('connect',online).on('disconnect',offline).on('room:players',setPlayers).on('room:expired',expired).on('room:match',setMatch).on('room:round',updateRound)
    return ()=>{socket.off('chain:view',updateChain).off('cards:view',updateCards).off('stop:view',updateStop).off('alphabet:board',updateBoard).off('connect',online).off('disconnect',offline).off('room:players',setPlayers).off('room:expired',expired).off('room:match',setMatch).off('room:round',updateRound)}
  },[room,phone])
  useEffect(()=>{save('local',local)},[local])
  function choose(mode:'local'|'create'|'join') {
    if (!me.name) return report('Digite seu nome para jogar.')
    save('profile',me)
    report('')
    if(mode==='create') void request('create')
    else go(mode)
  }
  const back = <button className="back" disabled={busy} onClick={()=>{
    if(page==='join' && inviteCode()){clearInvite();setCode('')}
    report('')
    go('home')
  }}>← Voltar</button>
  const starting=phone?round:page==='room'?(chain??cards??stop??round):null
  const count=useCountdown(starting?.countdownUntil??0,offset)
  const lastCount=React.useRef(0)
  useEffect(()=>{
    if(count>0) sound('tick')
    else if(lastCount.current && starting) feedback('go')
    lastCount.current=count
  },[count,starting?.id])
  const myId=players.find(p=>p.me)?.id
  const playing=!!phone || (page==='room' && !!room && (match.started || !!starting || !!board))
  const leave=()=>connected?void request('leave'):reset()
  return <>
    {content()}
    {playing && <MatchControls graphics={cards?graphics:undefined} code={room?.code} busy={busy} leave={phone?undefined:leave}
      finish={phone?()=>connected?void request('phone',undefined,'finish'):closePhone():
        leader?.me?()=>void request('finish'):undefined}/>}
    {page==='room' && room && chat?.code===room.code && myId &&
      <RoomChat key={myId} me={myId} messages={chat.messages} socket={socket} connected={connected}/>}
  </>

  function content(){
  if(count) return <div className="gameCountdown" role="status">
    <h2>Prepare-se!</h2><b key={count}>{count}</b>
  </div>
  if(page==='room' && chain && leader) return <Corrente key={chain.id} r={chain} me={myId} leader={!!leader.me}
    connected={connected} busy={busy} offset={offset} error={error}
    send={(action,value)=>action==='finish'?request(action):request('play',undefined,action,value)}/>
  if(page==='room' && cards && leader) return <Ultima quality={graphics.quality} key={cards.id} r={cards} leader={!!leader.me} busy={busy}
    connected={connected} offset={offset} error={error}
    send={(action,value)=>action==='finish'?request(action):request('play',undefined,action,value)}/>
  if(page==='room' && stop && leader) return <StopGame key={stop.id} r={stop} socket={socket}
    me={players.find(p=>p.me)?.id??''} leader={!!leader.me} busy={busy} connected={connected} offset={offset} error={error}
    command={action=>action==='again'?request('play',undefined,'again'):request(action)}/>
  if(page==='room' && board && leader) return <AlphabetGame key={board.id} board={board} socket={socket}
    me={players.find(p=>p.me)?.id??''} leader={!!leader.me} busy={busy} connected={connected} offset={offset} error={error}
    command={action=>action==='again'?request('play',undefined,'again'):request(action)}/>
  if (phone || (page==='room' && round)) return <div className="panel">
    {!connected ? <p>Reconectando…</p> : round ?
      <Impostor offset={offset} key={[round.id,round.phase,round.turn,round.poll].join('-')} round={round}
        leader={!!phone || !!leader?.me} busy={busy}
        act={(move,value)=>{
          if (!phone && move==='finish') void request('finish')
          else void request(phone?'phone':'play',undefined,move,value)
        }}/> : <p>Recuperando partida…</p>}
    {error && <p role="alert">{error}</p>}
  </div>
  return <div className="panel">
    {page==='home' && <>
      <MyProfile value={profile} change={p=>{edit(p);report('')}}/>
      <section className="homeMode">
        <h2><Phone/>Todos vão jogar em um único celular</h2>
        <button className="choice" disabled={busy} onClick={()=>choose('local')}>Escolher jogo</button>
      </section>
      <section className="homeMode">
        <h2><Phone multiple/>Cada um vai jogar no próprio celular</h2>
        <button className="choice mint" disabled={busy} onClick={()=>choose('create')}>Criar sala</button>
        <button className="choice mint" disabled={busy} onClick={()=>choose('join')}>Entrar em uma sala com código</button>
      </section>
      <section className="homeMode">
        <h2>Jogar sozinho</h2>
        <button className="choice" disabled={busy} onClick={()=>location.assign('/confeitaria/')}>Confeitaria</button>
      </section>
      <a className="creditsLink" href="/confeitaria/creditos.html#lobby">Créditos e licenças</a>
    </>}
    {page==='local' && <>
      <h2>Um único celular</h2>
      {!localMatch.started && <>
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
      </>}
      <GamePicker local match={localMatch} busy={busy} count={1+local.length} send={(action,id,variant)=>{
        const next = changeMatch(localMatch,action,id,local.length+1,undefined,variant)
        if (typeof next==='string') return report(next)
        report('')
        if (next.started) void request('phone',undefined,'start')
        else setLocalMatch(next)
      }}/>
      {!localMatch.started && back}
    </>}
    {page==='join' && <>
      <h2>{inviteCode()?'Convite para jogar':'Entrar em uma sala'}</h2>
      <form onSubmit={e=>{e.preventDefault();if(!me.name)return report('Digite seu nome para jogar.');save('profile',me);void request('join')}}>
        {inviteCode() && <MyProfile value={profile} change={p=>{edit(p);report('')}}/>}
        <label htmlFor="code">Código de 6 dígitos</label>
        <input className="code" id="code" inputMode="numeric" autoComplete="one-time-code"
          value={code} placeholder="000000" autoFocus={!inviteCode()} onChange={e=>{setCode(e.target.value.replace(/\D/g,'').slice(0,6));report('')}}/>
        <button disabled={busy || code.length!==6 || !me.name} className="choice mint">Entrar na sala →</button>
      </form>
      {back}
    </>}
    {page==='room' && room && <>
      <div className="lobbyTitle"><h2>Código da sala</h2>
        {!playing && <MatchControls lobby busy={busy} leave={leave}/>}
      </div>
      <div className="code">{room.code}</div>
      {inviteCode() && inviteCode()!==room.code && <p>Você está em outra sala. Saia dela para abrir o convite da sala {inviteCode()}.</p>}
      {!match.started && <Invite code={room.code} socket={socket}/>}
      {connected && leader && !playing && <GameSuggestions players={players} match={match}
        busy={busy} error={error} send={request}/>}
      {!connected ? <p>Reconectando…</p> : !players.length ? <p>Carregando jogadores…</p> :
        <Players players={players} busy={busy} manage={leader?.me && !match.started ?
          (action,id)=>request(action,undefined,undefined,id) : undefined}/>}
      {connected && leader && <GamePicker key={leader.me?'host':'guest'} match={match} count={players.length}
        leader={leader.me?undefined:leader.name} busy={busy} send={request}
        configure={value=>request('configure',undefined,undefined,value)}/>}
      {error && connected && !players.length && <button className="choice" disabled={busy} onClick={()=>request('resume')}>Reconectar</button>}
    </>}
    {error && <p role="alert">{error}</p>}
  </div>
  }
}
