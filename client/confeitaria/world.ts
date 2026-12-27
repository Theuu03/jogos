import {door,path,recipes,spots,stops,tools,walk,type Point,type Step} from './layout.js'

export type Batch={id:number,food:number,stage:number,ready:number}
export type Guest=Point & {id:number,food:number,state:'in'|'order'|'eat'|'out'|'dirty',until:number,route:Point[]}
export type Command={type:Step|'serve'|'clean'|'buy'|'upgrade',target:number,food:number,ref:number}
export type Job=Command & {id:number,route:Point[]|null,carrying:boolean,work:number}
export function fresh(){
  return {version:1,clock:0,seq:0,cash:16,open:false,next:0,sales:0,upgrade:false,
    stock:[5,5,2],display:[2,0,0],batches:[] as Batch[],guests:Array<Guest|null>(4).fill(null),
    player:{x:180,y:142},queue:[] as Job[],message:'',expires:0,
    prefs:{music:false,fx:true,volume:0.5,low:false,reduce:false}}
}
export type World=ReturnType<typeof fresh>
export const unlocked=(w:World)=>w.sales>=3?3:w.sales>=1?2:1
// A single emergency portion prevents a dead end after spending the last coins.
export const emergency=(w:World,i:number)=>w.cash<3&&w.stock[i]<(i===0?2:1)
export const step=(b:Batch):Step=>recipes[b.food].steps[b.stage]
export const end=(w:World,b:Batch)=>recipes[b.food].steps[b.stage+w.queue.filter(j=>j.ref===b.id).length]
export function notice(w:World,s:string){w.message=s;w.expires=w.clock+3}
export function toggle(w:World){
  w.open=!w.open
  if(w.open)w.next=w.clock+0.4
  notice(w,w.open?'Casa aberta · toque nos pedidos':'Entrada fechada · termine com calma')
}
export function enqueue(w:World,c:Command){
  if(w.queue.length>=40)return notice(w,'Fila cheia · conclua ou cancele uma tarefa')
  if(c.ref && w.queue.some(j=>j.type===c.type && j.ref===c.ref))return notice(w,'Essa tarefa já está na fila')
  const id=++w.seq
  w.queue.push({...c,id,ref:c.type==='mix'?id:c.ref,route:null,carrying:false,work:0})
}
export function schedule(w:World,b:Batch){
  const type=end(w,b)
  if(type)enqueue(w,{type,ref:b.id,food:b.food,target:tools[type].place})
  else notice(w,'Lote já programado')
}
export function cancel(w:World,id?:number){
  const job=w.queue.find(j=>j.id===id)
  if(!id)w.queue=[]
  else w.queue=w.queue.filter(j=>j.id!==id && !(job?.ref && j.ref===job.ref && j.id>id))
  // Stock and food stay reserved at the source until the handoff commits.
}
export function label(j:Command){
  switch(j.type){
    case 'serve':return 'Servir '+(j.target-3)
    case 'clean':return 'Limpar '+(j.target-3)
    case 'buy':return 'Repor'
    case 'upgrade':return 'Melhorar'
    default:return tools[j.type].label
  }
}
function invalid(w:World,j:Job){
  const g=w.guests[j.target-4]
  switch(j.type){
    case 'serve':return g?.id!==j.ref||g.state!=='order'?'Pedido encerrado':!w.display[j.food]?'Falta '+recipes[j.food].name+' na vitrine':''
    case 'clean':return g?.id!==j.ref||g.state!=='dirty'?'Mesa já limpa':''
    case 'buy':return w.cash<3&&!emergency(w,j.food)?'Saldo insuficiente':''
    case 'upgrade':return w.upgrade?'Forno já melhorado':w.cash<24?'Faltam moedas':''
    case 'mix':return j.food>=unlocked(w)?'Receita bloqueada':recipes[j.food].cost.some((n,i)=>n>w.stock[i])?'Reponha ingredientes no estoque':w.batches.length>=6?'Exponha um lote para liberar espaço':''
    default:{
      const b=w.batches.find(b=>b.id===j.ref)
      return !b||step(b)!==j.type?'Etapa indisponível':''
    }
  }
}
export function busyUntil(w:World,j:Job){
  if(!(j.type in tools))return 0
  let until=0
  for(const b of w.batches){
    const prior=recipes[b.food].steps[b.stage-1]
    if(b.id===j.ref||tools[prior].place===j.target)until=Math.max(until,b.ready)
  }
  return until
}
function complete(w:World,j:Job){
  const r=recipes[j.food]
  switch(j.type){
    case 'buy':
      if(emergency(w,j.food))w.stock[j.food]++
      else{w.cash-=3;w.stock[j.food]+=4}
      break
    case 'upgrade':w.cash-=24;w.upgrade=true;break
    case 'clean':w.guests[j.target-4]=null;break
    case 'serve':{
      const g=w.guests[j.target-4]!
      w.display[j.food]--;g.state='eat';g.until=w.clock+5;break
    }
    case 'mix':
      r.cost.forEach((n,i)=>w.stock[i]-=n)
      w.batches.push({id:j.id,food:j.food,stage:1,ready:w.clock+tools.mix.seconds});break
    case 'display':
      w.display[j.food]+=r.yield
      w.batches=w.batches.filter(b=>b.id!==j.ref)
      notice(w,'+'+r.yield+' · '+r.name+' na vitrine');break
    default:{
      const b=w.batches.find(b=>b.id===j.ref)!
      b.stage++
      b.ready=w.clock+(j.type==='bake'&&w.upgrade?3:tools[j.type].seconds)
    }
  }
}
function employee(w:World,dt:number){
  const j=w.queue[0]
  if(!j)return false
  if(!j.route){
    const reason=invalid(w,j)
    if(reason){cancel(w,j.id);notice(w,reason);return true}
    if(busyUntil(w,j)>w.clock){
      // A finite timer can be bypassed only by an independent, ready job.
      const i=w.queue.findIndex((q,k)=>k>0 && !w.queue.slice(0,k).some(p=>p.ref && p.ref===q.ref)
        && !invalid(w,q)&&busyUntil(w,q)<=w.clock)
      if(i>0){w.queue.unshift(...w.queue.splice(i,1));return true}
      return false
    }
    const b=w.batches.find(b=>b.id===j.ref)
    const source=j.type==='serve'?3:j.type==='mix'?0:b?tools[recipes[b.food].steps[b.stage-1]].place:j.target
    j.route=path(w.player,stops[source])
    j.carrying=source===j.target
    return true
  }
  walk(w.player,j.route,174*dt)
  if(j.route.length)return false
  if(!j.carrying){
    j.carrying=true
    j.route=path(w.player,stops[j.target])
    return true
  }
  j.work+=dt
  if(j.work<0.28)return false
  const reason=invalid(w,j)
  if(reason){cancel(w,j.id);notice(w,reason)}
  else{complete(w,j);w.queue.shift()}
  return true
}
function customers(w:World,dt:number){
  let changed=false
  if(w.open&&w.next<=w.clock){
    const i=w.guests.indexOf(null)
    if(i>=0){
      const seat={x:spots[i+4].x,y:spots[i+4].y-28}
      const food=Math.floor(Math.random()*unlocked(w))
      w.guests[i]={...door,id:++w.seq,food,state:'in',until:0,route:[{x:180,y:seat.y},seat]}
      changed=true
    }
    w.next=w.clock+5
  }
  for(const g of w.guests){
    if(!g)continue
    if(g.state==='in'||g.state==='out'){
      walk(g,g.route,110*dt)
      if(!g.route.length){g.state=g.state==='in'?'order':'dirty';changed=true}
    }else if(g.state==='eat'&&g.until<=w.clock){
      g.state='out';g.route=[{x:180,y:g.y},{...door}]
      w.cash+=recipes[g.food].price;w.sales++
      notice(w,'+'+recipes[g.food].price+' moedas'+(w.sales===1?' · Croissant liberado!':w.sales===3?' · Bolo liberado!':''))
      changed=true
    }
  }
  return changed
}
export function tick(w:World,dt:number){
  const before=w.clock
  w.clock+=dt
  const guests=customers(w,dt)
  return employee(w,dt)||guests||w.batches.some(b=>b.ready>before&&b.ready<=w.clock)
    ||(w.expires>before&&w.expires<=w.clock)
}
