export const letters = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
export type Contestant = {id:string; name:string; color:string}
export type Entry = {id:string; word:string; player:string; seq:number; reviewed?:boolean}
type Review = {voters:string[];yes:number;closed?:number}
export type Alphabet = {
  kind:'alfabeto'; id:string; theme:string; letter?:string; starts:number; ends:number
  players:Contestant[]; entries:Record<string,Entry>; version:number
  reviews?:Record<string,Review>
  notice?:{text:string;at:number}
  challenges?:string[]
}
export type AlphabetAction = { id:string; action:'word'|'challenge'|'vote'|'review'; word?:string; entry?:string; valid?:boolean }

export function normalize(text:string) {
  return text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
}
export function initial(text:string) { return normalize(text)[0] }

export function approved(r:Alphabet,e:Entry) {
  const vote=r.reviews?.[e.id]
  return !vote || vote.yes*2>=vote.voters.length
}

export function reviewAt(r:Alphabet,now:number) {
  const entries=Object.values(r.entries).sort((a,b)=>r.letter?a.seq-b.seq:initial(a.word).charCodeAt(0)-initial(b.word).charCodeAt(0))
  let start=r.ends
  for(const [index,entry] of entries.entries()){
    const vote=r.reviews?.[entry.id]
    const deadline=vote?.closed??(vote?.voters.length===r.players.length-1?start:start+10000)
    if(now<deadline+2000) return {index,entry,vote,deadline,result:now>=deadline,total:entries.length}
    start=deadline+2000
  }
}

export function standings(round:Alphabet,final=false) {
  return round.players.map(p=>({
    ...p, points:Object.values(round.entries).filter(e=>e.player===p.id && (!final || approved(round,e))).length
  })).sort((a,b)=>b.points-a.points)
}
