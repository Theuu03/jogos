import type {Contestant} from './alphabet-model.js'

export const colors=['azul','amarelo','vermelho','verde'] as const
export type Color=typeof colors[number]
export type Face={id:number;color:Color;value:number}|{id:number;color:'preto';value:'+4'}
export type Played={card:Face;angle:number}
export const specialCount=10
export type DealSettings={regular:number;special:number}
export const defaults:DealSettings={regular:4,special:1}
export const maxHand=(players:number)=>Math.floor(79/Math.max(2,players))
export type Table={
  impact?:{until:number;total:number;actor:number}
  id:string; rev:number; phase:'turn'|'color'|'choice'|'final'
  turn:number; deadline:number; debt:number; picker:number; suit?:Color
  winners:number[]; left:number[]; notice?:{text:string;until:number}; last?:{name:string;until:number}
}
export type TableView=Table & {
  players:(Contestant & {count:number})[]; me:number; hand:Face[]
  pile:Played[]; remaining:number; capacity:number
}
