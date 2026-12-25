import test from 'node:test'
import assert from 'node:assert/strict'
import {cardMove,deal,departures,expire,tableView} from './dist/ultima.js'

const people=['Ana','Bia','Caio'].map(id=>({id,name:id,color:'#ffaa33',token:'segredo'}))
function fixture(hands){
  const r=deal(people,undefined,0)
  r.hands=hands
  r.turn=0
  r.pile=[{id:0,angle:0}]
  r.stock=Array.from({length:90},(_,n)=>n).filter(i=>i!==0 && !hands.flat().includes(i))
  return r
}
function verify(r){
  const all=[...r.stock,...r.hands.flat(),...r.pile.map(c=>c.id)]
  assert.deepEqual(all.sort((a,b)=>a-b),Array.from({length:90},(_,i)=>i))
}
const move=(r,actor,action,value)=>cardMove(r,people[actor].id,actor===0,action,value,r.rev,100)
test('90 cartas fixas, abertura comum, mãos privadas e limites de distribuição',()=>{
  for(let i=0;i<100;i++){
    const r=deal(people)
    verify(r)
    const v=tableView(r,'Ana')
    assert.equal(v.hand.length,5)
    assert.equal(v.hand.filter(c=>c.color==='preto').length,1)
    assert.notEqual(v.pile[0].card.color,'preto')
    assert.ok(!JSON.stringify(v).includes('segredo'))
  }
  assert.throws(()=>deal(people,{regular:27,special:0}))
  assert.throws(()=>deal(people,{regular:1,special:4}))
  assert.equal(deal(people,{regular:1,special:0}).stock.length,86)
})
test('Saída devolve cartas ao monte, pula a vez e preserva o baralho',()=>{
  const r=fixture([[3],[4],[5]])
  departures(r,new Set(['Bia','Caio']),100)
  assert.equal(r.turn,1)
  assert.equal(r.stock.length,87)
  verify(r)
  departures(r,new Set(['Caio']),200)
  assert.equal(r.phase,'final')
})
test('Combinação de cor e número, bloqueio fora da vez e última carta',()=>{
  const r=fixture([[3,21],[23,6],[43,8]])
  assert.throws(()=>move(r,1,'card',23))
  assert.throws(()=>move(r,0,'card',21))
  move(r,0,'card',3)
  assert.equal(r.last.name,'Ana')
  assert.equal(r.last.until,2100)
  move(r,1,'card',23)
  move(r,2,'card',43)
  assert.equal(r.turn,0)
  verify(r)
})
test('Compra livre não reinicia o prazo, com multa de uma ou duas cartas',()=>{
  const r=fixture([[2],[3],[4]])
  const head=r.stock.at(-1)
  move(r,0,'buy')
  assert.equal(r.hands[0].at(-1),head)
  move(r,0,'buy')
  assert.equal(r.turn,0)
  assert.equal(expire(r,19999),false)
  assert.ok(expire(r,20000))
  assert.equal(r.hands[0].length,4)
  assert.equal(r.turn,1)
  assert.ok(expire(r,40000))
  assert.equal(r.hands[1].length,3)
  verify(r)
})
test('Compra forçada acumulada expira com uma multa extra e o último +4 escolhe a cor',()=>{
  const r=fixture([[80,1,60],[81,20],[3]])
  move(r,0,'card',80)
  assert.throws(()=>move(r,1,'card',20))
  move(r,1,'card',81)
  expire(r,r.deadline)
  assert.equal(r.hands[2].length,10)
  assert.equal(r.phase,'color')
  assert.throws(()=>move(r,0,'color','verde'))
  move(r,1,'color','verde')
  assert.equal(r.turn,0)
  assert.throws(()=>move(r,0,'card',1))
  move(r,0,'card',60)
  verify(r)
})
test('O vencedor ainda escolhe a cor, sai da fila e o último duelo fecha o placar',()=>{
  const r=fixture([[80],[1],[2]])
  move(r,0,'card',80)
  assert.equal(r.phase,'choice')
  assert.throws(()=>move(r,2,'continue'))
  move(r,0,'continue')
  move(r,1,'buy')
  move(r,0,'color','azul')
  move(r,2,'card',2)
  assert.equal(r.turn,1)
  assert.equal(r.phase,'final')
  assert.deepEqual(r.winners,[0,2])
  verify(r)
})
function nearlyEmpty(size){
  const r=fixture([[80,2],[3],[4]])
  while(r.pile.length<size) r.pile.push({id:r.stock.shift(),angle:0})
  r.hands[2].push(...r.stock.splice(1))
  return r
}
test('A última compra repõe só a metade mais antiga, arredondada para baixo',()=>{
  for(const size of [1,6,7]){
    const r=nearlyEmpty(size)
    const before=r.pile.slice()
    const half=Math.floor(size/2)
    const last=r.stock[0]
    move(r,0,'buy')
    assert.equal(r.hands[0].at(-1),last)
    assert.deepEqual(r.pile,before.slice(half))
    assert.deepEqual(r.stock.slice().sort(),before.slice(0,half).map(c=>c.id).sort())
    verify(r)
  }
})
test('Compra forçada continua após reposições sucessivas sem retirar o +4 do topo',()=>{
  const r=nearlyEmpty(5)
  move(r,0,'card',80)
  move(r,1,'buy')
  assert.equal(r.hands[1].length,5)
  assert.equal(r.pile.length,2)
  assert.equal(r.pile.at(-1).id,80)
  assert.equal(r.stock.length,1)
  verify(r)
})
test('Fim antecipado mantém ordem e o monte se recompõe sem duplicar a carta do topo',()=>{
  const r=fixture([[2],[3],[4]])
  r.hands[2].push(...r.stock)
  r.stock=[]
  move(r,0,'card',2)
  assert.deepEqual(r.stock,[0])
  move(r,0,'end')
  assert.equal(r.phase,'final')
  assert.deepEqual(r.winners,[0])
  verify(r)
})
