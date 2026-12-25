export const letters = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
export type Contestant = {id:string; name:string; color:string}
export type Entry = {id:string; word:string; player:string; seq:number; reviewed?:boolean}
export type Alphabet = {
  kind:'alfabeto'; id:string; theme:string; letter?:string; starts:number; ends:number
  players:Contestant[]; entries:Record<string,Entry>; version:number
  notice?:{text:string;at:number}
  poll?:{letter:string; entry:string; until:number; votes:Record<string,boolean>}
}
export type AlphabetAction = { id:string; action:'word'|'challenge'|'vote'; word?:string; entry?:string; valid?:boolean }

export function normalize(text:string) {
  return text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
}
export function initial(text:string) { return normalize(text)[0] }

export function standings(round:Alphabet) {
  return round.players.map(p=>({
    ...p, points:Object.values(round.entries).filter(e=>e.player===p.id).length
  })).sort((a,b)=>b.points-a.points)
}
