import test from 'node:test'
import assert from 'node:assert/strict'
import {decide,drawAlphabet} from './dist/alphabet.js'
import {reviewAt,standings} from './dist/alphabet-model.js'

function make(n){
  const r=drawAlphabet(['a','b','c','d','e'].slice(0,n).map(id=>({id})))
  r.entries.A={word:'Anta',player:'a',id:'x',seq:1}
  return r
}

test('A contestação de uma dupla já libera a letra',()=>{
  const r=make(2)
  decide(r,'b',{action:'challenge',entry:'x'},r.starts)
  assert.deepEqual(r.entries,{})
  assert.equal(reviewAt(r,r.ends),undefined)
})

test('Os votos acumulam e o empate mantém o ponto',()=>{
  const r=make(5)
  decide(r,'b',{action:'challenge',entry:'x'},r.starts)
  decide(r,'c',{action:'vote',entry:'x',valid:false},r.starts+12000)
  const vote=id=>decide(r,id,{action:'review',entry:'x',valid:true},r.ends+100)
  assert.throws(()=>vote('b'))
  vote('d')
  assert.equal(standings(r,true)[0].points,0)
  vote('e')
  assert.equal(standings(r,true)[0].points,1)
  assert.equal(reviewAt(r,r.ends+100).result,true)
  assert.equal(reviewAt(r,r.ends+2100),undefined)
})

test('Maioria contra retira o ponto ao esgotar o prazo',()=>{
  const r=make(4)
  decide(r,'b',{action:'review',entry:'x',valid:false},r.ends)
  decide(r,'c',{action:'review',entry:'x',valid:false},r.ends)
  assert.equal(reviewAt(r,r.ends+10000).result,true)
  assert.equal(standings(r,true)[0].points,0)
})
