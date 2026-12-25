import {test} from 'node:test'
import assert from 'node:assert/strict'
import {drawStop,phaseAt,stopView,stopMove,award} from './dist/stop.js'
import {defaultStop} from './dist/stop-model.js'

const make=()=>drawStop(['Ana','Bia','Caio'].map(id=>({id,name:id,color:'#aa00ff'})),{...defaultStop,letters:['A']})
test('Pontuação em duas etapas, empates e abstenções',()=>{
  for(const [votes,expected] of [
    [[],0],[[0,5],0],[[5,10],5],[[0,5,10],5],[[0,0,10,10,5],10],
    [[0,0,0,10,10],0],[[10,10,5],10],[[0,10,10],10]
  ])assert.equal(award(votes),expected)
})
test('Stop aos 60s, validade de todas as categorias, captura do rascunho e bloqueio',()=>{
  const r=make()
  const answers=['Ágata','Acre','Arroz','Anel','Amiga']
  const request={id:r.id,action:'stop',answers}
  const t=r.starts+60000
  assert.throws(()=>stopMove(r,'Ana',request,t-1))
  for(const invalid of ['A','a ','  ','Bia','A..','A9']){
    assert.throws(()=>stopMove(r,'Ana',{...request,answers:[...answers.slice(0,4),invalid]},t))
  }
  stopMove(r,'Bia',{...request,action:'draft',answers:['Am','','','','']},t-1)
  stopMove(r,'Ana',request,t)
  assert.equal(stopView(r,'Bia',t).reason,'Ana pediu STOP!')
  assert.throws(()=>stopMove(r,'Bia',{...request,action:'draft'},t+1))
  stopMove(r,'Bia',{...request,action:'seal',answers:['Amand','','','','']},t+120)
  assert.throws(()=>stopMove(r,'Bia',{...request,action:'seal'},t+121))
  const first=stopView(r,'Caio',t+2500)
  assert.equal(first.groups[1].text,'Amand')
  assert.equal(first.groups[2].text,'')
  assert.equal(first.deadline,t+12500)
  assert.equal(phaseAt(r,t+12500).phase,'points')
  assert.equal(phaseAt(r,t+16500).index,1)
  assert.equal(phaseAt(r,t+72500).phase,'final')
})
test('Tempo esgotado sem votos ou respostas completas',()=>{
  const r=make()
  const t=r.starts+90000
  assert.equal(phaseAt(r,t-1).phase,'write')
  assert.equal(stopView(r,'Ana',t).reason,'Tempo esgotado!')
  assert.throws(()=>stopMove(r,'Ana',{id:r.id,action:'stop',answers:Array(5).fill('Arara')},t))
  assert.equal(stopView(r,'Bia',t+12500).groups[0].points,0)
  assert.deepEqual(stopView(r,'Ana',t+72500).totals,Array(5).fill([0,0,0]))
})
