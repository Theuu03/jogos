import {test} from 'node:test'
import assert from 'node:assert/strict'
import {drawStop,phaseAt,stopView,stopMove,award} from './dist/stop.js'
import {defaultStop} from './dist/stop-model.js'

const make=()=>drawStop(['Ana','Bia','Caio'].map(id=>({id,name:id,color:'#aa00ff'})),{...defaultStop,letters:['A']})
test('Sorteia todas as letras ativas antes de reiniciar o ciclo',()=>{
  const config={...defaultStop,letters:['A','B','C','D']}
  const players=make().players
  let used=[]
  for(let cycle=0;cycle<10;cycle++){
    const previous=used.at(-1)
    for(let i=0;i<4;i++){
      const r=drawStop(players,config,used)
      if(i===0) assert.notEqual(r.letter,previous)
      used=r.usedLetters
      assert.equal(used.length,i+1)
    }
    assert.deepEqual([...used].sort(),config.letters)
  }
  assert.equal(drawStop(players,{...config,letters:['A','B','Z']},used).letter,'Z')
  assert.equal(drawStop(players,{...config,letters:['A']},['A']).letter,'A')
})
test('Animal e Cor começam ativos e preservam categorias personalizadas antigas',()=>{
  const r=make()
  assert.deepEqual(r.categories.slice(-2),['Animal','Cor'])
  const categories=[...defaultStop.categories.slice(0,5),'animal','Filme']
  const old=drawStop(r.players,{...defaultStop,categories,enabled:['Filme']})
  assert.deepEqual(old.categories,['Cor','Filme'])
})
test('Sorteio oculta a letra e não consome o tempo da ficha',()=>{
  const r=make()
  assert.equal(defaultStop.letters.join(''),'ABCDEFGHIJLMNOPRSTUV')
  assert.equal(stopView(r,'Ana',r.starts-1801).letter,'')
  assert.equal(stopView(r,'Bia',r.starts-1800).letter,'A')
  assert.equal(phaseAt(r,r.starts-1).phase,'intro')
  assert.throws(()=>stopMove(r,'Ana',{id:r.id,action:'draft',answers:Array(7).fill('Arara')},r.starts-1))
  assert.equal(phaseAt(r,r.starts).deadline,r.starts+90000)
})
test('Tempos personalizados e reativação de letra',()=>{
  const config={...defaultStop,letters:['Q'],duration:30,minimum:4}
  const players=make().players
  for(const opt of [{minimum:30},{duration:0},{minimum:-1},{duration:1.5}]){
    assert.throws(()=>drawStop(players,{...config,...opt}))
  }
  const r=drawStop(players,config)
  for(const p of players){
    const v=stopView(r,p.id,r.starts)
    assert.equal(v.letter,'Q')
    assert.equal(v.unlocks,r.starts+4000)
    assert.equal(v.ends,r.starts+30000)
  }
  const m={id:r.id,action:'close',answers:Array(7).fill('')}
  assert.throws(()=>stopMove(r,'Ana',m,r.starts+3999))
  stopMove(r,'Ana',m,r.starts+4000)
  assert.equal(phaseAt(r,r.starts+30000).phase,'closed')
})
test('Maioria, empates e abstenções',()=>{
  assert.equal(award([],1),0)
  assert.equal(award([true,false],1),0)
  assert.equal(award([true,true,false],1),10)
  assert.equal(award([true,true,false],2),5)
})
test('A resposta única ignora o voto do autor e os espaços em branco ficam ocultos',()=>{
  const r=make()
  const t=r.starts+92500
  r.drafts={Ana:['Arroz'],Bia:['  ']}
  assert.equal(stopView(r,'Bia',t).groups.length,1)
  const vote=(id,valid)=>stopMove(r,id,{id:r.id,action:'confirm',index:0,votes:[valid]},t)
  assert.throws(()=>vote('Bia',10))
  vote('Ana',false)
  vote('Bia',true)
  vote('Caio',true)
  assert.equal(stopView(r,'Ana',t).groups[0].points,10)
  assert.deepEqual(stopView(r,'Ana',t+100000).totals[0],[10,0,0])
})
test('Todos podem avaliar uma resposta compartilhada por toda a sala',()=>{
  const r=make()
  const t=r.starts+92500
  for(const p of r.players) r.drafts[p.id]=['Água']
  for(const p of r.players) stopMove(r,p.id,{id:r.id,action:'confirm',index:0,votes:[true]},t)
  assert.equal(stopView(r,'Ana',t).groups[0].points,5)
})
test('Stop aos 10s, validade de todas as categorias, captura do rascunho e bloqueio',()=>{
  const r=make()
  const answers=['Ágata','Acre','Arroz','Anel','Amiga','Arara','Azul']
  const request={id:r.id,action:'stop',answers}
  const t=r.starts+10000
  assert.throws(()=>stopMove(r,'Ana',request,t-1))
  for(const invalid of ['A','a ','  ','Bia','A..','A9']){
    assert.throws(()=>stopMove(r,'Ana',{...request,answers:[...answers.slice(0,-1),invalid]},t))
  }
  stopMove(r,'Bia',{...request,action:'draft',answers:['Am',...Array(6).fill('')]},t-1)
  stopMove(r,'Ana',request,t)
  assert.equal(stopView(r,'Bia',t).reason,'Ana pediu STOP!')
  assert.throws(()=>stopMove(r,'Bia',{...request,action:'draft'},t+1))
  stopMove(r,'Bia',{...request,action:'seal',answers:['Amand',...Array(6).fill('')]},t+120)
  assert.throws(()=>stopMove(r,'Bia',{...request,action:'seal'},t+121))
  const first=stopView(r,'Caio',t+2500)
  assert.equal(first.groups[1].text,'Amand')
  assert.equal(first.groups.length,2)
  assert.equal(first.deadline,t+12500)
  assert.equal(phaseAt(r,t+12500).phase,'points')
  assert.equal(phaseAt(r,t+16500).index,1)
  assert.equal(phaseAt(r,t+100500).phase,'final')
})
test('Tempo esgotado sem votos ou respostas completas',()=>{
  const r=make()
  const t=r.starts+90000
  assert.equal(phaseAt(r,t-1).phase,'write')
  assert.equal(stopView(r,'Ana',t).reason,'Tempo esgotado!')
  assert.throws(()=>stopMove(r,'Ana',{id:r.id,action:'stop',answers:Array(7).fill('Arara')},t))
  assert.deepEqual(stopView(r,'Bia',t+12500).groups,[])
  assert.deepEqual(stopView(r,'Ana',t+100500).totals,Array(7).fill([0,0,0]))
})
