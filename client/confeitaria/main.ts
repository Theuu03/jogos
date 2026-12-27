import './style.css'
import {foods,renderer} from './render.js'
import {spots,recipes,tools,ingredients} from './layout.js'
import {busyUntil,cancel,emergency,end,enqueue,label,notice,schedule,tick,toggle,unlocked,type Batch} from './world.js'
import {sound} from './audio.js'
import {storage} from './save.js'

const get=<T extends HTMLElement=HTMLButtonElement>(id:string)=>document.getElementById(id) as T
const tip=get('tip'),dialog=document.querySelector('dialog')!,article=document.querySelector('article')!
const nav=document.querySelector('nav')!
let offline='Cache offline indisponível'
if('serviceWorker' in navigator && location.protocol!=='file:'){
  navigator.serviceWorker.register('/confeitaria/sw.js',{updateViaCache:'none'})
    .then(()=>navigator.serviceWorker.ready).then(()=>offline='Disponível offline em /confeitaria/').catch(()=>{})
}
function item(tag:string,text:string,parent:HTMLElement=article){
  const node=document.createElement(tag);node.textContent=text;parent.append(node)
  return node
}
function icon(el:HTMLElement,i:number){
  const img=new Image();img.src=foods[i];img.alt=recipes[i].name;el.prepend(img)
}
async function start(){
  const [db,draw]=await Promise.all([storage(),renderer(document.querySelector('canvas')!)])
  const w=db.world,audio=sound(w)
  if(!w.seq&&matchMedia('(prefers-reduced-motion: reduce)').matches)w.prefs.reduce=true
  let frame=0,timer=0,last=performance.now(),failed=false,queueKey=''
  function save(){db.save(()=>{failed=true;tip.textContent='Não foi possível salvar neste aparelho.'})}
  function stop(){
    cancelAnimationFrame(frame);clearTimeout(timer);audio.sync(true);save()
  }
  function refresh(){
    draw(w)
    get('cash').textContent=w.cash+' moedas'
    get('open').textContent=w.open?'Fechar loja':'Abrir loja'
    get('clear').disabled=!w.queue.length
    const available=w.batches.filter(b=>end(w,b))
    const ready=available[0]
    const first=w.queue[0]
    tip.textContent=failed?'Falha ao salvar':w.expires>w.clock?w.message:
      first?(busyUntil(w,first)>w.clock?'Aguardando preparo':'Agora · '+label(first))+' · toque para cancelar':
      ready?'Próxima etapa · '+tools[end(w,ready)].label:
      w.guests.some(g=>g?.state==='order')?'Toque no pedido para servir':
      !w.open?'Toque em Massa ou abra a loja':'Prepare doces enquanto espera'
    save()
    const key='q'+w.queue.map(j=>j.id).join(',')+'b'+available.map(b=>b.id+end(w,b)).join(',')
    if(queueKey===key)return
    queueKey=key
    const scroll=nav.scrollLeft
    nav.replaceChildren()
    for(const j of w.queue){
      const btn=item('button',label(j)+'  ×',nav)
      if(j.type!=='buy'&&j.type!=='upgrade'&&j.type!=='clean')icon(btn,j.food)
      btn.setAttribute('aria-label','Cancelar '+label(j))
      btn.onclick=()=>act(()=>cancel(w,j.id))
    }
    for(const b of available){
      const step=end(w,b)
      const btn=item('button','+ '+tools[step].label,nav)
      btn.className='next'
      icon(btn,b.food)
      btn.onclick=()=>act(()=>schedule(w,b))
    }
    nav.scrollLeft=scroll
  }
  function loop(now:number){
    if(document.hidden||dialog.open)return
    const dt=(now-last)/1000
    const job=w.queue[0]
    const moving=job?.route!=null||w.guests.some(g=>g?.route.length)
    if(moving&&dt<1/(w.prefs.low?32:67)){frame=requestAnimationFrame(loop);return}
    last=now
    const count=w.queue.length,sales=w.sales
    const changed=tick(w,moving?Math.min(dt,0.1):Math.min(dt,1))
    if(changed){
      if(w.sales!==sales||count>w.queue.length)audio.play(true)
      refresh()
    }else if(moving||w.batches.some(b=>b.ready>w.clock))draw(w)
    if(w.queue[0]?.route!=null||w.guests.some(g=>g?.route.length))frame=requestAnimationFrame(loop)
    else{
      const preparing=w.batches.some(b=>b.ready>w.clock)
      if(w.queue.length||preparing||w.expires>w.clock||w.guests.some(g=>g?.state==='eat')||(w.open&&w.guests.includes(null)))
        timer=window.setTimeout(()=>loop(performance.now()),preparing||w.queue.length?120:400)
    }
  }
  function resume(){
    cancelAnimationFrame(frame);clearTimeout(timer)
    if(document.hidden||dialog.open)return
    audio.sync(false);last=performance.now();refresh();frame=requestAnimationFrame(loop)
  }
  function act(fn:()=>void){
    if(dialog.open)dialog.close()
    audio.sync(false);audio.play();fn();resume()
  }
  function menu(title:string){
    stop();article.replaceChildren();item('h2',title)
    if(!dialog.open)dialog.showModal()
  }
  function option(text:string,fn:()=>void,food?:number,disabled=false){
    const btn=item('button',text) as HTMLButtonElement
    if(food!==undefined)icon(btn,food)
    btn.disabled=disabled
    btn.onclick=()=>act(fn)
  }
  function pantry(){
    menu('Estoque')
    item('p','Cada compra traz 4 unidades por 3 moedas. A reposição entra na fila.')
    ingredients.forEach((name,i)=>option(name+' · '+w.stock[i]+(emergency(w,i)?'   /   Reserva grátis +1':'   /   Comprar +4'),
      ()=>enqueue(w,{type:'buy',target:0,ref:0,food:i}),undefined,w.cash<3&&!emergency(w,i)))
    if(!w.upgrade)option('Forno rápido · 24 moedas',()=>enqueue(w,{type:'upgrade',target:2,ref:0,food:0}),undefined,w.cash<24)
    item('p',w.upgrade?'Forno rápido instalado.':'O forno rápido reduz o tempo de 6 para 3 segundos.')
  }
  function mixes(){
    recipes.forEach((r,i)=>{
      const locked=i>=unlocked(w)
      const cost=r.cost.map((n,k)=>n?n+' '+ingredients[k].toLowerCase()+(w.stock[k]<n?' (repor)':''):'').filter(Boolean).join(', ')
      option(locked?r.name+' · após '+(i===1?'1 venda':'3 vendas'):r.name+' ×'+r.yield+' · '+r.price+' moedas cada',
        ()=>enqueue(w,{type:'mix',target:1,food:i,ref:0}),i,locked)
      if(!locked)item('p',cost)
    })
  }
  function batchOption(b:Batch){
    const next=end(w,b)
    option(tools[next].label+' · '+recipes[b.food].name,()=>schedule(w,b),b.food)
  }
  function station(n:number){
    if(n===0)return pantry()
    const possible=w.batches.filter(b=>end(w,b)&&tools[end(w,b)].place===n)
    if(n!==1&&possible.length===1)return act(()=>schedule(w,possible[0]))
    if(n===1||possible.length){
      menu(['','Bancada','Forno','Vitrine'][n])
      possible.forEach(batchOption)
      if(n===1)mixes()
      return
    }
    const b=w.batches.find(b=>end(w,b))
    if(n===3){
      menu('Vitrine')
      recipes.forEach((r,i)=>{const p=item('p',r.name+' · '+w.display[i]);icon(p,i)})
      item('p','Toque no pedido de um cliente para pegar e entregar o doce.')
      if(b)batchOption(b)
      return
    }
    act(()=>notice(w,b?'Primeiro · '+tools[end(w,b)].label:'Comece pela bancada de massa'))
  }
  spots.forEach(({x,y},i)=>{
    const btn=item('button','',get('room'))
    const name=['Estoque','Massa','Forno','Vitrine'][i]||'Mesa '+(i-3)
    btn.setAttribute('aria-label',name)
    if(i<4)item('span',name,btn)
    Object.assign(btn.style,{left:x/3.6+'%',top:(i===3?207:i>=4?y-22:y-10)/5+'%',
      width:i===3?'58%':'29%',height:i===3?'17%':i<3?'22%':'23%'})
    btn.onclick=()=>{
      if(i<4)return station(i)
      const g=w.guests[i-4]
      act(()=>{
        if(!g)return notice(w,'Mesa livre')
        if(g.state!=='order'&&g.state!=='dirty')return notice(w,g.state==='eat'?'Saboreando o doce':'A caminho')
        if(g.state==='order'&&!w.display[g.food]&&!w.queue.some(j=>j.type==='display'&&j.food===g.food))
          return notice(w,'Prepare '+recipes[g.food].name+' na bancada')
        enqueue(w,{type:g.state==='dirty'?'clean':'serve',food:g.food,ref:g.id,target:i})
      })
    }
  })
  get('pause').onclick=()=>{
    menu('Confeitaria')
    item('p','Jogo pausado · '+offline)
    for(const [key,name] of [['music','Música'],['fx','Efeitos'],['low','Economizar bateria'],['reduce','Reduzir animações']] as const){
      const input=document.createElement('input');input.type='checkbox';input.checked=w.prefs[key]
      input.onchange=()=>{w.prefs[key]=input.checked;save()}
      item('label',name).append(input)
    }
    const slider=document.createElement('input');slider.type='range';slider.value=String(w.prefs.volume*100)
    slider.oninput=()=>{w.prefs.volume=+slider.value/100;save()}
    item('label','Volume').append(slider)
    item('p','Massa → Forno → Vitrine. Modele o croissant e cubra o bolo na bancada. Toque em um pedido para servir e na louça para limpar. Fechar a loja só interrompe novas entradas.')
    const credits=item('a','Créditos e licenças') as HTMLAnchorElement
    credits.href='/confeitaria/creditos.html'
    const link=item('a','Voltar ao Algum Jogo') as HTMLAnchorElement
    link.href='/'
  }
  get('open').onclick=()=>act(()=>toggle(w))
  get('clear').onclick=()=>act(()=>cancel(w))
  get('back').onclick=()=>dialog.close()
  dialog.onclose=resume
  document.onvisibilitychange=()=>document.hidden?stop():resume()
  window.onpagehide=e=>{stop();if(!e.persisted){db.close();audio.close()}}
  window.onpageshow=e=>{if(e.persisted)resume()}
  resume()
}
start().catch(()=>{tip.textContent='Não foi possível abrir a cozinha. Verifique o armazenamento e recarregue.'})
