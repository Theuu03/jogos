import type {Contestant} from './alphabet-model.js'

export const colors=['azul','amarelo','vermelho','verde'] as const
export type Color=typeof colors[number]
export const specials=['+4','block','+2','rain','reverse','link'] as const
export type Special=typeof specials[number]
export const copies=(value:Special)=>value==='link'?4:10
export type Face={id:number;color:Color;value:number}|{id:number;color:'preto';value:Special}
export type Played={card:Face;angle:number}
export const specialCount=specials.reduce((sum,value)=>sum+copies(value),0)
export type DealSettings={regular:number;special:number;cut?:boolean}
export const defaults:DealSettings={regular:4,special:1,cut:false}
export const turnMs=25000
export const cueMs=1200
export const sceneMs=2000
export type Scene={title:string;text:string;until:number;effect?:Special;color?:Color}
export function identicalCommon(card:Face,top:Face){
  return card.color!=='preto' && card.color===top.color && card.value===top.value
}
export const maxHand=(players:number)=>Math.floor(79/Math.max(2,players))
export const maxTotal=(players:number)=>Math.floor((80+specialCount-2)/Math.max(2,players))
export type Table={
  cut?:boolean; readyAt?:number; countdownUntil?:number; scene?:Scene
  links:[number,number][]; direction:1|-1
  id:string; rev:number; phase:'turn'|'color'|'target'|'link'|'choice'|'final'
  turn:number; deadline:number; debt:number; picker:number; suit?:Color
  winners:number[]; left:number[]; notice?:{text:string;until:number}; last?:{name:string;until:number}
}
export type TableView=Table & {
  history:{actor:number;card:Face}[]
  players:(Contestant & {count:number})[]; me:number; hand:Face[]
  pile:Played[]; remaining:number; capacity:number
}
