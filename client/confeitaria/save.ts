import {fresh,type World} from './world.js'
import {recipes,tools,type Point} from './layout.js'
const natural=(n:number)=>Number.isSafeInteger(n)&&n>=0
const time=(n:number)=>Number.isFinite(n)&&n>=0
const point=(p:Point)=>time(p.x)&&p.x<=360&&time(p.y)&&p.y<=500
const route=(p:Point[])=>Array.isArray(p)&&p.length<=6&&p.every(point)
const food=(i:number)=>natural(i)&&i<3
export function valid(w:World){
  try{
    return w.version===1&&[w.seq,w.sales,w.cash].every(natural)&&[w.clock,w.next,w.expires].every(time)
      &&typeof w.message==='string'&&point(w.player)&&time(w.prefs.volume)&&w.prefs.volume<=1
      &&[w.open,w.upgrade,w.prefs.music,w.prefs.fx,w.prefs.reduce,w.prefs.low].every(v=>typeof v==='boolean')
      &&[w.display,w.stock].every(a=>Array.isArray(a)&&a.length===3&&a.every(natural))
      &&w.guests.length===4&&w.guests.every(g=>g===null||(natural(g.id)&&food(g.food)&&point(g)&&route(g.route)
        &&time(g.until)&&['in','order','eat','out','dirty'].includes(g.state)))
      &&w.batches.length<=6&&w.batches.every(b=>natural(b.id)&&food(b.food)&&time(b.ready)
        &&natural(b.stage)&&b.stage>0&&b.stage<recipes[b.food].steps.length)
      &&w.queue.length<=40&&w.queue.every(j=>natural(j.id)&&food(j.food)&&natural(j.ref)&&time(j.work)
        &&natural(j.target)&&j.target<8&&(j.route===null||route(j.route))&&typeof j.carrying==='boolean'
        &&(Object.hasOwn(tools,j.type)||['serve','clean','buy','upgrade'].includes(j.type)))
  }catch{return false}
}
export async function storage(){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('algum-jogo-confeitaria',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('partida')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  const world=await new Promise<World>((resolve,reject)=>{
    const req=db.transaction('partida').objectStore('partida').get('local')
    req.onsuccess=()=>req.result===undefined?resolve(fresh()):valid(req.result)?resolve(req.result):reject(Error('save'))
    req.onerror=()=>reject(req.error)
  })
  return {world,save(failed:()=>void){
    try{
      const tx=db.transaction('partida','readwrite')
      tx.onabort=failed
      tx.objectStore('partida').put(world,'local')
    }catch{failed()}
  },close:()=>db.close()}
}
