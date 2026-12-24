export type Game = { id: string; name: string; minPlayers: number }
export type Match = { game: string | null; started: boolean }
export type Command = 'select' | 'start' | 'finish'

// Catálogo compartilhado pelo servidor e pelos dois modos de jogo.
export const games: readonly Game[] = [{id:'impostor',name:'Impostor',minPlayers:3}]
export const emptyMatch: Match = { game: null, started: false }

export function changeMatch(
  state: Match, action: Command, id: unknown, count: number, catalog = games
): Match | string {
  if (action === 'finish') {
    if (!state.started) return 'A partida ainda não começou.'
    return { ...state, started: false }
  }
  if (state.started) return 'A partida já começou.'
  const game = catalog.find(entry => entry.id === id)
  if (action === 'select') {
    if (!game) return 'Jogo indisponível.'
    return { game: game.id, started: false }
  }
  if (!game || state.game !== game.id) return 'Escolha um jogo antes de iniciar.'
  if (count < game.minPlayers) return 'Faltam jogadores para iniciar.'
  return { game: game.id, started: true }
}
