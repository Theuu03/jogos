import { initial, letters, normalize, type Contestant } from './alphabet-model.js'

export const defaults = ['Nome','CEP (cidade, estado, país)','Comida','Objeto','MSE','Animal','Cor']
export const categoryLabel=(name:string)=>name==='MSE'?'MSE (minha sogra é…)':name==='CEP'?'CEP (cidade, estado, país)':name
export type StopSettings = { categories:string[]; enabled:string[]; letters:string[]; duration:number; minimum:number }
export const defaultStop:StopSettings={categories:defaults,enabled:defaults,
  letters:letters.filter(l=>!'QWYKZX'.includes(l)),duration:90,minimum:10}
export const revealMs=1800
export const introMs=2500+revealMs
export type Score=0|5|10
export type Group={text:string;authors:string[];points?:Score}
export type StopView={
  countdownUntil:number
  id:string; players:Contestant[];letter:string;categories:string[]; starts:number; ends:number
  phase:'intro'|'write'|'closed'|'vote'|'points'|'final'; index:number; deadline:number; unlocks:number
  reason:string; closeVotes:number; requested:boolean; own?:string[]
  groups?:Group[];confirmed:number;voted:boolean; totals?:number[][]
}
export type StopAction={
  id:string;action:'draft'|'stop'|'close'|'confirm'|'seal';answers?:string[]
  index?:number; votes?:boolean[]
}
export function complete(text:string,letter:string) {
  const word=text.trim()
  return initial(word)===letter && (word.match(/\p{L}/gu)?.length??0)>1
}
export const equivalent=(text:string)=>normalize(text).replace(/\s+/g,' ')
export function canVote(group:Group,id:string) {
  return group.authors.length>1 || !group.authors.includes(id)
}
