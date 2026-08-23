import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import Simulator from '../components/Simulator'
import type { Board } from '../lib/board'

/**
 * Les données sont lues au moment de la construction et intégrées à la page.
 * Le jeu n'interroge aucun service à l'exécution : ce qu'un joueur voit
 * aujourd'hui, il le reverra identique demain.
 */
export default async function Page() {
  const raw = await readFile(join(process.cwd(), 'data', 'generated', 'board.json'), 'utf8')
  const board = JSON.parse(raw) as Board
  return <Simulator board={board} />
}
