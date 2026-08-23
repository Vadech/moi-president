'use client'

import type { Indicators } from '../../lib/engine/index.ts'
import { euros, pct } from '../lib/board'
import { useTween } from './useTween'

/**
 * L'échine du déficit : recettes en bleu, dépenses au-delà en rouge hachuré.
 *
 * Une seule barre porte tout le propos du jeu — la France dépense plus qu'elle
 * ne perçoit, et l'écart est un trou visible. Elle se resserre en direct à
 * mesure que le joueur décide, ce qui donne à ses arbitrages une conséquence
 * immédiatement lisible.
 */
export default function Spine({ indicators }: { indicators: Indicators }) {
  const revenue = useTween(indicators.revenue)
  const expenditure = useTween(indicators.expenditure)

  // La barre est cadrée sur la dépense : c'est toujours le plus grand des deux.
  const scale = Math.max(revenue, expenditure)
  const revenueWidth = (revenue / scale) * 100
  const surplus = revenue > expenditure

  return (
    <section className="spine rise" style={{ animationDelay: '260ms' }} aria-label="Équilibre entre recettes et dépenses">
      <div className="spine-track">
        <div className="spine-fill spine-revenue" style={{ width: `${revenueWidth}%` }} />
        <div
          className="spine-fill spine-gap"
          style={{
            left: `${revenueWidth}%`,
            width: `${100 - revenueWidth}%`,
            // En excédent, l'écart n'est plus un manque : on le neutralise.
            background: surplus ? 'var(--bleu-deep)' : undefined,
          }}
        />
      </div>

      <div className="spine-labels">
        <div>
          <div className="eyebrow">Recettes publiques</div>
          <div className="num" style={{ fontSize: '1.05rem', color: 'var(--bleu)' }}>
            {euros(revenue)}
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div className="eyebrow">{surplus ? 'Excédent' : 'Déficit'}</div>
          <div
            className="num"
            style={{ fontSize: '1.05rem', color: surplus ? 'var(--bleu)' : 'var(--rouge)' }}
          >
            {euros(Math.abs(revenue - expenditure))}
            <span style={{ color: 'var(--paper-faint)' }}> · {pct(Math.abs(indicators.balanceRatio))} du PIB</span>
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div className="eyebrow">Dépenses publiques</div>
          <div className="num" style={{ fontSize: '1.05rem' }}>{euros(expenditure)}</div>
        </div>
      </div>
    </section>
  )
}
