import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {io} from 'socket.io-client'

const base=process.env.TEST_URL || 'http://127.0.0.1:3000'
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function waitFor(fn) {
  for(let i=0;i<300;i++){
    if(fn()) return
    await delay(20)
  }
  assert.fail(String(fn))
}

test('Alfabeto: versões, concorrência entre servidores, revisão e relógio',{timeout:105000},async t=>{
  const clients=[]
  for(const url of [base,process.env.SECOND_URL||base,base]) {
    const s=io(url,{path:'/api/socket-io',addTrailingSlash:false,transports:['websocket'],forceNew:true})
    clients.push(s)
    t.after(()=>s.close())
    s.on('room:match',m=>{s.match=m})
    s.on('alphabet:board',r=>{s.board=r})
    s.room=(action,data)=>s.timeout(6000).emitWithAck('room',action,data)
    s.sendAction=(action,data)=>s.timeout(5000).emitWithAck('alphabet:action',{id:s.board.id,action,...data})
    s.word=word=>s.sendAction('word',{word})
    await once(s,'connect')
  }
  const [a,b,c]=clients
  const profile={color:'#12bbff',name:'Sol'}
  const {code}=await a.room('create',profile)
  await b.room('join',{...profile,name:'Lua',code})
  await c.room('join',{...profile,name:'Céu',code})
  const game='alfabeto'
  assert.ok((await b.room('select',{game,variant:'theme-letter'})).error)
  assert.ok((await a.room('select',{game,variant:'nada'})).error)
  for(const variant of ['theme','theme-letter']){
    assert.deepEqual(await a.room('select',{game,variant}),{})
    await waitFor(()=>clients.every(s=>s.match?.variant===variant))
    assert.deepEqual(await a.room('start',{game}),{})
    await waitFor(()=>clients.every(s=>s.board))
    const round=a.board
    assert.equal(round.ends-round.starts,60000)
    assert.ok((await a.word('Antes')).error)
    await delay(round.starts-Date.now()+80)
    if (variant==='theme') {
      assert.ok(round.theme && !round.letter)
      const start=Date.now()
      const responses=await Promise.all([a.word('Águia'),b.word('Arara')])
      assert.equal(responses.filter(x=>!x.error).length,1)
      await waitFor(()=>clients.every(s=>s.board.entries.A))
      console.log('Disputa e sincronização em três clientes (ms)',Date.now()-start)
      const entry=a.board.entries.A.id
      const removed=a.board.entries.A.word
      assert.deepEqual(await c.sendAction('challenge',{entry}),{})
      assert.ok((await c.sendAction('vote',{entry,valid:false})).error)
      const other=responses[0].error?a:b
      assert.deepEqual(await other.sendAction('vote',{entry,valid:false}),{})
      await waitFor(()=>clients.every(s=>!s.board.entries.A))
      assert.ok((await c.word(removed.toUpperCase().replace('Á','A'))).error)
      assert.deepEqual(await a.word('Anta'),{})
      assert.deepEqual(await a.word('Baleia'),{})
      await waitFor(()=>b.board.entries.B)
      const second=b.board.entries.B.id
      assert.deepEqual(await b.sendAction('challenge',{entry:second}),{})
      assert.ok((await a.sendAction('vote',{entry:second,valid:true})).error)
      assert.deepEqual(await b.sendAction('challenge',{entry:b.board.entries.A.id}),{})
      await waitFor(()=>clients.every(s=>s.board.challenges.length===2))
      assert.deepEqual(await c.sendAction('vote',{entry:second,valid:true}),{})
      await waitFor(()=>clients.every(s=>s.board.entries.B?.reviewed && s.board.challenges.length===1))
    } else {
      assert.ok(round.letter && round.theme)
      const l=round.letter
      assert.ok((await a.word(l==='A'?'Bola':'Anta')).error)
      assert.deepEqual(await a.word(l+'ábaco'),{})
      assert.ok((await b.word(l+'ABACO')).error)
      assert.deepEqual(await b.word(l+'uva'),{})
      await waitFor(()=>clients.every(s=>Object.keys(s.board.entries).length===2))
      assert.ok((await a.room('play',{action:'again',id:round.id})).error)
      await delay(round.ends-Date.now()+100)
      assert.ok((await b.word(l+'tarde')).error)
      assert.ok((await a.room('play',{action:'again',id:round.id})).error)
      const [first,last]=Object.values(a.board.entries).sort((x,y)=>x.seq-y.seq)
      const vote=(s,e,valid)=>s.sendAction('review',{entry:e.id,valid})
      assert.ok((await vote(a,first,true)).error)
      assert.ok((await vote(c,last,true)).error)
      assert.deepEqual(await vote(b,first,true),{})
      assert.ok((await vote(b,first,false)).error)
      assert.deepEqual(await vote(c,first,true),{})
      await delay(2100)
      assert.deepEqual(await vote(a,last,true),{})
      assert.deepEqual(await vote(c,last,false),{})
      await waitFor(()=>clients.every(s=>s.board.reviews?.[last.id]?.closed))
      await delay(2100)
      assert.deepEqual(await a.room('play',{action:'again',id:round.id}),{})
      await waitFor(()=>clients.every(s=>s.board?.id!==round.id && s.board?.letter))
      assert.notEqual(a.board.letter,l)
    }
    assert.deepEqual(await a.room('finish'),{})
    await waitFor(()=>clients.every(s=>s.board===null))
  }
  for(const s of clients) await s.room('leave')
})
