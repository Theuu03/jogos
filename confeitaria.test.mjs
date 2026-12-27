import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fresh,enqueue,cancel,tick,schedule,toggle,unlocked} from './dist/client/confeitaria/world.js'
import {valid} from './dist/client/confeitaria/save.js'

function run(w,s){
  for(let i=0;i<Math.round(s*60);i++)tick(w,1/60)
}
function mix(w,food=0){enqueue(w,{type:'mix',food,target:1,ref:0})}
function serve(w,i=0){
  const g=w.guests[i]
  enqueue(w,{type:'serve',food:g.food,target:i+4,ref:g.id})
}
test('um lote de cada receita respeita custos, etapas e rendimento',()=>{
  const w=fresh()
  w.sales=3
  for(let i=0;i<3;i++)mix(w,i)
  run(w,10)
  assert.deepEqual(w.stock,[1,2,1])
  assert.equal(w.batches.length,3)
  for(const b of w.batches)for(let i=0;i<3;i++)schedule(w,b)
  run(w,55)
  assert.deepEqual(w.display,[6,3,4])
  assert.equal(w.queue.length+w.batches.length,0)
})
test('cancelar no transporte preserva a vitrine, o pedido e a mesa',()=>{
  const w=fresh()
  toggle(w);run(w,4);toggle(w)
  serve(w);serve(w)
  assert.equal(w.queue.length,1)
  run(w,.5)
  cancel(w)
  assert.equal(w.display[0],2)
  serve(w);run(w,14)
  assert.equal(w.cash,20)
  assert.equal(unlocked(w),2)
  assert.equal(w.guests[0].state,'dirty')
  enqueue(w,{type:'clean',food:0,target:4,ref:w.guests[0].id})
  run(w,3)
  assert.deepEqual(w.guests,[null,null,null,null])
})
test('cancelamento em cascata não descarta massa nem afeta outros lotes',()=>{
  const w=fresh()
  mix(w);mix(w);run(w,6)
  for(const b of w.batches){schedule(w,b);schedule(w,b)}
  cancel(w,w.queue[0].id)
  assert.equal(w.queue.length,2)
  run(w,20)
  assert.equal(w.batches.length,1)
  assert.equal(w.display[0],6)
})
test('forno em uso permite outra tarefa e não bloqueia a fila',()=>{
  const w=fresh()
  mix(w);run(w,4)
  schedule(w,w.batches[0]);schedule(w,w.batches[0]);mix(w)
  run(w,5)
  assert.equal(w.batches.length,2)
  assert.equal(w.display[0],2)
  run(w,10)
  assert.equal(w.display[0],6)
})
test('limite, estoque insuficiente e reposição durante a fila',()=>{
  const w=fresh()
  w.stock[0]=0
  for(let i=0;i<100;i++)mix(w)
  assert.equal(w.queue.length,40)
  run(w,2)
  assert.equal(w.batches.length,0)
  enqueue(w,{type:'buy',food:0,target:0,ref:0});mix(w)
  run(w,5)
  assert.equal(w.stock[0],3)
  assert.equal(w.cash,13)
})
test('retomada de preparo usa apenas o tempo simulado e rejeita dados inválidos',()=>{
  const w=fresh()
  mix(w);run(w,4);schedule(w,w.batches[0]);run(w,2)
  const restored=structuredClone(w)
  assert.ok(valid(restored))
  assert.equal(valid({...w,version:2}),false)
  assert.equal(valid({...w,stock:[-1,2,3]}),false)
  assert.equal(valid({...w,queue:[{}]}),false)
  run(w,10)
  assert.ok(restored.clock<restored.batches[0].ready)
  run(restored,10)
  assert.deepEqual(w,restored)
})
test('reserva evita ficar sem ingredientes depois de gastar todas as moedas',()=>{
  const w=fresh()
  w.cash=24
  w.stock=[0,0,0]
  enqueue(w,{type:'upgrade',target:2,food:0,ref:0})
  run(w,3)
  assert.ok(w.upgrade)
  for(const food of [0,1])enqueue(w,{type:'buy',food,target:0,ref:0})
  mix(w)
  run(w,8)
  assert.equal(w.cash,0)
  assert.equal(w.batches.length,1)
})
test('pedido enfileirado depois da exposição aguarda a fornada e paga uma vez',()=>{
  const w=fresh()
  w.display[0]=0
  toggle(w);mix(w);run(w,4);toggle(w)
  schedule(w,w.batches[0]);schedule(w,w.batches[0]);serve(w)
  run(w,24)
  assert.equal(w.cash,20)
  assert.equal(w.display[0],3)
  assert.equal(w.sales,1)
})
