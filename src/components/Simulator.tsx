'use client'

import { useMemo, useState } from 'react'
import { applyDecisions, gapToTarget, indexSnapshot, sameTaxAs, type Decision, type Indexed } from '../../lib/engine/index.ts'
import type { Board } from '../lib/board'
import { euros, pct, signed } from '../lib/board'
import { pathLabels, rollUp } from '../lib/changes'
import Ledger from './Ledger'
import Spine from './Spine'
import TaxWorkshop from './TaxWorkshop'
import Tiles from './Tiles'
import Verdict from './Verdict'

/** Plafond de déficit fixé par le pacte de stabilité européen, en points de PIB. */
const MAASTRICHT_TARGET = -3

export default function Simulator({ board }: { board: Board }) {
  const [decisions, setDecisions] = useState<Map<string, Decision>>(new Map())
  const [tab, setTab] = useState<'depense' | 'recette' | 'impot'>('depense')
  const [submitted, setSubmitted] = useState(false)

  const index = useMemo(() => indexSnapshot(board), [board])
  const outcome = useMemo(() => applyDecisions(board, [...decisions.values()]), [board, decisions])
  const rolled = useMemo(() => rollUp(index, outcome.decisions), [index, outcome.decisions])

  /**
   * Postes qu'on ne peut plus toucher parce qu'un de leurs ascendants ou
   * descendants porte déjà une décision. Les autoriser reviendrait à compter
   * deux fois la même économie ; le moteur les refuserait de toute façon, mais
   * mieux vaut désactiver le bouton que produire un avertissement.
   */
  const blocked = useMemo(() => {
    const out = new Set<string>()
    for (const id of decisions.keys()) {
      let parent = index.get(id)?.parentId
      while (parent) {
        out.add(parent)
        parent = index.get(parent)?.parentId
      }
      const descend = (nodeId: string): void => {
        const node = index.get(nodeId)?.node
        for (const child of node?.children ?? []) {
          out.add(child.id)
          descend(child.id)
        }
      }
      descend(id)
      // Un impôt vu sous deux angles — levier d'ensemble et ligne de recette de
      // l'État — reste le même impôt : le second angle se ferme.
      for (const twin of sameTaxAs(id)) out.add(twin)
    }
    return out
  }, [decisions, index])

  const setDecision = (id: string, percent: number | null): void => {
    setDecisions((prev) => {
      const next = new Map(prev)
      if (percent === null || percent === 0) next.delete(id)
      else next.set(id, { targetId: id, percent })
      return next
    })
  }

  const remaining = gapToTarget(outcome.after, board, MAASTRICHT_TARGET)
  const initialGap = gapToTarget(outcome.before, board, MAASTRICHT_TARGET)
  const progress = initialGap === 0 ? 1 : Math.min(1, 1 - remaining / initialGap)

  return (
    <div className="shell">
      <Masthead year={board.aggregates.year} />
      <Spine before={outcome.before} after={outcome.after} />
      <Tiles before={outcome.before} after={outcome.after} />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 21rem)',
          gap: 'clamp(1.5rem, 3vw, 3rem)',
          alignItems: 'start',
          marginTop: '3rem',
        }}
        className="layout"
      >
        <section className="rise" style={{ animationDelay: '500ms' }}>
          <header
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.5rem',
              alignItems: 'baseline',
              marginBottom: '1rem',
            }}
          >
            <h2 className="display" style={{ fontSize: '1.8rem', margin: 0, flex: '1 1 12rem' }}>
              {tab === 'impot' ? 'L’atelier fiscal' : 'Le grand livre'}
            </h2>
            <button
              type="button"
              className={tab === 'depense' ? 'btn btn-primary' : 'btn'}
              onClick={() => setTab('depense')}
            >
              dépenses
            </button>
            <button
              type="button"
              className={tab === 'impot' ? 'btn btn-primary' : 'btn'}
              onClick={() => setTab('impot')}
            >
              impôts
            </button>
            <button
              type="button"
              className={tab === 'recette' ? 'btn btn-primary' : 'btn'}
              onClick={() => setTab('recette')}
            >
              recettes
            </button>
          </header>

          <p className="lede" style={{ marginBottom: '1.2rem' }}>
            {tab === 'depense' &&
              'Les trois sous-secteurs des administrations publiques. Dépliez jusqu’à l’action budgétaire, puis ajustez.'}
            {tab === 'impot' &&
              'Ici vous ne déplacez plus des enveloppes : vous changez la règle. Chaque curseur porte sur le taux effectif d’un prélèvement — sa recette rapportée à l’assiette qu’il frappe.'}
            {tab === 'recette' &&
              'Les recettes du budget général de l’État, ligne à ligne. Les prélèvements au profit des collectivités et de l’Union européenne viennent en déduction, d’où leur signe négatif.'}
          </p>

          {tab === 'impot' ? (
            <TaxWorkshop levers={board.taxSystem} decisions={decisions} onChange={setDecision} blocked={blocked} />
          ) : (
            <Ledger
              nodes={tab === 'depense' ? board.spending : board.revenue.filter((n) => n.id !== 'fisc')}
              kind={tab}
              decisions={decisions}
              onChange={setDecision}
              blocked={blocked}
              rolled={rolled}
            />
          )}

          {tab === 'depense' && (
            <p className="tile-sub" style={{ marginTop: '1rem' }}>
              La somme des trois sous-secteurs ({euros(board.spendingConsolidation.sumOfSubsectors)}) dépasse le total
              consolidé ({euros(board.spendingConsolidation.consolidatedTotal)}) de{' '}
              {euros(Math.abs(board.spendingConsolidation.adjustment))} : ce sont les transferts entre administrations,
              comptés dans chacune mais une seule fois dans l’ensemble.
            </p>
          )}
        </section>

        <aside style={{ position: 'sticky', top: '1.5rem' }} className="rise">
          <Objective remaining={remaining} progress={progress} />
          <button
            type="button"
            className="btn btn-primary btn-submit"
            disabled={decisions.size === 0}
            title={decisions.size === 0 ? 'Prenez au moins une décision' : undefined}
            onClick={() => setSubmitted(true)}
          >
            soumettre ce budget
          </button>
          <DecisionList
            outcome={outcome}
            index={index}
            levers={board.taxSystem}
            onClear={() => setDecisions(new Map())}
            onRemove={(id) => setDecision(id, null)}
          />
        </aside>
      </div>

      <Colophon board={board} />

      {submitted && (
        <Verdict board={board} outcome={outcome} index={index} onClose={() => setSubmitted(false)} />
      )}
    </div>
  )
}

function Masthead({ year }: { year: number }) {
  return (
    <header className="masthead">
      <div className="eyebrow rise">République française · exercice {year}</div>
      <h1 className="rise" style={{ animationDelay: '80ms' }}>
        Moi<span className="comma">,</span> Président
      </h1>
      <div className="masthead-meta rise" style={{ animationDelay: '170ms' }}>
        <p className="lede">
          Vous héritez du budget réel des administrations publiques françaises. Chaque euro affiché provient d’une
          publication officielle. À vous d’arbitrer — et d’en assumer l’arithmétique.
        </p>
        <div className="chip num">objectif&nbsp;: déficit &lt; 3&nbsp;% du PIB</div>
      </div>
    </header>
  )
}

function Objective({ remaining, progress }: { remaining: number; progress: number }) {
  const done = remaining <= 0
  return (
    <div className="panel" style={{ marginBottom: '1rem' }}>
      <div className="eyebrow">Reste à trouver</div>
      <strong
        data-testid="remaining"
        className="num"
        style={{ fontSize: '2rem', display: 'block', marginTop: '0.3rem', color: done ? 'var(--bleu)' : 'var(--rouge)' }}
      >
        {done ? 'Objectif atteint' : euros(remaining)}
      </strong>
      <div style={{ height: '3px', background: 'var(--ink-600)', marginTop: '0.9rem' }}>
        <div
          style={{
            height: '100%',
            width: `${Math.max(0, progress) * 100}%`,
            background: done ? 'var(--bleu)' : 'var(--or)',
            transition: 'width 600ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      </div>
      <p className="tile-sub" style={{ marginTop: '0.7rem' }}>
        Pour ramener le déficit sous le plafond européen de 3 % du produit intérieur brut.
      </p>
    </div>
  )
}

/**
 * Récapitulatif des arbitrages.
 *
 * Chaque décision est située dans sa lignée, chiffrée avant et après, et pesée
 * par rapport à l'effort total : une coupe de 18 Md€ ne dit rien tant qu'on
 * ignore si elle fait le gros du travail ou l'appoint. Les décisions sont
 * classées par ampleur décroissante, celles qui comptent en tête.
 */
function DecisionList({
  outcome,
  index,
  levers,
  onRemove,
  onClear,
}: {
  outcome: ReturnType<typeof applyDecisions>
  index: Map<string, Indexed>
  levers: Board['taxSystem']
  onRemove: (id: string) => void
  onClear: () => void
}) {
  const sorted = [...outcome.decisions].sort((a, b) => Math.abs(b.balanceEffect) - Math.abs(a.balanceEffect))
  // Les décisions peuvent se contrarier : on rapporte chacune au total des
  // efforts en valeur absolue, faute de quoi les parts dépasseraient 100 %.
  const totalEffort = sorted.reduce((sum, d) => sum + Math.abs(d.balanceEffect), 0)

  const savings = sorted.filter((d) => d.balanceEffect > 0)
  const costs = sorted.filter((d) => d.balanceEffect < 0)

  return (
    <div className="panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
        <div className="eyebrow">
          Vos décisions{sorted.length > 0 && ` · ${sorted.length}`}
        </div>
        {sorted.length > 0 && (
          <button type="button" className="btn btn-tight" onClick={onClear}>
            tout effacer
          </button>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="tile-sub" style={{ marginTop: '0.7rem' }}>
          Aucune décision prise. Dépliez le grand livre et ajustez un poste pour commencer.
        </p>
      ) : (
        <>
          <div className="ledger-summary">
            <div>
              <div className="eyebrow">Effet net</div>
              <strong
                data-testid="net-effect"
                className="num"
                style={{ fontSize: '1.6rem', color: outcome.netEffect >= 0 ? 'var(--bleu)' : 'var(--rouge)' }}
              >
                {signed(outcome.netEffect)}
              </strong>
            </div>
            {savings.length > 0 && costs.length > 0 && (
              <div className="tile-sub num">
                <span style={{ color: 'var(--bleu)' }}>{signed(savings.reduce((s, d) => s + d.balanceEffect, 0))}</span>{' '}
                trouvés
                <br />
                <span style={{ color: 'var(--rouge)' }}>{signed(costs.reduce((s, d) => s + d.balanceEffect, 0))}</span>{' '}
                dépensés
              </div>
            )}
          </div>

          <ul className="decision-list">
            {sorted.map((d) => {
              const path = pathLabels(index, d.targetId)
              const share = totalEffort === 0 ? 0 : Math.abs(d.balanceEffect) / totalEffort
              const gain = d.balanceEffect >= 0

              return (
                <li key={d.targetId} className="decision">
                  <div className="decision-head">
                    <span className="decision-name">{d.label}</span>
                    <span className="tag" data-tone={d.balanceEffect >= 0 ? 'ameliore' : 'degrade'}>
                      {magnitude(d, levers)}
                    </span>
                    <button
                      type="button"
                      className="decision-remove"
                      onClick={() => onRemove(d.targetId)}
                      aria-label={`Retirer la décision sur ${d.label}`}
                    >
                      ✕
                    </button>
                  </div>

                  {path.length > 0 && <div className="decision-path">{path.join(' › ')}</div>}

                  <div className="decision-figures num">
                    <span>
                      {euros(d.baseline)} <span className="row-arrow">→</span> {euros(d.baseline + d.delta)}
                    </span>
                    <span style={{ color: gain ? 'var(--bleu)' : 'var(--rouge)' }}>solde {signed(d.balanceEffect)}</span>
                  </div>

                  {/* Part de cette décision dans l'effort total. */}
                  <div className="decision-share" title={`${Math.round(share * 100)} % de l’effort`}>
                    <span
                      style={{ width: `${share * 100}%`, background: gain ? 'var(--bleu)' : 'var(--rouge)' }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}

      {outcome.warnings.map((w) => (
        <p key={w} className="tile-sub" style={{ color: 'var(--or)', marginTop: '0.6rem' }}>
          {w}
        </p>
      ))}
    </div>
  )
}

/**
 * Ampleur d'une décision, dite dans l'unité où le joueur l'a prise.
 *
 * Un levier fiscal se manipule en points de taux effectif ; le moteur, lui, le
 * stocke en pourcentage de recette. Réafficher ce pourcentage ici donnerait deux
 * langages pour une même décision — « +2 points » dans l'atelier, « +25 % » dans
 * le récapitulatif — et le joueur douterait de ce qu'il a fait.
 */
function magnitude(decision: ReturnType<typeof applyDecisions>['decisions'][number], levers: Board['taxSystem']): string {
  const lever = decision.targetId.startsWith('fisc.')
    ? levers.find((l) => `fisc.${l.id}` === decision.targetId)
    : undefined

  if (lever && decision.percent !== undefined) {
    const points = (decision.percent * lever.effectiveRate) / 100
    const value = Math.abs(points).toFixed(2).replace('.', ',')
    return `${points > 0 ? '+' : '−'}${value} pt`
  }
  if (decision.percent !== undefined) return `${decision.percent > 0 ? '+' : '−'}${pct(Math.abs(decision.percent), 0)}`
  return signed(decision.delta)
}

function Colophon({ board }: { board: Board }) {
  // Une même table peut être interrogée plusieurs fois avec des filtres
  // différents : c'est une seule source, elle ne doit apparaître qu'une fois.
  const unique = [...new Map(board.sources.map((s) => [s.dataset, s])).values()]

  return (
    <footer style={{ margin: '4rem 0 3rem', borderTop: '3px double var(--rule-strong)', paddingTop: '1.5rem' }}>
      <div className="eyebrow">Sources</div>
      <ul style={{ listStyle: 'none', padding: 0, margin: '0.8rem 0 0', display: 'grid', gap: '0.45rem' }}>
        {unique.map((s) => (
          <li key={s.url + s.dataset} className="tile-sub">
            <a href={s.url} target="_blank" rel="noreferrer" style={{ color: 'var(--paper-dim)' }}>
              {s.dataset}
            </a>{' '}
            — exercice {s.year}, consulté le {s.retrieved}
          </li>
        ))}
      </ul>
      <p className="tile-sub" style={{ maxWidth: '60ch', marginTop: '1.2rem' }}>
        Le calcul est strictement comptable : un euro non dépensé améliore le solde d’un euro. Aucun effet sur la
        croissance, l’emploi ou l’assiette fiscale n’est simulé. Ces effets existent, mais leur ampleur est débattue —
        les afficher comme des faits serait leur prêter une certitude qu’ils n’ont pas.
      </p>
    </footer>
  )
}
