import type { StopSettings } from './stop-model.js'
import type { DealSettings } from './ultima-model.js'
type Variant = {id:string; name:string; description?:string}
export type Game = { id: string; name: string; minPlayers: number; onlineOnly?:boolean; variants?:Variant[] }
export type Match = { game: string | null; started: boolean; variant?:string; settings?:StopSettings; deal?:DealSettings }
export type Command = 'select' | 'start' | 'finish'
export const countdownMs=3000

// Catálogo compartilhado pelo servidor e pelos dois modos de jogo.
export const games: readonly Game[] = [
  {id:'ultima',name:'Última!',minPlayers:2,onlineOnly:true,variants:[
    {id:'special',name:'Especial',description:'Combine cor ou número, acumule +4 e esvazie a mão.'}
  ]},
  {id:'impostor',name:'Impostor',minPlayers:3,variants:[{id:'default',name:'Padrão'}]},
  {id:'stop',name:'Stop',minPlayers:2,onlineOnly:true},
  {id:'alfabeto',name:'Alfabeto',minPlayers:2,onlineOnly:true,variants:[
    {id:'theme',name:'Só tema',description:'Uma palavra do tema para cada letra de A a Z.'},
    {id:'theme-letter',name:'Tema e letra',description:'Quantas palavras do tema vocês conseguem com a mesma inicial?'}
  ]}
]
export const emptyMatch: Match = { game: null, started: false }

export function changeMatch(
  state: Match, action: Command, id: unknown, count: number, catalog = games, variant?:unknown
): Match | string {
  if (action === 'finish') {
    if (!state.started) return 'A partida ainda não começou.'
    return {game:state.game,variant:state.variant,started:false}
  }
  if (state.started) return 'A partida já começou.'
  const game = catalog.find(entry => entry.id === id)
  if (action === 'select') {
    if (!game) return 'Jogo indisponível.'
    const choice=variant ?? game.variants?.[0].id
    if (choice!==undefined && !game.variants?.some(v=>v.id===choice)) return 'Versão indisponível.'
    return { game: game.id, started: false, variant:choice as string|undefined }
  }
  if (!game || state.game !== game.id) return 'Escolha um jogo antes de iniciar.'
  if (count < game.minPlayers) return 'Faltam jogadores para iniciar.'
  return { game: game.id, started: true, variant:state.variant ?? game.variants?.[0].id }
}
