import test from 'node:test'
import assert from 'node:assert/strict'
import {startChain,checkLives,chainWord,chainTimeout} from './dist/corrente.js'
import {outcome} from './dist/chat.js'
const players=['Ana','Bia','Caio'].map(name=>({id:name,name,color:'#ee7788',token:'private'}))
const submit=(r,word,when=r.starts)=>chainWord(r,r.players[r.turn].id,r.rev,word,when)

test('sorteio, acentos, palavras repetidas e volta ao início',async()=>{
  const r=await startChain(players)
  assert.ok(r.players.every(p=>p.lives===1&&!p.token))
  assert.equal(new Set(r.players.map(p=>p.id)).size,3)
  assert.match(r.letter,/^[A-Z]$/)
  const order=r.players.map(p=>p.name)
  r.letter='A'
  await assert.rejects(submit(r,'amor',r.starts-1),/tempo/)
  await assert.rejects(submit(r,'amor',r.ends),/tempo/)
  await assert.rejects(submit(r,'bola'),/Comece/)
  await assert.rejects(submit(r,'axzxzzzx'),/não encontrada/)
  await assert.rejects(submit(r,'a'),/2 a 64/)
  await assert.rejects(submit(r,'a casa'),/2 a 64/)
  await submit(r,' Árvore ')
  assert.equal(r.letter,'E')
  assert.equal(r.turn,1)
  await submit(r,'escola')
  const before=structuredClone(r)
  await assert.rejects(submit(r,'A\u0301RVORE'),/já foi/)
  assert.deepEqual(r,before)
  await submit(r,'amanhã')
  assert.equal(r.letter,'A')
  assert.equal(r.turn,0)
  assert.deepEqual(r.players.map(p=>p.name),order)
  assert.equal(r.words.length,3)
  assert.equal(r.ends-r.starts,10000)
})

test('vidas, eliminação, pular eliminados, resultado e tempo das animações',async()=>{
  for(const value of [0,-1,10,1.5,'1']) assert.throws(()=>checkLives(value))
  const r=await startChain(players,2)
  const letter=r.letter
  for(const i of [0,1,2,0]){
    assert.equal(r.turn,i)
    const end=r.ends
    assert.equal(chainTimeout(r,end-1),false)
    assert.equal(chainTimeout(r,end),true)
    assert.ok(r.starts>end)
    assert.equal(r.ends-r.starts,10000)
    assert.equal(chainTimeout(r,end),false)
    assert.equal(r.letter,letter)
  }
  assert.equal(r.players[0].lives,0)
  r.letter='C'
  await submit(r,'correram')
  await submit(r,'mãos')
  assert.equal(r.turn,1)
  chainTimeout(r,r.ends)
  assert.equal(r.finished,true)
  assert.equal(r.turn,2)
  assert.equal(outcome(r,r.starts-1),undefined)
  assert.ok(outcome(r,r.starts).includes(r.players[2].name))
  assert.equal(chainTimeout(r,r.ends),false)
})

test('saída fora da vez não renova o relógio e a saída de quem joga encerra o duelo',async()=>{
  const r=await startChain(players)
  const end=r.ends
  chainTimeout(r,r.starts,new Set(r.players.slice(0,2).map(p=>p.id)))
  assert.equal(r.ends,end)
  assert.equal(r.turn,0)
  chainTimeout(r,r.starts,new Set([r.players[1].id]))
  assert.equal(r.finished,true)
  assert.equal(r.turn,1)
})
