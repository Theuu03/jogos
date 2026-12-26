import test from 'node:test'
import assert from 'node:assert/strict'
import {move,view,Invalid,expirePairs} from './dist/impostor.js'

function round(){
  return {id:'r',people:['Ana','Bia','Caio','Dani'].map(name=>({name,color:'#abcdef'})),
    word:'Lua',spy:1,phase:'cards',seen:[],open:[],eliminated:[],poll:0,votes:{}}
}
function play(r,actor,action,value,local=false){
  const {id,poll,turn}=view(r,actor,local)
  move(r,{id,poll,turn,action,value},actor,actor===0,local)
}

test('rever online só abre a própria carta e impede o início até confirmar novamente',()=>{
  const r=round()
  for(const i of [0,1,2,3]) play(r,i,'open')
  for(const i of [0,1,2]) play(r,i,'hide')
  play(r,1,'review',0)
  assert.equal(view(r,1,false).spy,1)
  assert.equal(view(r,1,false).word,undefined)
  assert.equal(view(r,0,false).spy,undefined)
  assert.equal(view(r,1,false).read,false)
  play(r,3,'hide')
  assert.equal(r.phase,'cards')
  assert.equal(r.seen.length,3)
  play(r,1,'hide')
  assert.equal(r.phase,'talk')
  assert.throws(()=>play(r,1,'review'),Invalid)
})

test('revisão compartilhada mantém o segredo coberto e retoma a fila',()=>{
  const r=round()
  const phone=(action,value)=>play(r,0,action,value,true)
  for(let i=0;i<3;i++){phone('open');phone('hide')}
  phone('review',0)
  assert.equal(view(r,-1,true).word,undefined)
  assert.equal(r.seen.length,2)
  phone('open')
  assert.equal(view(r,-1,true).word,'Lua')
  phone('hide')
  assert.equal(view(r,-1,true).turn,3)
  phone('open')
  phone('hide')
  assert.equal(r.phase,'talk')
})

test('todos recebem a mesma ordem, sem eliminados e com um inocente primeiro',()=>{
  for(let n=0;n<100;n++){
    const r=round()
    r.spy=n%4
    for(let i=0;i<4;i++){play(r,i,'open');play(r,i,'hide')}
    assert.notEqual(r.order[0],r.spy)
    assert.deepEqual([...r.order].sort(),[0,1,2,3])
    for(let i=0;i<4;i++) assert.deepEqual(view(r,i,false).order,r.order)
    r.phase='verdict'
    r.suspect=r.order[0]
    play(r,0,'continue')
    assert.notEqual(r.order[0],r.spy)
    assert.deepEqual([...r.order].sort(),[0,1,2,3].filter(i=>!r.eliminated.includes(i)))
  }
})

function pairs(){
  const r=round()
  r.people.push({name:'Eva',color:'#abcdef'})
  r.pairs={mates:[2,-1,0,4,3],words:['Lua','','Lua','Sol','Sol']}
  r.deadline=Date.now()+45000
  return r
}

test('Duplas restringe o desempate e oculta o resultado até o último palpite',()=>{
  const r=pairs()
  r.phase='talk'
  play(r,0,'voteStart')
  ;[1,0,0,1,2].forEach((v,i)=>play(r,i,'vote',v))
  assert.deepEqual(view(r,2,false).runoff,[0,1])
  assert.throws(()=>play(r,2,'vote',3),Invalid)
  assert.throws(()=>play(r,0,'vote',0),Invalid)
  ;[1,0,0,0,1].forEach((v,i)=>play(r,i,'vote',v))
  assert.equal(r.phase,'partner')
  assert.equal(view(r,0,false).suspect,undefined)
  assert.equal(view(r,0,false).spy,undefined)
  ;[2,0,0,1,3].forEach((v,i)=>play(r,i,'vote',v))
  const result=view(r,0,false)
  assert.equal(result.suspect,0)
  assert.equal(result.spy,1)
  assert.deepEqual(result.ranking.map(p=>p.points),[2,2,1,1,0])
})

test('Duplas online avança por tempo e ignora votos atrasados',()=>{
  const r=pairs()
  expirePairs(r)
  assert.equal(r.phase,'cards')
  for(const phase of ['talk','vote','vote','partner','result']){
    r.deadline=Date.now()-1
    assert.throws(()=>play(r,0,'vote',1),Invalid)
    expirePairs(r)
    assert.equal(r.phase,phase)
    if(phase!=='result') assert.ok(r.deadline>Date.now())
  }
  assert.equal(r.deadline,undefined)
  assert.equal(r.suspect,-1)
  assert.ok(view(r,0,false).ranking.every(p=>p.points===0))
})
