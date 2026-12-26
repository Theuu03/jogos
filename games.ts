import type { StopSettings } from './stop-model.js'
import type { DealSettings } from './ultima-model.js'
type Variant = {id:string; name:string; description?:string}
export type Game = { id: string; name: string; description?:string; minPlayers: number; onlineOnly?:boolean; variants?:Variant[] }
export type Recommendation={game:string;variant?:string}
export type Match = { game: string | null; started: boolean; variant?:string; settings?:StopSettings; deal?:DealSettings; lives?:number }
export type Command = 'select' | 'start' | 'finish'
export const countdownMs=3000

// Catálogo compartilhado pelo servidor e pelos dois modos de jogo.
export const games: readonly Game[] = [
  {id:'corrente',name:'Corrente',description:'Passe a bomba em 10 segundos! A última letra de cada palavra vira a inicial da próxima. Use palavras em português sem repetir. Vence quem ficar por último.',minPlayers:2,onlineOnly:true},
  {id:'ultima',name:'Última!',description:'Seja o primeiro a ficar sem cartas. Use bloqueios, inversões e compras para atrapalhar os outros.',minPlayers:2,onlineOnly:true,variants:[
    {id:'special',name:'Especial',description:'Combine cor ou número, acumule +4 e esvazie a mão.'}
  ]},
  {id:'impostor',name:'Impostor',description:'Deem dicas sobre a palavra secreta e descubram quem está fingindo que sabe.',minPlayers:3,variants:[
    {id:'default',name:'Padrão',description:'Votem no suspeito. O impostor ainda pode vencer se acertar a palavra.'},
    {id:'pairs',name:'Duplas',description:'Com 3, 5, 7 ou mais jogadores em número ímpar, cada dupla recebe uma palavra diferente. Descubra o impostor e sua dupla secreta. Cada acerto vale 1 ponto.'}
  ]},
  {id:'stop',name:'Stop',description:'Preencha as categorias com a letra sorteada. Respostas únicas valem mais pontos. O líder pode ajustar letras, categorias e tempos.',minPlayers:2,onlineOnly:true},
  {id:'alfabeto',name:'Alfabeto',description:'Corram para enviar palavras do tema em 60 segundos. Depois, votem nas respostas.',minPlayers:2,onlineOnly:true,variants:[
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
  if(game.id==='impostor' && state.variant==='pairs' && count%2===0) return 'Duplas exige um número ímpar de jogadores.'
  return { game: game.id, started: true, variant:state.variant ?? game.variants?.[0].id }
}
