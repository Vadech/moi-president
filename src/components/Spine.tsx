'use client'

import type { Indicators } from '../../lib/engine/index.ts'
import { euros, pct, signed } from '../lib/board'
import { useTween } from './useTween'

/**
 * L'échine du déficit : recettes en bleu, dépenses au-delà en rouge hachuré.
 *
 * La barre est cadrée sur la dépense INITIALE, non sur la dépense courante.
 * Un cadrage glissant ferait toujours remplir toute la largeur, et couper
 * vingt milliards ne changerait rien à l'image. Avec un repère fixe, la barre
 * se rétracte pour de bon, et deux traits fantômes rappellent d'où l'on part.
 */
export default function Spine({ before, after }: { before: Indicators; after: Indicators }) {
  const revenue = useTween(after.revenue)
  const expenditure = useTween(after.expenditure)

  // Un peu d'air à droite, pour qu'une hausse de dépense reste représentable.
  const scale = Math.max(before.expenditure, before.revenue) * 1.06
  const at = (value: number) => `${(value / scale) * 100}%`

  const surplus = revenue > expenditure
  // Chaque repère ne s'affiche que si SA grandeur a bougé : afficher les deux
  // systématiquement les faisait se chevaucher dès qu'un seul côté avait été
  // touché, et leurs libellés devenaient illisibles.
  const revenueMoved = Math.abs(after.revenue - before.revenue) > 5e8
  const expenditureMoved = Math.abs(after.expenditure - before.expenditure) > 5e8

  return (
    <section className="spine rise" style={{ animationDelay: '260ms' }} aria-label="Équilibre entre recettes et dépenses">
      <div className="spine-track">
        <div className="spine-fill spine-revenue" style={{ width: at(revenue) }} />
        <div
          className="spine-fill spine-gap"
          style={{
            left: at(revenue),
            width: at(Math.max(0, expenditure - revenue)),
            background: surplus ? 'var(--bleu-deep)' : undefined,
          }}
        />

        {/* Repères de la situation héritée, visibles dès qu'on s'en écarte. */}
        {revenueMoved && (
          <Ghost position={at(before.revenue)} label="recettes initiales" tone="var(--bleu)" edge="top" />
        )}
        {expenditureMoved && (
          <Ghost
            position={at(before.expenditure)}
            label="dépenses initiales"
            tone="var(--rouge)"
            align="right"
            edge="bottom"
          />
        )}
      </div>

      <div className="spine-labels">
        <Figure label="Recettes publiques" value={revenue} tone="var(--bleu)" change={after.revenue - before.revenue} />

        <Figure
          label={surplus ? 'Excédent' : 'Déficit'}
          value={Math.abs(revenue - expenditure)}
          tone={surplus ? 'var(--bleu)' : 'var(--rouge)'}
          align="center"
          suffix={` · ${pct(Math.abs(after.balanceRatio))} du PIB`}
          change={Math.abs(before.balance) - Math.abs(after.balance)}
          changeLabel="de trou comblé"
        />

        <Figure
          label="Dépenses publiques"
          value={expenditure}
          align="right"
          change={after.expenditure - before.expenditure}
        />
      </div>
    </section>
  )
}

/**
 * Trait fantôme marquant une position d'origine sur la barre.
 *
 * Les deux repères peuvent se retrouver côte à côte ; leurs libellés sont donc
 * ancrés à des bords opposés de la barre, l'un en haut, l'autre en bas.
 */
function Ghost({
  position,
  label,
  tone,
  align = 'left',
  edge,
}: {
  position: string
  label: string
  tone: string
  align?: 'left' | 'right'
  edge: 'top' | 'bottom'
}) {
  return (
    <div className="spine-ghost" style={{ left: position, borderColor: tone }} aria-hidden="true">
      <span
        className="spine-ghost-label"
        style={{ [align === 'right' ? 'right' : 'left']: '0.35rem', [edge]: '0.3rem' }}
      >
        {label}
      </span>
    </div>
  )
}

function Figure({
  label,
  value,
  tone,
  align = 'left',
  suffix,
  change,
  changeLabel,
}: {
  label: string
  value: number
  tone?: string
  align?: 'left' | 'center' | 'right'
  suffix?: string
  change: number
  changeLabel?: string
}) {
  const moved = Math.abs(change) > 5e8
  return (
    <div style={{ textAlign: align }}>
      <div className="eyebrow">{label}</div>
      <div className="num" style={{ fontSize: '1.05rem', color: tone }}>
        {euros(value)}
        {suffix && <span style={{ color: 'var(--paper-faint)' }}>{suffix}</span>}
      </div>
      {moved && (
        <div className="num spine-change">
          {signed(change)}
          {changeLabel ? ` ${changeLabel}` : ''}
        </div>
      )}
    </div>
  )
}
