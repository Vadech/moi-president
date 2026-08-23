import type { Context, SourceRef, TaxLever } from '../../lib/types.ts'
import type { NodeLike, SimulationInput } from '../../lib/engine/index.ts'

/**
 * Nœud tel qu'il figure dans la charge utile compacte servie au navigateur.
 *
 * Le type est déclaré en propre plutôt qu'en intersection avec `NodeLike` :
 * une intersection laisserait `children` typé comme un tableau de `NodeLike`,
 * et la descente récursive perdrait l'indice de source à chaque niveau.
 */
export type BoardNode = {
  id: string
  label: string
  kind: string
  amount: number
  /** Indice dans la table des sources du plateau. */
  src: number
  children?: BoardNode[]
}

/**
 * Le plateau est déclaré en propre, sans intersection avec `SimulationInput` :
 * croiser `NodeLike[]` et `BoardNode[]` rendrait `.filter()` ambigu et lui
 * ferait perdre le type des nœuds. La compatibilité avec le moteur est vérifiée
 * plus bas, à la compilation.
 */
export type Board = {
  aggregates: SimulationInput['aggregates'] & { year: number }
  context: Context
  taxSystem: TaxLever[]
  spending: BoardNode[]
  revenue: BoardNode[]
  spendingConsolidation: { sumOfSubsectors: number; consolidatedTotal: number; adjustment: number }
  sources: SourceRef[]
  builtAt: string
}

/** Garantit à la compilation que le plateau reste utilisable par le moteur. */
const _structural: SimulationInput = null as unknown as Board
void _structural

/**
 * Met en forme un montant selon les conventions françaises : virgule décimale
 * et espace fine insécable comme séparateur de milliers, pour qu'un montant à
 * quatre chiffres reste lisible et ne se coupe jamais en fin de ligne.
 */
export function euros(value: number, digits = 1): string {
  const abs = Math.abs(value)
  if (abs >= 1e9) return `${sign(value)}${decimal(abs / 1e9, digits)} Md€`
  if (abs >= 1e6) return `${sign(value)}${decimal(abs / 1e6, 0)} M€`
  return `${sign(value)}${decimal(abs, 0)} €`
}

/**
 * Délègue à `Intl` : virgule décimale et espace fine insécable comme séparateur
 * de milliers viennent alors de la locale, sans expression régulière fragile.
 * Les formateurs sont mémorisés — en construire un à chaque image d'animation
 * coûterait cher.
 */
const formatters = new Map<number, Intl.NumberFormat>()

function decimal(value: number, digits: number): string {
  let formatter = formatters.get(digits)
  if (!formatter) {
    formatter = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    formatters.set(digits, formatter)
  }
  return formatter.format(value)
}

export function pct(value: number, digits = 1): string {
  return `${value.toFixed(digits).replace('.', ',')} %`
}

function sign(value: number): string {
  return value < 0 ? '−' : ''
}

/**
 * Variation signée, le signe explicite y compris pour les hausses.
 *
 * En deçà du plancher, la variation s'efface : aux échelles du budget de
 * l'État, un écart de quelques centaines de milliers d'euros relève de
 * l'arrondi et afficherait « + 0,0 Md€ ». Le plancher est réglable, car une
 * même variation ramenée à l'habitant se compte en euros et doit s'afficher.
 */
export function signed(value: number, digits = 1, floor = 5e5): string {
  if (Math.abs(value) < floor) return '—'
  return `${value < 0 ? '−' : '+'} ${euros(Math.abs(value), digits)}`
}
