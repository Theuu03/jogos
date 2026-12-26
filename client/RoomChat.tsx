import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import type {Socket} from 'socket.io-client'
import type {ChatMessage} from '../chat.js'
import './chat.css'
import {sound} from './Sound.js'

type Props={me:string;messages:ChatMessage[];socket:Socket;connected:boolean}
const time=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'})
const icons={join:'→',leave:'←',start:'▶',result:'🏆'}

export function RoomChat({me,messages,socket,connected}:Props){
  const key='chat-read-'+me
  const [read,setRead]=useState(()=>{
    try{return new Set<number>(JSON.parse(sessionStorage.getItem(key)??'[]'))}
    catch{return new Set<number>()}
  })
  const [open,setOpen]=useState(false)
  const [text,write]=useState('')
  const [reply,setReply]=useState<ChatMessage>()
  const [sending,setSending]=useState(false)
  const [error,report]=useState('')
  const list=useRef<HTMLDivElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const first=useRef<number|undefined>(undefined)
  const [boundary,setBoundary]=useState<number>()
  const follow=useRef(true)
  const unread=messages.filter(m=>m.author!==me&&!read.has(m.id))
  const ownLast=messages.at(-1)?.author===me
  const latest=messages.at(-1)
  const previousId=useRef(latest?.id)
  useEffect(()=>{
    if(latest?.author && latest.author!==me && previousId.current!==undefined && latest.id>previousId.current)
      sound('message')
    previousId.current=latest?.id
  },[latest?.id])
  function jump(id:number,highlight=false){
    const box=list.current
    const row=box?.querySelector<HTMLElement>('[data-message="'+id+'"]')
    if(!box||!row) return
    box.scrollTop=row.offsetTop-(highlight?Math.max(0,(box.clientHeight-row.offsetHeight)/2):24)
    follow.current=box.scrollHeight-box.scrollTop-box.clientHeight<25
    if(highlight && !matchMedia('(prefers-reduced-motion:reduce)').matches)
      row.animate([{background:'#ffdc47'},{background:'transparent'}],{duration:1400})
  }
  function markVisible(){
    const box=list.current
    if(!box||!open||document.hidden) return
    const bounds=box.getBoundingClientRect()
    const visible=new Set<number>()
    for(const row of box.querySelectorAll<HTMLElement>('[data-message]')){
      const rect=row.getBoundingClientRect()
      if(Math.min(rect.bottom,bounds.bottom)-Math.max(rect.top,bounds.top)>=Math.min(32,rect.height-1))
        visible.add(Number(row.dataset.message))
    }
    setRead(old=>{
      const next=new Set(messages.filter(m=>old.has(m.id)||visible.has(m.id)).map(m=>m.id))
      if(next.size===old.size && [...next].every(id=>old.has(id))) return old
      try{sessionStorage.setItem(key,JSON.stringify([...next]))}catch{}
      return next
    })
  }
  useLayoutEffect(()=>{
    const panel=dialog.current!
    if(!open){panel.close();return}
    panel.showModal()
    const viewport=window.visualViewport
    function resize(){
      if(viewport){
        panel.style.setProperty('--chat-height',viewport.height+'px')
        panel.style.setProperty('--chat-top',viewport.offsetTop+'px')
      }
      if(follow.current && list.current) list.current.scrollTop=list.current.scrollHeight
    }
    resize()
    viewport?.addEventListener('resize',resize)
    viewport?.addEventListener('scroll',resize)
    return ()=>{
      viewport?.removeEventListener('resize',resize)
      viewport?.removeEventListener('scroll',resize)
    }
  },[open])
  useLayoutEffect(()=>{
    const box=list.current
    if(!open||!box) return
    if(first.current!==undefined){
      jump(first.current)
      first.current=undefined
    } else if(follow.current||ownLast){
      box.scrollTop=box.scrollHeight
      follow.current=true
    }
    markVisible()
    const observer=new ResizeObserver(markVisible)
    observer.observe(box)
    document.addEventListener('visibilitychange',markVisible)
    return ()=>{observer.disconnect();document.removeEventListener('visibilitychange',markVisible)}
  },[open,messages])
  async function send(e:React.FormEvent){
    e.preventDefault()
    if(!connected||sending||!text.trim()) return
    setSending(true)
    report('')
    try{
      const result=await socket.timeout(8000).emitWithAck('chat:send',{text:text.trim(),reply:reply?.id})
      if(result.error) report(result.error)
      else {write('');setReply(undefined);input.current?.focus()}
    }catch{report('Envio não confirmado. Confira o histórico.')}
    finally{setSending(false)}
  }
  return <>
    <button className="chatToggle" aria-label={'Abrir chat da sala · '+unread.length+' não lidas'} onClick={()=>{
      first.current=unread[0]?.id
      setBoundary(first.current)
      follow.current=!unread.length
      setOpen(true)
    }}>
      <svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true"><path d="M4 3h16q2 0 2 3v9q0 3-3 3h-8l-7 4v-4q-2 0-2-3V6q0-3 2-3Z M7 9h10 M7 13h6"/></svg>
      {!!unread.length && <b>{unread.length}</b>}
    </button>
    <dialog className="roomChat" ref={dialog} aria-label="Chat da sala" onCancel={()=>setOpen(false)}
      onClick={e=>{if(e.target===e.currentTarget)setOpen(false)}}>
      <div className="chatHead"><strong>Chat da sala</strong>
        <button aria-label="Fechar chat" onClick={()=>setOpen(false)}>×</button>
      </div>
      <div className="chatLog" ref={list} role="log" onScroll={e=>{
        const box=e.currentTarget
        follow.current=box.scrollHeight-box.scrollTop-box.clientHeight<25
        markVisible()
      }}>
        {messages.map(m=>{
          const original=m.reply?messages.find(o=>o.id===m.reply):undefined
          const stamp=<time dateTime={new Date(m.at).toISOString()} title={new Date(m.at).toLocaleString('pt-BR')}>{time.format(m.at)}</time>
          return <React.Fragment key={m.id}>
          {boundary===m.id && <div className="chatBoundary">Novas mensagens</div>}
          <div data-message={m.id} className={m.event?'chatEvent':m.author===me?'chatLine mine':'chatLine'}>
            {m.event?<span>{icons[m.event]} {m.text} {stamp}</span>:<article>
              <div><strong>{m.author===me?'Você':m.name}</strong> {stamp}</div>
              {m.reply && <button className="chatQuote" disabled={!original} onClick={()=>jump(m.reply!,true)}>
                {original?<><b>{original.name??'Sala'}</b> {original.text}</>:'Mensagem fora do histórico'}
              </button>}
              <p>{m.text}</p>
              <button className="replyTo" onClick={()=>{setReply(m);report('');input.current?.focus()}}>↩ Responder</button>
            </article>}
          </div></React.Fragment>
        })}
      </div>
      {!!unread.length && <button className="chatUnread" onClick={()=>jump(unread[0].id)}>{unread.length} não lidas · Ir à primeira</button>}
      {reply && <div className="chatReply"><span>Respondendo a {reply.name} · {reply.text}</span>
        <button aria-label="Cancelar resposta" onClick={()=>{setReply(undefined);report('')}}>×</button></div>}
      {(!connected||error) && <small role="alert">{connected?error:'Reconectando…'}</small>}
      <form onSubmit={send}>
        <input ref={input} aria-label="Mensagem" placeholder="Escreva uma mensagem…" maxLength={500}
          value={text} readOnly={sending} onChange={e=>write(e.target.value)}/>
        <button disabled={sending||!connected||!text.trim()} aria-label="Enviar mensagem">➤</button>
      </form>
    </dialog>
  </>
}
