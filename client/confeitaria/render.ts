import {spots,recipes,tools} from './layout.js'
import {step,type World} from './world.js'

export const foods=[new URL('./cookies.png',import.meta.url).href,new URL('./croissant.png',import.meta.url).href,new URL('./bolo.png',import.meta.url).href]
const sheets=[new URL('./roguelikeSheet_transparent.png',import.meta.url).href,
  new URL('./roguelikeIndoor_transparent.png',import.meta.url).href,
  new URL('./roguelikeChar_transparent.png',import.meta.url).href]

export async function renderer(canvas:HTMLCanvasElement){
  const images=await Promise.all([...sheets,...foods].map(async src=>{
    const img=new Image()
    img.src=src
    await img.decode()
    return img
  }))
  const base=document.createElement('canvas')
  const scale=devicePixelRatio>1?2:1
  function setup(el:HTMLCanvasElement){
    el.width=360*scale;el.height=500*scale
    const ctx=el.getContext('2d',{alpha:false})!
    ctx.scale(scale,scale)
    ctx.imageSmoothingEnabled=false
    return ctx
  }
  let ctx=setup(base)
  function tile(x:number,y:number,a:number,b:number,k=0,s=36){
    ctx.drawImage(images[k],a*17,b*17,16,16,Math.round(x),Math.round(y),s,s)
  }
  function product(food:number,x:number,y:number,s=30){
    ctx.drawImage(images[3+food],Math.round(x-s/2),Math.round(y-s/2),s,s)
  }
  // The bottom row of each original 16px sprite contains the two feet.
  // Alternate the visible foot, keeping the rest of the artwork intact.
  function person(x:number,y:number,a:number,b:number,size:number,phase:number){
    if(!phase)return tile(x,y,a,b,2,size)
    const left=Math.round(x),top=Math.round(y+Math.abs(phase)*2)
    const body=Math.round(size*15/16),foot=phase>0?0:8
    ctx.drawImage(images[2],a*17,b*17,16,15,left,top,size,body)
    ctx.drawImage(images[2],a*17+foot,b*17+15,8,1,left+foot*size/16,top+body,size/2,size-body)
  }
  function tag(x:number,y:number,text:string,bg='#482b32',fg='#ffedc4'){
    ctx.font='bold 14px system-ui'
    ctx.textAlign='center'
    const width=Math.max(22,ctx.measureText(text).width+12)
    ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(x-width/2,y-11,width,22,6);ctx.fill()
    ctx.fillStyle=fg;ctx.fillText(text,x,y+5)
  }
  for(let y=0;y<14;y++)for(let x=0;x<10;x++)tile(x*36,y*36,y<2?39:6,y<2?16:26)
  for(const x of [0,36,288,324])for(const y of [0,36])tile(x,y,42,13)
  for(const x of [90,234]){tile(x,0,46,2);tile(x,36,46,3)}
  for(const x of [0,36,72,126,162,198,252,288,324])tile(x,66,1,12,1)
  tile(8,35,27,0);tile(43,35,26,0)
  tile(143,31,26,2,0,40)
  tile(178,32,27,2,0,38)
  tile(274,13,54,7,0,60)
  for(const x of [72,252])tile(x,41,16,0,1,28)
  for(let x=72;x<288;x+=36)tile(x,184,1,12,1)
  for(const x of [0,324])for(const y of [157,343,459])tile(x,y,16,0,1)
  for(const {x,y} of spots.slice(4)){
    tile(x-18,y-41,1,2,1)
    tile(x-36,y-16,3,0,1);tile(x,y-16,4,0,1)
    tile(x-18,y+18,1,3,1)
  }
  tile(144,464,3,9,1);tile(180,464,4,9,1)
  ctx=setup(canvas)
  return (w:World)=>{
    ctx.drawImage(base,0,0,360,500)
    if(w.batches.some(b=>b.ready>w.clock&&recipes[b.food].steps[b.stage-1]==='bake')){
      tile(274,13,w.prefs.reduce||Math.floor(w.clock*3)%2?54:55,8,0,60)
    }
    for(let i=0;i<3;i++){
      const x=108+i*72
      if(w.display[i])product(i,x,181,34)
      tag(x,207,String(w.display[i]))
    }
    for(let i=0;i<4;i++){
      const g=w.guests[i],{x,y}=spots[i+4]
      if(!g)continue
      if(g.state!=='dirty'){
        const phase=!w.prefs.reduce&&g.route.length?Math.sin(w.clock*15):0
        person(g.x-19,g.y-21,[1,0,1,0][i],[9,9,5,5][i],38,phase)
      }
      if(g.state==='order'){
        ctx.fillStyle='#fff8dd';ctx.beginPath();ctx.roundRect(x-21,y-84,42,36,10);ctx.fill()
        product(g.food,x,y-66,32)
      }
      if(g.state==='eat')product(g.food,x,y,28)
      if(g.state==='dirty'||g.state==='out')tile(x-16,y-16,55,15,0,32)
      if(g.state==='dirty')tag(x,y+13,'Limpar','#774132')
    }
    const current=w.queue[0]
    const bob=!w.prefs.reduce&&current?.route?.length?Math.sin(w.clock*19):0
    const {x,y}=w.player
    person(x-22,y-24,0,5,44,bob)
    if(current?.carrying){
      if(current.type==='serve'||current.type==='display'||current.type==='frost')product(current.food,x+11,y+6,24)
      else if(['mix','bake','fold'].includes(current.type))tile(x,y-5,26,0,0,23)
    }
    for(const place of [1,2]){
      const batch=w.batches.find(b=>tools[recipes[b.food].steps[b.stage-1]].place===place&&b.ready>w.clock)
      if(batch){
        const left=batch.ready-w.clock
        const sx=spots[place].x
        tag(sx,14,Math.ceil(left)+' s','#804029')
        const duration=place===2?(w.upgrade?3:6):2
        ctx.fillStyle='#ffecc2';ctx.fillRect(sx-34,28,68,5)
        ctx.fillStyle='#258365';ctx.fillRect(sx-34,28,68*(1-left/duration),5)
      }else{
        const ready=w.batches.find(b=>tools[recipes[b.food].steps[b.stage-1]].place===place)
        if(ready)tag(spots[place].x,17,step(ready)==='display'?'Pronto':'À espera','#20634e')
      }
    }
    const seen=[0,0,0,0,0,0,0,0]
    w.queue.forEach((j,i)=>{
      const p=spots[j.target],n=seen[j.target]++
      if(n<3)tag(p.x-24+24*n,j.target===3?149:p.y+(j.target<4?23:8),String(i+1),i?'#573136':'#14624d')
    })
  }
}
