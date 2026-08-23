'use client'

import type { PeerRatios } from '../../lib/types.ts'
import { pct } from '../lib/board'

type Props = {
  peers: PeerRatios[]
  /** Grandeur comparée. */
  metric: 'expenditureRatio' | 'revenueRatio' | 'debtRatio'
  title: string
  /** Valeur simulée de la France, qui remplace sa valeur observée. */
  franceValue: number
  /** Valeur observée de la France, marquée d'un repère si elle en diffère. */
  franceBaseline: number
}

/**
 * Comparaison européenne, en barres horizontales.
 *
 * Une seule grandeur, sept entités : il n'y a donc aucune série à distinguer
 * par la couleur. Toutes les barres partagent un neutre recessif, et seule la
 * France reçoit l'accent — la couleur désigne le sujet, elle ne répète pas ce
 * que la longueur dit déjà. Les libellés étant longs, les barres sont
 * horizontales ; la valeur inscrite au bout de chacune dispense d'un axe.
 */
export default function PeerChart({ peers, metric, title, franceValue, franceBaseline }: Props) {
  const rows = peers
    .map((p) => ({
      code: p.code,
      label: p.code === 'FR' ? 'France' : p.label.replace(/ - 27 pays.*/, ' (moyenne)'),
      value: p.code === 'FR' ? franceValue : p[metric],
      baseline: p.code === 'FR' ? franceBaseline : null,
    }))
    .sort((a, b) => b.value - a.value)

  const scale = Math.max(...rows.map((r) => Math.max(r.value, r.baseline ?? 0))) * 1.12
  const moved = Math.abs(franceValue - franceBaseline) > 0.05

  return (
    <figure className="peers">
      <figcaption className="eyebrow">{title}</figcaption>
      <dl className="peer-rows">
        {rows.map((row) => {
          const isFrance = row.code === 'FR'
          return (
            <div key={row.code} className="peer-row" data-france={isFrance || undefined}>
              <dt className="peer-label">
                {row.label}
                {isFrance && moved && <span className="peer-you"> — votre budget</span>}
              </dt>
              <dd className="peer-plot">
                <span className="peer-bar" style={{ width: `${(row.value / scale) * 100}%` }} />
                {/* Repère de la situation héritée, dès que le joueur s'en écarte. */}
                {isFrance && moved && (
                  <span
                    className="peer-ghost"
                    style={{ left: `${(row.baseline! / scale) * 100}%` }}
                    title={`Avant vos décisions : ${pct(row.baseline!)}`}
                  />
                )}
                {/*
                  L'étiquette se cale après le plus lointain des deux repères :
                  quand une coupe ramène la France en deçà de sa position
                  d'origine, le trait fantôme dépasse la barre et viendrait
                  sinon buter contre le chiffre.
                */}
                <span
                  className="peer-value num"
                  style={{ left: `${(Math.max(row.value, row.baseline ?? 0) / scale) * 100}%` }}
                >
                  {pct(row.value)}
                </span>
              </dd>
            </div>
          )
        })}
      </dl>
    </figure>
  )
}
