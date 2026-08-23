'use client'

import type { Indicators } from '../../lib/engine/index.ts'
import { euros, pct, signed } from '../lib/board'
import { useTween } from './useTween'

type Tile = {
  label: string
  /** Valeur simulée, telle qu'elle doit s'afficher. */
  value: (i: Indicators) => number
  /**
   * Unité de la valeur. Déclarée explicitement plutôt que déduite du
   * formateur : la variation se met en forme dans la même unité que la
   * valeur, et une déduction par comparaison de fonctions échoue dès que
   * le formateur est enveloppé dans une lambda.
   */
  unit: 'euros' | 'pourcentage'
  /** Vrai si une hausse de l'indicateur est une bonne nouvelle. */
  higherIsBetter: boolean
  caption: (i: Indicators) => string
}

function render(tile: Tile, value: number): string {
  return tile.unit === 'euros' ? euros(value) : pct(value)
}

const TILES: Tile[] = [
  {
    label: 'Solde public',
    value: (i) => i.balance,
    unit: 'euros',
    higherIsBetter: true,
    caption: (i) => `${pct(i.balanceRatio)} du PIB`,
  },
  {
    label: 'Dette publique',
    value: (i) => i.debtRatio,
    unit: 'pourcentage',
    higherIsBetter: false,
    // Le ratio affiché est celui de clôture ; rappeler le point de départ évite
    // qu'on le confonde avec le chiffre de dette couramment cité.
    caption: (i) => `${euros(i.debt, 0)} · ${pct(i.openingDebtRatio)} à l’ouverture`,
  },
  {
    label: 'Dépense publique',
    value: (i) => i.expenditureRatio,
    unit: 'pourcentage',
    higherIsBetter: false,
    caption: (i) => `${euros(i.expenditure)} au total`,
  },
  {
    label: 'Recettes publiques',
    value: (i) => i.revenueRatio,
    unit: 'pourcentage',
    higherIsBetter: true,
    caption: (i) => `${euros(i.revenue)} au total`,
  },
]

export default function Tiles({ before, after }: { before: Indicators; after: Indicators }) {
  return (
    <section className="tiles rise" style={{ animationDelay: '380ms' }}>
      {TILES.map((tile) => (
        <TileCard key={tile.label} tile={tile} before={before} after={after} />
      ))}
    </section>
  )
}

function TileCard({ tile, before, after }: { tile: Tile; before: Indicators; after: Indicators }) {
  const target = tile.value(after)
  const shown = useTween(target)
  const change = target - tile.value(before)

  // Une variation est colorée selon qu'elle va dans le bon sens pour cet
  // indicateur, non selon son signe : réduire la dette est une amélioration.
  const improving = tile.higherIsBetter ? change > 0 : change < 0
  const cls = Math.abs(change) < 1e-6 ? 'neutral' : improving ? 'delta-up' : 'delta-down'

  return (
    <article className="tile" data-tile={tile.label}>
      <div className="eyebrow">{tile.label}</div>
      <strong className="tile-value num">{render(tile, shown)}</strong>
      <div className="tile-sub num">{tile.caption(after)}</div>
      <div className={`tile-sub num ${cls}`}>
        {Math.abs(change) < 1e-6
          ? 'inchangé'
          : tile.unit === 'euros'
            ? signed(change)
            : `${change > 0 ? '+' : '−'} ${pct(Math.abs(change), 2)}`}
      </div>
    </article>
  )
}
