import React,{useEffect,useSyncExternalStore} from 'react'

type Effect='tap'|'tick'|'go'|'turn'|'card'|'flip'|'impact'|'suspense'|'reveal'|'stop'|'win'|'loss'|'draw'|'message'|'slide'
const key='algumjogo-som'
let enabled=true
try{enabled=localStorage.getItem(key)!=='off'}catch{}
const vibrationKey='algumjogo-vibracao'
let vibration=true
try{vibration=localStorage.getItem(vibrationKey)!=='off'}catch{}
const pulses={go:[55,55,110],turn:[85,70,85],win:[45,55,45,55,180],loss:[200,100,85],draw:[95]}
function vibrate(pattern:number[]|number){
  try{navigator.vibrate?.(pattern)}catch{}
}
export function feedback(effect:keyof typeof pulses){
  sound(effect)
  if(vibration && !document.hidden) vibrate(pulses[effect])
}
export function scoreFeedback(points:number[],me:number){
  const best=Math.max(...points)
  if(me<0||!best) return feedback('draw')
  feedback(points[me]!==best?'loss':points.filter(n=>n===best).length>1?'draw':'win')
}
let context:AudioContext|undefined
let volume:GainNode|undefined
let lastSlide=-Infinity
const listeners=new Set<()=>void>()
function subscribe(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
function unlock(){
  if(!enabled || document.hidden || !window.AudioContext) return
  try{
    if(!context||context.state==='closed'){
      context=new AudioContext()
      volume=context.createGain()
      volume.connect(context.destination)
    }
    if(context.state!=='running') void context.resume().catch(()=>{})
  }catch{ /* O jogo continua disponível sem áudio. */ }
}

// Efeitos sintetizados no aparelho, sem amostras de áudio externas.
export function sound(effect:Effect){
  const ctx=context,output=volume
  if(!ctx||!output||!enabled||document.hidden||ctx.state==='closed') return
  const now=ctx.currentTime
  function tone(from:number,to:number,length:number,level:number,delay=0,wave:OscillatorType='sine'){
    const osc=ctx!.createOscillator(),env=ctx!.createGain()
    const start=now+delay,end=start+length
    osc.type=wave
    osc.frequency.setValueAtTime(from,start)
    osc.frequency.exponentialRampToValueAtTime(to,end)
    env.gain.setValueAtTime(0,start)
    env.gain.linearRampToValueAtTime(level,start+.005)
    env.gain.exponentialRampToValueAtTime(.0001,end)
    osc.connect(env).connect(output!)
    osc.start(start)
    osc.stop(end+.01)
  }
  function shuffle(){
    const buffer=ctx!.createBuffer(1,Math.floor(ctx!.sampleRate*.13),ctx!.sampleRate)
    const data=buffer.getChannelData(0)
    for(let i=0;i<data.length;i++) data[i]=(Math.random()*2-1)*.1*Math.sin(Math.PI*i/data.length)**3
    const noise=ctx!.createBufferSource(),filter=ctx!.createBiquadFilter()
    noise.buffer=buffer
    filter.type='bandpass'
    filter.frequency.setValueAtTime(3800,now)
    filter.frequency.exponentialRampToValueAtTime(650,now+.13)
    noise.connect(filter).connect(output!)
    noise.start()
  }
  switch(effect){
    case 'tap':
      // Um toque curto, com um harmônico leve para aparecer no alto-falante do celular.
      tone(530,365,.085,.052)
      tone(1060,730,.038,.012)
      break
    case 'slide':
      if(now-lastSlide<.065) return
      lastSlide=now
      tone(1050,470,.04,.035,0,'triangle');break
    case 'tick':tone(770,710,.17,.11);tone(185,105,.12,.1);break
    case 'go':tone(630,1350,.35,.11);break
    case 'turn':tone(430,960,.23,.12);tone(980,1100,.25,.07,.13);break
    case 'card':shuffle();tone(215,85,.15,.14,.07);break
    case 'flip':shuffle();tone(350,720,.13,.07,.06);break
    case 'impact':shuffle();tone(290,52,.4,.2,.04,'triangle');tone(130,48,.36,.14);break
    case 'suspense':tone(125,62,.45,.18);tone(110,58,.33,.13,.22);break
    case 'reveal':tone(280,940,.3,.12);tone(1440,1390,.38,.045,.1);break
    case 'stop':tone(800,325,.45,.14,0,'triangle');tone(310,90,.27,.1);break
    case 'win':tone(490,620,.24,.12);tone(730,830,.26,.1,.12);tone(1050,1180,.64,.11,.25);break
    case 'loss':tone(480,380,.32,.11);tone(320,175,.58,.13,.2,'triangle');break
    case 'draw':tone(590,580,.32,.09);tone(590,580,.36,.08,.17);break
    case 'message':tone(660,1060,.18,.055);break
  }
}

export function useInteractionSounds(){
  useEffect(()=>{
    function click(e:MouseEvent){
      if(!(e.target instanceof Element)) return
      const target=e.target.closest('button,summary,a[href],input[type=checkbox],input[type=color],[role=button]')
      if(!target||target.matches(':disabled,[aria-disabled=true],[data-sound-control],.handScroll button')) return
      unlock()
      sound('tap')
    }
    function change(e:Event){
      if(e.target instanceof HTMLSelectElement && !e.target.disabled){
        unlock()
        sound('tap')
      }
    }
    function visibility(){
      if(volume) volume.gain.value=enabled&&!document.hidden?1:0
      if(!document.hidden && context) unlock()
    }
    document.addEventListener('click',click,true)
    document.addEventListener('change',change,true)
    document.addEventListener('pointerdown',unlock,true)
    document.addEventListener('keydown',unlock,true)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      document.removeEventListener('click',click,true)
      document.removeEventListener('change',change,true)
      document.removeEventListener('pointerdown',unlock,true)
      document.removeEventListener('keydown',unlock,true)
      document.removeEventListener('visibilitychange',visibility)
    }
  },[])
}

export function SoundToggle(){
  const on=useSyncExternalStore(subscribe,()=>enabled)
  const label=on?'Desativar sons':'Ativar sons'
  return <button type="button" className="soundToggle" data-sound-control aria-label={label} title={label} aria-pressed={on}
    onClick={()=>{
      enabled=!enabled
      try{localStorage.setItem(key,enabled?'on':'off')}catch{}
      if(volume) volume.gain.value=enabled?1:0
      listeners.forEach(update=>update())
      if(enabled){unlock();sound('tap')}
    }}>
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 9h4l5-5v16l-5-5H3Z"/>
      <path d={on?'M16 8q3 4 0 8M19 5q6 7 0 14':'M16 9l6 6m0-6-6 6'}/>
    </svg>
    {on?'Som ativado':'Som desligado'}
  </button>
}

export function VibrationToggle(){
  const on=useSyncExternalStore(subscribe,()=>vibration)
  if(typeof navigator.vibrate!=='function') return <small>Vibração indisponível neste navegador.</small>
  return <button className="soundToggle" type="button" aria-pressed={on} onClick={()=>{
    vibration=!vibration
    try{localStorage.setItem(vibrationKey,vibration?'on':'off')}catch{}
    listeners.forEach(update=>update())
    vibrate(vibration?65:0)
  }}>
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3 8v8M21 8v8M11 17h2"/>
    </svg>
    {on?'Vibração ativada':'Vibração desligada'}
  </button>
}
