import type {World} from './world.js'
export function sound(w:World){
  const music=new Audio(new URL('./trilha.mp3',import.meta.url).href)
  music.loop=true
  let ctx:AudioContext|undefined
  return {
    sync(paused:boolean){
      music.volume=w.prefs.volume*0.42
      if(paused||!w.prefs.music||!w.prefs.volume)music.pause()
      else if(music.paused)void music.play().catch(()=>{})
      if(paused)void ctx?.suspend()
      else if(ctx?.state==='suspended')void ctx.resume()
    },
    play(done=false){
      if(!w.prefs.fx||!w.prefs.volume||document.hidden||!window.AudioContext)return
      ctx??=new AudioContext()
      const osc=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime
      osc.frequency.value=done?660:390
      osc.frequency.exponentialRampToValueAtTime(done?880:300,t+0.06)
      gain.gain.value=0.065*w.prefs.volume
      gain.gain.exponentialRampToValueAtTime(0.0001,t+(done?0.28:0.1))
      osc.connect(gain).connect(ctx.destination)
      osc.start();osc.stop(t+0.3)
    },
    close(){music.pause();music.removeAttribute('src');music.load();void ctx?.close()}
  }
}
