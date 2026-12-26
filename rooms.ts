import {startChain,checkLives,chainWord,tickChain,type Chain} from './corrente.js'
import { randomInt, randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { Server, Socket } from 'socket.io'
import { changeMatch, games, type Command, type Match, type Recommendation } from './games.js'
import { expirePairs, draw, interrupted, Invalid, move, view, type Move, type Round } from './impostor.js'
import { sharedPhone } from './shared-phone.js'
import {appendChat,outcome,type ChatMessage} from './chat.js'
import { cardMove, checkSize, deal, tableView, tick, type Cards } from './ultima.js'
import { defaults, type DealSettings } from './ultima-model.js'
import { words } from './words.js'
import { drawAlphabet, submit } from './alphabet.js'
import { reviewAt, type Alphabet, type AlphabetAction } from './alphabet-model.js'
import { defaultStop, type StopAction, type StopSettings } from './stop-model.js'
import { drawStop, phaseAt, settings, stopView, updateStop, type StopRound } from './stop.js'

type Member = { code: string; token: string }
type Player = Member & { name: string; color: string; id:string; removed:boolean; recommendation?:Recommendation }
const present = "(seen > now() - interval '45 seconds' OR coalesce(invite_until > now(),false))"
const active = 'NOT removed AND '+present
const order = 'promoted DESC, joined, token'
const missing = 'Sala não encontrada. Confira o código.'
type State = Match & { round:Round|Alphabet|StopRound|Cards|Chain|null; stop_letters?:string[] }
function isChain(r:State['round']):r is Chain { return !!r && 'kind' in r && r.kind==='corrente' }
function isCards(r:State['round']):r is Cards { return !!r && 'kind' in r && r.kind==='ultima' }
function isStop(r:State['round']):r is StopRound { return !!r && 'kind' in r && r.kind==='stop' }
function isAlphabet(r:State['round']):r is Alphabet { return !!r && 'kind' in r && r.kind==='alfabeto' }

export function attachRooms(io: Server, pool: pg.Pool, catalog = games, generateCode=()=>String(randomInt(1000000)).padStart(6,'0')) {
  const members = new Map<Socket, Member>()
  let schema: Promise<void> | undefined
  let timer: NodeJS.Timeout | undefined
  let quick: NodeJS.Timeout | undefined
  let polling=false
  let syncing = false
  // A consulta sem parâmetros roda em uma única transação implícita do PostgreSQL.
  const setup = () => schema ??= pool.query(`
    SELECT pg_advisory_xact_lock(9318234);
    CREATE SCHEMA IF NOT EXISTS app_jogos;
    CREATE TABLE IF NOT EXISTS app_jogos.players (
      token uuid PRIMARY KEY, code char(6) NOT NULL, name text NOT NULL,
      color char(7) NOT NULL, joined timestamptz DEFAULT now(), seen timestamptz DEFAULT now()
    );
    ALTER TABLE app_jogos.players
      ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
      ADD COLUMN IF NOT EXISTS promoted boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS invite_until timestamptz,
      ADD COLUMN IF NOT EXISTS recommendation jsonb,
      ADD COLUMN IF NOT EXISTS removed boolean NOT NULL DEFAULT false;
    CREATE INDEX IF NOT EXISTS players_code ON app_jogos.players(code);
    CREATE TABLE IF NOT EXISTS app_jogos.matches (
      code char(6) PRIMARY KEY, game text, started boolean NOT NULL DEFAULT false
    );
    ALTER TABLE app_jogos.matches ADD COLUMN IF NOT EXISTS round jsonb, ADD COLUMN IF NOT EXISTS variant text,
      ADD COLUMN IF NOT EXISTS lives integer NOT NULL DEFAULT 1, ADD COLUMN IF NOT EXISTS settings jsonb, ADD COLUMN IF NOT EXISTS deal jsonb,
      ADD COLUMN IF NOT EXISTS stop_letters text[] NOT NULL DEFAULT '{}',
      ADD COLUMN IF NOT EXISTS chat jsonb NOT NULL DEFAULT '[]', ADD COLUMN IF NOT EXISTS chat_seq integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS chat_result text;
    CREATE TABLE IF NOT EXISTS app_jogos.words (word text PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS app_jogos.shared_phone (
      id uuid PRIMARY KEY, state jsonb NOT NULL, updated timestamptz NOT NULL DEFAULT now()
    );
    DELETE FROM app_jogos.shared_phone WHERE updated < now() - interval '1 day';
    DELETE FROM app_jogos.players WHERE seen < now() - interval '1 hour';
    DELETE FROM app_jogos.matches m WHERE NOT EXISTS
      (SELECT 1 FROM app_jogos.players p WHERE p.code=m.code)
  `).then(async()=>{
    await pool.query(`INSERT INTO app_jogos.words(word)
      SELECT unnest($1::text[]) WHERE NOT EXISTS(SELECT 1 FROM app_jogos.words)
      ON CONFLICT DO NOTHING`,[words])
  }).catch(error=>{ schema = undefined; throw error })

  async function enter(action: string, data: Partial<Player>): Promise<Member> {
    await setup()
    if (action === 'resume') {
      if (typeof data.token !== 'string' || !/^[a-f0-9-]{36}$/.test(data.token)) throw new Invalid(missing)
      const result = await pool.query(`UPDATE app_jogos.players SET seen=now(),invite_until=NULL
        WHERE token=$1 AND ${active} RETURNING code, token`, [data.token])
      if (!result.rowCount) throw new Invalid('Sua sessão expirou. Entre novamente.')
      return result.rows[0]
    }
    const name = typeof data.name === 'string' ? data.name.trim() : ''
    if (!name || name.length > 20 || typeof data.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(data.color))
      throw new Invalid('Confira seu nome e sua cor.')
    const creating = action === 'create'
    if (!creating && (action !== 'join' || typeof data.code !== 'string' || !/^\d{6}$/.test(data.code)))
      throw new Invalid('Digite os seis números da sala.')
    const db = await pool.connect()
    try {
      await db.query('BEGIN')
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = creating ? generateCode() : data.code!
        // Serializa criação e entrada pelo mesmo código, inclusive em instâncias diferentes.
        await db.query('SELECT pg_advisory_xact_lock(7821, $1::int)', [code])
        const exists = await db.query(`SELECT 1 FROM app_jogos.players WHERE code=$1 AND ${active} LIMIT 1`,[code])
        if (creating && exists.rowCount) continue
        if (!creating && !exists.rowCount) throw new Invalid(missing)
        if (creating) {
          await db.query('DELETE FROM app_jogos.players WHERE code=$1',[code])
          await db.query(`INSERT INTO app_jogos.matches(code) VALUES($1)
            ON CONFLICT (code) DO UPDATE SET game=NULL, variant=NULL, started=false, round=NULL, settings=NULL, deal=NULL,lives=1,
              chat='[]',chat_seq=0,chat_result=NULL,stop_letters='{}'`,[code])
        } else {
          const match = await db.query('SELECT started FROM app_jogos.matches WHERE code=$1',[code])
          if (match.rows[0]?.started) throw new Invalid('A partida já começou.')
        }
        const token = randomUUID()
        await db.query(`INSERT INTO app_jogos.players(token,code,name,color,joined)
          VALUES($1,$2,$3,$4,clock_timestamp())`,[token,code,name,data.color])
        await appendChat(db,code,{event:'join',text:name+' entrou na sala'})
        await db.query('COMMIT')
        return { code, token }
      }
      throw Error('codes')
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    } finally { db.release() }
  }

  async function chatAction(member:Member,action:'leave'|'send'|'expire',input?:{text?:string;reply?:number}){
    const {code,token}=member
    const db=await pool.connect()
    try{
      await db.query('BEGIN')
      await db.query('SELECT pg_advisory_xact_lock(7821, $1::int)',[code])
      if(action==='send'){
        const text=typeof input?.text==='string'?input.text.trim():''
        if(!text||text.length>500) throw new Invalid('Escreva uma mensagem de até 500 caracteres.')
        const {rows}=await db.query(`SELECT id,name FROM app_jogos.players WHERE token=$1 AND code=$2 AND ${active}`,[token,code])
        if(!rows.length) throw new Invalid(missing)
        const reply=input?.reply
        if(reply!==undefined){
          const result=await db.query('SELECT chat FROM app_jogos.matches WHERE code=$1 FOR UPDATE',[code])
          if(!result.rows[0].chat.some((m:ChatMessage)=>m.id===reply)) throw new Invalid('A mensagem original saiu do histórico.')
        }
        await appendChat(db,code,{text,author:rows[0].id,name:rows[0].name,reply})
      }else{
        const result=await db.query(`DELETE FROM app_jogos.players WHERE token=$1 AND code=$2
          AND ($3::boolean=false OR NOT ${present}) RETURNING name,removed`,[token,code,action==='expire'])
        const player=result.rows[0]
        if(player&&!player.removed) await appendChat(db,code,{event:'leave',text:player.name+' saiu da sala'})
      }
      await db.query('COMMIT')
    }catch(error){
      await db.query('ROLLBACK')
      throw error
    }finally{db.release()}
  }

  async function control(member:Member, action:Command|'play'|'kick'|'transfer'|'configure'|'recommend', game:unknown, input:Move & {target?:string;variant?:string;settings:StopSettings|DealSettings|{lives:number}}) {
    const db = await pool.connect()
    const {code,token} = member
    try {
      await db.query('BEGIN')
      await db.query('SELECT pg_advisory_xact_lock(7821, $1::int)',[code])
      const { rows } = await db.query(`SELECT id,token,name,color FROM app_jogos.players
        WHERE code=$1 AND ${active} ORDER BY ${order} FOR UPDATE`,[code])
      const leader = rows[0]?.token===token
      if (!rows.some(p=>p.token===token)) throw new Invalid(missing)
      const result = await db.query<State>('SELECT game,variant,started,round,settings,deal,lives,stop_letters FROM app_jogos.matches WHERE code=$1 FOR UPDATE',[code])
      const state:State = result.rows[0] ?? {game:null,started:false,round:null}
      if(action==='recommend'){
        if(state.started) throw new Invalid('A partida já começou.')
        const variant=input?.variant
        if(game!==undefined){
          const choice=changeMatch(state,'select',game,rows.length,catalog,variant)
          if(typeof choice==='string') throw new Invalid(choice)
        }
        await db.query('UPDATE app_jogos.players SET recommendation=$1 WHERE token=$2',
          [game===undefined?null:{game,variant:variant??undefined},token])
        await db.query('COMMIT')
        return
      }
      if(action==='configure') {
        if(!leader) throw new Invalid('Só o líder pode configurar a partida.')
        if(!state.started && state.game==='corrente'){
          const lives=checkLives((input.settings as {lives:number})?.lives)
          await db.query('UPDATE app_jogos.matches SET lives=$2 WHERE code=$1',[code,lives])
          await db.query('COMMIT')
          return {lives}
        }
        if(!state.started && state.game==='ultima'){
          const config=checkSize(input?.settings as DealSettings,Math.max(2,rows.length))
          await db.query('UPDATE app_jogos.matches SET deal=$2 WHERE code=$1',[code,config])
          await db.query('COMMIT')
          return config
        }
        if(state.started || state.game!=='stop') throw new Invalid('Configuração indisponível.')
        const config=settings(input.settings as StopSettings)
        await db.query('UPDATE app_jogos.matches SET settings=$2 WHERE code=$1',[code,config])
        await db.query('COMMIT')
        return config
      }
      if (action==='kick' || action==='transfer') {
        if (!leader) throw new Invalid('Só o líder pode gerenciar a sala.')
        if (state.started) throw new Invalid('A partida já começou.')
        const target = rows.find(p=>p.id===input?.target)
        if (!target || target.token===token) throw new Invalid('Escolha outro jogador da sala.')
        if (action==='kick') {
          await db.query('UPDATE app_jogos.players SET removed=true WHERE token=$1',[target.token])
          await appendChat(db,code,{event:'leave',text:target.name+' saiu da sala'})
        } else {
          await db.query('UPDATE app_jogos.players SET promoted=(token=$1) WHERE code=$2 AND NOT removed',
            [target.token,code])
        }
        await db.query('COMMIT')
        return
      }
      let next:Match = state
      let round = state.round
      if(round && (action==='finish'||input?.action==='again')){
        const text=outcome(round,Date.now())
        if(text) await appendChat(db,code,{event:'result',text},round.id)
      }
      if (action==='play') {
        if (!round || !input || round.id!==input.id) throw new Invalid('Partida encerrada.')
        if(isChain(round)){
          if(leader && input.action==='again' && round.finished && Date.now()>=round.starts) round=await startChain(rows,state.lives)
          else if(input.action==='word') await chainWord(round,rows.find(p=>p.token===token).id,input.poll,input.value)
          else throw new Invalid('Ação indisponível.')
        } else if(isCards(round)){
          if(leader && input.action==='again' && round.phase==='final') round=deal(rows,state.deal??defaults)
          else cardMove(round,rows.find(p=>p.token===token).id,leader,input.action,input.value,input.poll)
        } else if (isStop(round)) {
          if(!leader || input.action!=='again' || phaseAt(round,Date.now()).phase!=='final')
            throw new Invalid('Aguarde o placar final.')
          round=drawStop(rows,state.settings??defaultStop,round.usedLetters??[round.letter])
        } else if (isAlphabet(round)) {
          const now=Date.now()
          if (!leader || input.action!=='again' || now<round.ends || reviewAt(round,now)) throw new Invalid('Aguarde o fim da rodada.')
          round=drawAlphabet(rows,state.variant,round)
        } else {
          const actor = round.people.findIndex(p=>p.token===token)
          const cancelled = interrupted(round,rows.map(p=>p.token))
          if (input.action==='again' && leader && (round.phase==='result'||cancelled)) {
            round=await draw(db,rows,round)
          } else {
            if (cancelled || actor<0) throw new Invalid('Um jogador saiu da partida.')
            move(round,input,actor,leader,false)
          }
        }
      } else {
        if (!leader) throw new Invalid('Só o líder pode controlar a partida.')
        const changed = changeMatch(state,action,game,rows.length,catalog,input?.variant)
        if (typeof changed==='string') throw new Invalid(changed)
        next=changed
        round=!next.started ? null : next.game==='corrente'?await startChain(rows,state.lives): next.game==='ultima'?deal(rows,state.deal??defaults):next.game==='stop'?drawStop(rows,state.settings??defaultStop,state.stop_letters):
          next.game==='alfabeto' ? drawAlphabet(rows,next.variant) :
          next.game==='impostor' ? await draw(db,rows,undefined,next.variant) : null
      }
      await db.query(`INSERT INTO app_jogos.matches(code,game,started,round,variant) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT (code) DO UPDATE SET game=excluded.game, started=excluded.started, round=excluded.round, variant=excluded.variant`,[code,next.game,next.started,round,next.variant])
      if(action==='finish') await db.query(`UPDATE app_jogos.players SET recommendation=NULL
        WHERE code=$1 AND recommendation->>'game'=$2`,[code,state.game])
      if(round && round.id!==state.round?.id){
        if(isStop(round)) await db.query('UPDATE app_jogos.matches SET stop_letters=$2 WHERE code=$1',[code,round.usedLetters])
        const name=catalog.find(g=>g.id===next.game)?.name??next.game
        await appendChat(db,code,{event:'start',text:'Começou a partida de '+name+(next.variant==='pairs'?' · Duplas':'')})
      }
      await db.query('COMMIT')
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    } finally { db.release() }
  }

  function pushChain(socket:Socket,r:Chain){
    if(socket.data.chain!==r.id || socket.data.chainRev>=r.rev) return
    socket.data.chainRev=r.rev
    socket.emit('chain:view',r,Date.now())
  }

  function pushCards(socket:Socket,r:Cards) {
    if(socket.data.cards!==r.id || socket.data.cardsRev>=r.rev) return
    socket.data.cardsRev=r.rev
    socket.data.until=r.phase==='final'?0:Date.now()+5000
    socket.emit('cards:view',tableView(r,socket.data.playerId),Date.now())
  }

  function pushBoard(socket:Socket,r:Alphabet) {
    if (socket.data.board===r.id && socket.data.version>=r.version) return
    socket.data.board=r.id
    socket.data.version=r.version
    socket.data.until=r.ends+2000+Object.keys(r.entries).length*12000
    socket.emit('alphabet:board',r,Date.now())
  }

  function pushStop(socket:Socket,r:StopRound) {
    if(socket.data.stopId!==r.id || socket.data.stopRevision>r.revision) return
    const now=Date.now()
    const personal=stopView(r,socket.data.playerId,now)
    const signature=JSON.stringify(personal)
    socket.data.stopRevision=r.revision
    socket.data.until=personal.phase==='final'?0:now+4000
    if(socket.data.stopLast===signature) return
    socket.data.stopLast=signature
    socket.emit('stop:view',personal,now)
  }

  // Uma leitura por instância, só para as salas em jogo. As conexões na
  // instância que recebeu a palavra são notificadas diretamente após o commit.
  async function pollBoards() {
    if (polling) return
    const codes=new Set<string>()
    for (const [s,m] of members) if (s.data.until>Date.now()) codes.add(m.code)
    if (!codes.size) {
      clearInterval(quick)
      quick=undefined
      return
    }
    polling=true
    try {
      const {rows}=await pool.query(`SELECT code,round FROM app_jogos.matches
        WHERE code=ANY($1::char(6)[]) AND game IN ('alfabeto','stop','ultima','corrente') AND started`,[[...codes]])
      for(const row of rows){
        if(isChain(row.round) && !await tickChain(pool,row.code,row.round)) row.round=null
        if(isCards(row.round) && !await tick(pool,row.code,row.round)) row.round=null
      }
      for (const [s,m] of members) {
        const r=rows.find(row=>row.code===m.code)?.round
        if(isChain(r) && s.data.chain===r.id){
          if(!r.finished) s.data.until=Date.now()+5000
          pushChain(s,r)
        } else if (isCards(r) && s.data.cards===r.id) {
          if(r.phase!=='final') s.data.until=Date.now()+5000
          pushCards(s,r)
        } else if (isStop(r) && s.data.stopId===r.id) pushStop(s,r)
        else if (isAlphabet(r) && s.data.board===r.id) pushBoard(s,r)
        else if (r && s.data.waiting) void sync()
      }
    } catch { console.error('Falha ao atualizar partidas') }
    finally { polling=false }
  }

  async function sync() {
    if (syncing || !members.size) return
    syncing = true
    try {
      const list = [...members.values()]
      await pool.query(`UPDATE app_jogos.players SET seen=now()
        WHERE token=ANY($1::uuid[]) AND ${active}
        AND seen < now() - interval '8 seconds'`, [list.map(p=>p.token)])
      const codes=[...new Set(list.map(p=>p.code))]
      const expired=await pool.query<Member>(`SELECT code,token FROM app_jogos.players
        WHERE code=ANY($1::char(6)[]) AND NOT removed AND NOT ${present}`,[codes])
      for(const member of expired.rows) await chatAction(member,'expire')
      const { rows } = await pool.query<Player & State & {chat_result:string|null;chat_seq:number}>(`SELECT code,id,token,name,color,removed,recommendation,game,variant,round,settings,deal,lives,chat_result,chat_seq,coalesce(started,false) AS started
        FROM app_jogos.players LEFT JOIN app_jogos.matches USING(code)
        WHERE (code=ANY($1::char(6)[]) AND ${active}) OR (removed AND token=ANY($2::uuid[]))
        ORDER BY ${order}`, [codes,list.map(p=>p.token)])
      const changedChats=new Set<string>()
      for(const [socket,member] of members){
        const row=rows.find(p=>p.token===member.token && !p.removed)
        if(row && socket.data.chatSeq!==row.chat_seq) changedChats.add(member.code)
      }
      for(const code of codes){
        const state=rows.find(p=>p.code===code && !p.removed)
        if(!state?.round || state.chat_result===state.round.id) continue
        const r=state.round
        if(isChain(r)){
          const ids=new Set(rows.filter(p=>p.code===code&&!p.removed).map(p=>p.id))
          const next=structuredClone(r)
          if(await tickChain(pool,code,next,ids) && r.rev!==next.rev){
            for(const p of rows) if(p.code===code) p.round=next
          }
        }
        if(!('kind' in r) && r.pairs && r.deadline && Date.now()>=r.deadline){
          const tokens=rows.filter(p=>p.code===code&&!p.removed).map(p=>p.token)
          if(!interrupted(r,tokens)){
            const next=structuredClone(r)
            expirePairs(next)
            // Só avança se nenhuma outra instância mudou a rodada ou recebeu um voto.
            const updated=await pool.query('UPDATE app_jogos.matches SET round=$1 WHERE code=$2 AND round=$3::jsonb',[next,code,r])
            if(updated.rowCount) for(const p of rows) if(p.code===code) p.round=next
          }
        }
        const text=outcome(state.round,Date.now())
        if(text){
          await appendChat(pool,code,{event:'result',text},state.round.id)
          changedChats.add(code)
        }
      }
      const chats=changedChats.size?await pool.query<{code:string;chat:ChatMessage[];chat_seq:number}>(
        'SELECT code,chat,chat_seq FROM app_jogos.matches WHERE code=ANY($1::char(6)[])',[[...changedChats]]):undefined
      const checked=new Map<string,Cards>()
      for (const [socket, member] of members) {
        if (!list.includes(member)) continue
        const players = rows.filter(p=>p.code===member.code && !p.removed)
        if (!players.some(p=>p.token===member.token)) {
          remove(socket)
          socket.emit('room:expired',rows.some(p=>p.token===member.token && p.removed)?'removed':'expired')
          continue
        }
        const roster = players.map(({id,name,color,token,recommendation},i)=>({id,name,color,me:token===member.token,leader:i===0,recommendation:recommendation??undefined}))
        const chat=chats?.rows.find(c=>c.code===member.code)
        if(chat && socket.data.chatSeq!==chat.chat_seq){
          socket.data.chatSeq=chat.chat_seq
          socket.emit('room:chat',{code:member.code,messages:chat.chat})
        }
        const {game,variant,started,round} = players[0]
        const chain=isChain(round)?round:null
        const lives=game==='corrente'?players[0].lives:undefined
        const board=isAlphabet(round)?round:null
        const stop=isStop(round)?round:null
        const config=game==='stop'?settings(players[0].settings??defaultStop):undefined
        if(isCards(round) && !checked.has(member.code)){
          if(!await tick(pool,member.code,round,new Set(roster.map(p=>p.id)))) continue
          checked.set(member.code,round)
        }
        const cards=checked.get(member.code)
        const initial=game==='ultima'?players[0].deal??defaults:undefined
        const personal = round && !isChain(round) && !isCards(round) && !isAlphabet(round) && !isStop(round) ? view(round,round.people.findIndex(p=>p.token===member.token),
          false,interrupted(round,players.map(p=>p.token))) : null
        const signature = JSON.stringify([roster,game,variant,started,personal,board?.id,config,stop?.id,cards?.id,initial,lives,chain?.id])
        if (socket.data.last !== signature) {
          socket.data.last = signature
          socket.emit('room:players', roster)
          socket.emit('room:match', {game,started,...(variant?{variant}:{}),settings:config,deal:initial,lives})
          socket.emit('room:round', personal,Date.now())
          socket.data.waiting=(game==='corrente'||game==='alfabeto'||game==='stop'||game==='ultima') && !started
          if(socket.data.chain!==chain?.id){
            socket.data.chain=chain?.id
            socket.data.chainRev=-1
            if(!chain) socket.emit('chain:view',null,Date.now())
          }
          if(socket.data.cards!==cards?.id){
            socket.data.cards=cards?.id
            socket.data.cardsRev=-1
            if(!cards) socket.emit('cards:view',null,Date.now())
          }
          socket.data.playerId=roster.find(p=>p.me)?.id
          if(socket.data.stopId!==stop?.id) {
            socket.data.stopId=stop?.id
            socket.data.stopLast=undefined
            socket.data.stopRevision=-1
            if(!stop) socket.emit('stop:view',null,Date.now())
          }
          if(!board) {
            socket.data.board=undefined
            socket.data.until=socket.data.waiting?Date.now()+30000:0
            socket.emit('alphabet:board',null,Date.now())
          }
        }
        if(chain){
          if(!chain.finished) socket.data.until=Date.now()+5000
          pushChain(socket,chain)
        }
        if(cards){
          if(cards.phase!=='final') socket.data.until=Date.now()+5000
          pushCards(socket,cards)
        }
        if(board) pushBoard(socket,board)
        if(stop) pushStop(socket,stop)
        if(socket.data.until>Date.now()) quick ??= setInterval(pollBoards,180)
      }
    } catch { console.error('Erro ao atualizar salas') }
    finally { syncing = false }
  }

  function remove(socket: Socket) {
    members.delete(socket)
    socket.data.chatSeq=undefined
    socket.data.last = undefined
    socket.data.chain=undefined
    socket.data.cards=undefined
    socket.data.board=undefined
    socket.data.stopId=undefined
    socket.data.until=0
    if (!members.size) {
      clearInterval(timer)
      timer = undefined
      clearInterval(quick)
      quick=undefined
    }
  }
  io.on('connection', socket=>{
    socket.on('room:invite',async ack=>{
      if(typeof ack!=='function') return
      const member=members.get(socket)
      if(!member) return ack(false)
      try{
        const result=await pool.query(`UPDATE app_jogos.players SET invite_until=now()+interval '5 minutes'
          WHERE token=$1 AND code=$2 AND ${active}
          AND EXISTS (SELECT 1 FROM app_jogos.matches WHERE code=$2 AND NOT started)`,[member.token,member.code])
        ack(result.rowCount===1)
      }catch{ack(false)}
    })
    socket.on('chat:send',async(input,ack)=>{
      if(typeof ack!=='function') return
      const member=members.get(socket)
      if(!member) return ack({error:missing})
      if(socket.data.chatBusy) return ack({error:'Aguarde o envio anterior.'})
      socket.data.chatBusy=true
      try{
        await chatAction(member,'send',input)
        ack({})
        void sync()
      }catch(error){
        ack({error:error instanceof Invalid?error.message:'Não foi possível enviar a mensagem.'})
      }finally{socket.data.chatBusy=false}
    })
    socket.on('disconnect',reason=>{
      const member=members.get(socket)
      remove(socket)
      if(!member || reason!=='client namespace disconnect') return
      if([...members.values()].some(m=>m.token===member.token)) return
      // Mantém 12 s para recarregar a aba. A reserva de convite continua válida.
      void pool.query(`UPDATE app_jogos.players SET seen=least(seen,now()-interval '33 seconds')
        WHERE token=$1 AND NOT removed`,[member.token]).catch(()=>console.error('Falha ao atualizar presença'))
    })
    socket.on('alphabet:time',ack=>{if(typeof ack==='function') ack(Date.now())})
    socket.on('stop:move',async(input:StopAction,ack)=>{
      if(typeof ack!=='function') return
      const current=members.get(socket)
      if(!current || !input?.id || input.id!==socket.data.stopId) return ack({error:'Partida indisponível.'})
      if(socket.data.writing) return ack({error:'Aguarde o envio.'})
      socket.data.writing=true
      try {
        const r=await updateStop(pool,current.code,current.token,input)
        for(const [s,m] of members) if(m.code===current.code) pushStop(s,r)
        ack({})
      } catch(error) {
        ack({error:error instanceof Invalid?error.message:'Falha ao enviar. Tente novamente.'})
      } finally { socket.data.writing=false }
    })
    socket.on('alphabet:action',async (input:AlphabetAction,ack)=>{
      if(typeof ack!=='function') return
      const current=members.get(socket)
      if (!current || socket.data.board!==input?.id) return ack({error:'Partida indisponível.'})
      if ((socket.data.inflight??0)>=4) return ack({error:'Aguarde um instante.'})
      socket.data.inflight=(socket.data.inflight??0)+1
      try {
        const r=await submit(pool,current.code,current.token,input)
        for(const [s,m] of members) if(m.code===current.code && s.data.board===r.id) pushBoard(s,r)
        ack({})
      } catch(error) {
        if(!(error instanceof Invalid)) console.error('Erro no Alfabeto',(error as NodeJS.ErrnoException).code)
        ack({error:error instanceof Invalid?error.message:'Não foi possível enviar.'})
      } finally { socket.data.inflight-- }
    })
    socket.on('room', async (action, data, ack)=>{
      if (typeof ack !== 'function') return
      if (socket.data.busy || (['join','create'].includes(action) && Date.now() < socket.data.next))
        return ack({error:'Aguarde um instante e tente novamente.'})
      socket.data.busy = true
      socket.data.next = Date.now()+300
      try {
        const current = members.get(socket)
        if (action==='phone') {
          await setup()
          ack(await sharedPhone(pool,data))
          return
        } else if (['select','start','finish','play','kick','transfer','configure','recommend'].includes(action)) {
          if (!current) throw new Invalid(missing)
          const config=await control(current,action,data?.game,data)
          ack(config?{settings:config}:{})
        } else if (action === 'leave') {
          if (current) await chatAction(current,'leave')
          remove(socket)
          ack({})
        } else {
          const member = current ?? await enter(action,data ?? {})
          if (!socket.connected) return
          members.set(socket,member)
          timer ??= setInterval(sync, 2000)
          ack(member)
        }
        void sync()
      } catch (error) {
        if (!(error instanceof Invalid)) console.error('Erro de sala', (error as NodeJS.ErrnoException).code)
        ack({error:error instanceof Invalid ? error.message : 'Não foi possível acessar a sala. Tente novamente.',
             expired:action==='resume' && error instanceof Invalid})
      } finally { socket.data.busy = false }
    })
  })
}
