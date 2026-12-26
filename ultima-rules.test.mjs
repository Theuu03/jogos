import test from 'node:test'
import assert from 'node:assert/strict'
import {cardMove,deal,departures,expire,tableView} from './dist/ultima.js'

const people=['Ana','Bia','Caio'].map(id=>({id,name:id,color:'#ffaa33',token:'segredo'}))
function fixture(hands){
  const r=deal(people,undefined,0)
  r.hands=hands
  r.turn=0
  r.pile=[{id:0,angle:0}]
  r.stock=Array.from({length:134},(_,n)=>n).filter(i=>i!==0 && !hands.flat().includes(i))
  return r
}
function verify(r){
  const all=[...r.stock,...r.hands.flat(),...r.pile.map(c=>c.id)]
  assert.deepEqual(all.sort((a,b)=>a-b),Array.from({length:134},(_,i)=>i))
}
const move=(r,actor,action,value)=>cardMove(r,people[actor].id,actor===0,action,value,r.rev,r.readyAt??100)
test('Corte exige opção ativa, jogada anterior, mesma cor e número e respeita o sentido',()=>{
  const r=fixture([[3,4,5],[23,6,90,10],[13,8,9]])
  r.cut=true
  assert.throws(()=>move(r,1,'cut',10))
  r.direction=-1
  move(r,0,'card',3)
  assert.throws(()=>move(r,2,'cut',13))
  r.direction=1
  r.turn=1
  r.cut=false
  assert.throws(()=>move(r,2,'cut',13))
  r.cut=true
  assert.throws(()=>move(r,2,'cut',8))
  r.turn=0
  assert.throws(()=>move(r,1,'cut',23))
  assert.throws(()=>move(r,1,'cut',90))
  r.direction=-1
  const rev=r.rev
  move(r,2,'cut',13)
  assert.equal(r.turn,1)
  assert.equal(r.history.at(-1).actor,2)
  assert.equal(r.scene.title,'Corte!')
  assert.throws(()=>cardMove(r,'Bia',false,'card',23,rev,r.readyAt))
  verify(r)
})
test('Corte com a última carta registra vitória antes de retomar a ordem',()=>{
  const r=fixture([[3,4,5],[23,6],[13]])
  r.cut=true
  move(r,0,'card',3)
  move(r,2,'cut',13)
  assert.deepEqual(r.winners,[2])
  assert.equal(r.phase,'choice')
  assert.equal(r.turn,0)
  move(r,0,'continue')
  assert.equal(r.deadline-r.readyAt,25000)
  verify(r)
})
test('Saída durante uma cena mantém todo o tempo do próximo jogador',()=>{
  const r=fixture([[3,4],[23,6],[13,9]])
  move(r,0,'card',3)
  departures(r,new Set(['Ana','Caio']),r.scene.until-1000)
  assert.equal(r.turn,2)
  assert.equal(r.readyAt,r.scene.until+1200)
  assert.equal(r.deadline-r.readyAt,25000)
  verify(r)
})
test('A cena e o aviso de vez preservam os prazos e bloqueiam ações antecipadas',()=>{
  const r=fixture([[100,1],[2],[3]])
  assert.equal(r.deadline-r.readyAt,25000)
  const now=r.readyAt
  assert.equal(r.countdownUntil,3000)
  assert.equal(now,r.countdownUntil+1200)
  assert.throws(()=>cardMove(r,'Ana',true,'buy',null,r.rev,2999))
  move(r,0,'card',100)
  assert.equal(r.scene.until,now+2000)
  assert.throws(()=>cardMove(r,'Ana',true,'pick',[1],r.rev,r.readyAt-1))
  move(r,0,'pick',[1])
  assert.match(r.scene.text,/Ana.*Bia/)
  assert.equal(r.deadline-r.readyAt,20000)
  move(r,0,'color','azul')
  assert.match(r.scene.text,/Ana.*azul/)
  assert.equal(r.readyAt-r.scene.until,1200)
  assert.equal(r.deadline-r.readyAt,25000)
  assert.throws(()=>cardMove(r,'Bia',false,'buy',null,r.rev,r.readyAt-1))
})
test('histórico público preserva autoria e ordem após reciclar o descarte',()=>{
  const r=fixture([[1,4],[2,5],[3,6]])
  assert.deepEqual(tableView(r,'Ana').history,[])
  move(r,0,'card',1)
  move(r,1,'card',2)
  r.stock=[]
  move(r,2,'card',3)
  assert.ok(r.stock.includes(1))
  for(const p of people){
    assert.deepEqual(tableView(r,p.id).history.map(h=>[h.actor,h.card.id]),[[0,1],[1,2],[2,3]])
  }
})
test('134 cartas fixas, abertura comum, mãos privadas e limites de distribuição',()=>{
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
  assert.throws(()=>deal(people,{regular:1,special:44}))
  assert.equal(deal(people,{regular:1,special:0}).stock.length,130)
})
test('Pretas só são substituídas depois das 54, com distribuição equilibrada',()=>{
  const players=[...people,{id:'Dani',name:'Dani',color:'#ffaa22'}]
  const r=deal(players,{regular:2,special:15})
  const hands=players.map(p=>tableView(r,p.id).hand)
  assert.deepEqual(hands.map(h=>h.filter(c=>c.color==='preto').length).sort(),[13,13,14,14])
  const counts={}
  for(const c of hands.flat()) if(c.color==='preto') counts[c.value]=(counts[c.value]??0)+1
  assert.deepEqual(counts,{'+4':10,block:10,'+2':10,rain:10,reverse:10,link:4})
  assert.ok(hands.every(h=>h.length===17))
  verify(r)
})
test('Bloqueio pula uma vez e inversão troca o sentido em torno de quem jogou',()=>{
  const r=fixture([[90,1],[2],[120,3]])
  move(r,0,'card',90)
  assert.match(r.notice.text,/Bia/)
  assert.equal(r.turn,2)
  move(r,0,'color','verde')
  move(r,2,'card',120)
  assert.equal(r.direction,-1)
  assert.equal(r.turn,1)
  move(r,2,'color','azul')
  move(r,1,'card',2)
  assert.equal(r.turn,0)
  verify(r)
  const duel=fixture([[120,1],[2],[3]])
  departures(duel,new Set(['Ana','Bia']),0)
  move(duel,0,'card',120)
  assert.equal(duel.turn,1)
})
test('+2 não pode mirar o autor, respeita o prazo e não muda a vez',()=>{
  const r=fixture([[100,1],[2],[3]])
  move(r,0,'card',100)
  assert.equal(r.deadline-r.readyAt,10000)
  assert.throws(()=>move(r,0,'pick',[0]))
  assert.throws(()=>move(r,1,'pick',[2]))
  assert.equal(expire(r,r.deadline-1),false)
  expire(r,r.deadline)
  assert.equal(r.hands[0].length,1)
  assert.equal(r.hands[1].length+r.hands[2].length,4)
  assert.equal(r.phase,'color')
  assert.equal(r.picker,0)
  assert.equal(r.turn,1)
  verify(r)
})
test('Conexão substitui a anterior, ignora chuva e compra livre, duplica o +2 só uma vez',()=>{
  const r=fixture([[130,1],[110,2],[100,3]])
  r.links=[[0,1]]
  move(r,0,'card',130)
  assert.throws(()=>move(r,0,'pick',[1,1]))
  move(r,0,'pick',[0,2])
  move(r,0,'color','verde')
  move(r,1,'card',110)
  assert.deepEqual(r.hands.map(h=>h.length),[2,1,3])
  move(r,1,'color','verde')
  move(r,2,'buy')
  assert.deepEqual(r.links,[[0,2]])
  move(r,2,'card',100)
  move(r,2,'pick',[0])
  assert.deepEqual(r.hands.map(h=>h.length),[4,1,5])
  assert.deepEqual(r.links,[])
  move(r,2,'color','verde')
  assert.equal(r.turn,0)
  verify(r)
})
test('Conexão automática, bloqueio de outras pretas sobre +4 e espelhamento de +8',()=>{
  const r=fixture([[130,90,1],[80,2],[81,3]])
  move(r,0,'card',130)
  expire(r,r.deadline)
  assert.equal(new Set(r.links.flat()).size,2)
  move(r,0,'color','azul')
  r.links=[[0,1]]
  move(r,1,'card',80)
  move(r,2,'card',81)
  assert.throws(()=>move(r,0,'card',90))
  move(r,0,'buy')
  assert.deepEqual(r.hands.map(h=>h.length),[10,9,1])
  assert.deepEqual(r.links,[])
  verify(r)
})
test('O último +2 resolve alvo e cor antes da decisão do líder',()=>{
  const r=fixture([[100],[2],[3]])
  move(r,0,'card',100)
  move(r,0,'pick',[2])
  assert.equal(r.hands[2].length,3)
  move(r,0,'color','verde')
  assert.equal(r.phase,'choice')
  move(r,0,'continue')
  assert.equal(r.turn,1)
  assert.equal(r.suit,'verde')
  verify(r)
})
test('Saída devolve cartas ao monte, pula a vez e preserva o baralho',()=>{
  const r=fixture([[3],[4],[5]])
  departures(r,new Set(['Bia','Caio']),100)
  assert.equal(r.turn,1)
  assert.equal(r.stock.length,131)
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
  assert.equal(r.last.until,r.scene.until)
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
  assert.equal(expire(r,r.deadline-1),false)
  assert.ok(expire(r,r.deadline))
  assert.equal(r.hands[0].length,4)
  assert.equal(r.turn,1)
  assert.ok(expire(r,r.deadline))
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
test('Ao expirar a escolha, sorteia uma cor válida e libera 25 segundos para o próximo',()=>{
  const r=fixture([[80,2],[3],[4]])
  move(r,0,'card',80)
  move(r,1,'buy')
  const limit=r.deadline
  assert.equal(r.phase,'color')
  assert.equal(expire(r,limit-1),false)
  assert.ok(expire(r,limit))
  assert.ok(['azul','amarelo','vermelho','verde'].includes(r.suit))
  assert.ok(r.notice.text.includes(r.suit))
  assert.equal(r.phase,'turn')
  assert.equal(r.turn,2)
  assert.equal(r.deadline,limit+2000+1200+25000)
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
