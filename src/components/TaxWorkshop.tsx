'use client'

import type { Decision } from '../../lib/engine/index.ts'
import type { TaxLever } from '../../lib/types.ts'
import { euros, pct, signed } from '../lib/board'

/**
 * L'atelier fiscal : modifier les règles plutôt que les montants.
 *
 * Ailleurs dans le jeu, le joueur déplace des enveloppes. Ici il touche à
 * l'impôt lui-même, ce qui est l'autre moitié du métier — et celle qui sépare
 * le plus nettement les familles politiques.
 *
 * Les curseurs portent sur le TAUX EFFECTIF, c'est-à-dire la recette rapportée
 * à son assiette économique, et non sur les taux légaux. La répartition d'un
 * impôt entre ses taux légaux (20 %, 10 %, 5,5 %… pour la TVA) n'est publiée
 * dans aucune des sources ouvertes que le jeu ingère : annoncer « un point de
 * taux normal rapporte tant » reviendrait à fabriquer le chiffre. Le taux
 * effectif se déduit lui de deux montants publiés, et sa variation se traduit
 * exactement en euros — assiette × variation, sans hypothèse.
 */

/** Amplitude offerte au curseur, en points de taux effectif. */
const SWING = 8

type Props = {
  levers: TaxLever[]
  decisions: Map<string, Decision>
  onChange: (id: string, percent: number | null) => void
  blocked: Set<string>
}

export default function TaxWorkshop({ levers, decisions, onChange, blocked }: Props) {
  const total = levers.reduce((sum, lever) => sum + lever.revenue, 0)
  const applied = levers.reduce((sum, lever) => sum + delta(lever, decisions), 0)

  return (
    <div>
      <div className="tax-total">
        <div>
          <div className="eyebrow">Prélèvements couverts</div>
          <strong className="num">{euros(total + applied)}</strong>
          {applied !== 0 && (
            <span className="num tax-total-change" data-tone={applied >= 0 ? 'ameliore' : 'degrade'}>
              {signed(applied)}
            </span>
          )}
        </div>
        <p className="tile-sub">
          Sept prélèvements, soit {pct((total / 1503.6e9) * 100, 0)} des recettes publiques. Le reste — revenus du
          domaine, amendes, transferts — ne se pilote pas par un taux.
        </p>
      </div>

      <div className="tax-levers">
        {levers.map((lever) => (
          <Lever
            key={lever.id}
            lever={lever}
            decision={decisions.get(`fisc.${lever.id}`)}
            blocked={blocked.has(`fisc.${lever.id}`)}
            onChange={onChange}
          />
        ))}
      </div>
    </div>
  )
}

/** Variation de recette entraînée par la décision portant sur ce levier. */
function delta(lever: TaxLever, decisions: Map<string, Decision>): number {
  const percent = decisions.get(`fisc.${lever.id}`)?.percent ?? 0
  return (lever.revenue * percent) / 100
}

function Lever({
  lever,
  decision,
  blocked,
  onChange,
}: {
  lever: TaxLever
  decision: Decision | undefined
  blocked: boolean
} & Pick<Props, 'onChange'>) {
  /*
   * Le curseur affiche des points de taux, le moteur raisonne en pourcentage de
   * recette. Les deux sont exactement équivalents : recette = assiette × taux,
   * donc faire varier le taux de Δ revient à faire varier la recette de
   * Δ / taux. La conversion se fait ici, à la frontière de l'affichage, ce qui
   * évite d'introduire un second type de décision dans le moteur.
   */
  const percent = decision?.percent ?? 0
  const ratePoints = (percent * lever.effectiveRate) / 100
  const newRate = lever.effectiveRate + ratePoints
  const yieldDelta = (lever.revenue * percent) / 100
  /** Rendement d'un point de taux effectif : l'assiette divisée par cent. */
  const perPoint = lever.base / 100

  const setRate = (rate: number): void => {
    const points = rate - lever.effectiveRate
    onChange(`fisc.${lever.id}`, points === 0 ? null : (points / lever.effectiveRate) * 100)
  }

  const touched = Math.abs(ratePoints) > 0.005

  return (
    <article className={`tax-lever${touched ? ' tax-lever-touched' : ''}`} data-incidence={lever.incidence}>
      <header className="tax-head">
        <div>
          <h3 className="tax-name">{lever.label}</h3>
          <p className="tax-desc">{lever.description}</p>
        </div>
        <span className="tag" data-incidence={lever.incidence}>
          {lever.incidence === 'menages' ? 'ménages' : 'entreprises'}
        </span>
      </header>

      <div className="tax-rate-line">
        <span className="num tax-rate" data-tone={touched ? (yieldDelta >= 0 ? 'ameliore' : 'degrade') : undefined}>
          {pct(newRate, 2)}
        </span>
        {touched && (
          <span className="num tax-rate-from">
            depuis {pct(lever.effectiveRate, 2)} · {ratePoints > 0 ? '+' : '−'}
            {pct(Math.abs(ratePoints), 2)}
          </span>
        )}
      </div>

      <input
        className="slider"
        type="range"
        min={Math.max(0, lever.effectiveRate - SWING)}
        max={lever.effectiveRate + SWING}
        step={0.05}
        value={newRate}
        disabled={blocked}
        aria-label={`Taux effectif de « ${lever.label} », en pourcentage de ${lever.baseLabel}`}
        onChange={(e) => setRate(Number(e.target.value))}
      />

      <dl className="tax-facts num">
        <div>
          <dt>Assiette</dt>
          <dd title={lever.baseLabel}>{euros(lever.base, 0)}</dd>
        </div>
        <div>
          <dt>Un point vaut</dt>
          <dd>{euros(perPoint)}</dd>
        </div>
        <div>
          <dt>Recette</dt>
          <dd data-tone={touched ? (yieldDelta >= 0 ? 'ameliore' : 'degrade') : undefined}>
            {euros(lever.revenue + yieldDelta)}
          </dd>
        </div>
        <div>
          <dt>Effet sur le solde</dt>
          <dd data-tone={yieldDelta >= 0 ? 'ameliore' : 'degrade'}>{signed(yieldDelta)}</dd>
        </div>
      </dl>

      <footer className="tax-foot">
        <span>
          Taux effectif = recette ÷ {lever.baseLabel.toLowerCase()}
          {lever.statutory && <> · taux légaux : {lever.statutory}</>}
        </span>
        {touched && (
          <button type="button" className="btn btn-tight" onClick={() => onChange(`fisc.${lever.id}`, null)}>
            rétablir
          </button>
        )}
      </footer>

      {blocked && (
        <p className="tax-blocked">
          Une décision porte déjà sur la ligne de recette de l’État correspondante ; retirez-la pour agir ici.
        </p>
      )}
    </article>
  )
}
