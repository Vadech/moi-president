'use client'

import { useMemo, useState } from 'react'
import { applyDecisions, gapToTarget, indexSnapshot, type Decision } from '../../lib/engine/index.ts'
import type { Board } from '../lib/board'
import { euros, pct, signed } from '../lib/board'
import Ledger from './Ledger'
import Spine from './Spine'
import Tiles from './Tiles'

/** Plafond de déficit fixé par le pacte de stabilité européen, en points de PIB. */
const MAASTRICHT_TARGET = -3

export default function Simulator({ board }: { board: Board }) {
  const [decisions, setDecisions] = useState<Map<string, Decision>>(new Map())
  const [tab, setTab] = useState<'depense' | 'recette'>('depense')

  const index = useMemo(() => indexSnapshot(board), [board])
  const outcome = useMemo(() => applyDecisions(board, [...decisions.values()]), [board, decisions])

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
      <Spine indicators={outcome.after} />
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
              Le grand livre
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
              className={tab === 'recette' ? 'btn btn-primary' : 'btn'}
              onClick={() => setTab('recette')}
            >
              recettes
            </button>
          </header>

          <p className="lede" style={{ marginBottom: '1.2rem' }}>
            {tab === 'depense'
              ? 'Les trois sous-secteurs des administrations publiques. Dépliez jusqu’à l’action budgétaire, puis ajustez.'
              : 'Les recettes du budget général de l’État, ligne à ligne. Les prélèvements au profit des collectivités et de l’Union européenne viennent en déduction, d’où leur signe négatif.'}
          </p>

          <Ledger
            nodes={tab === 'depense' ? board.spending : board.revenue}
            kind={tab}
            decisions={decisions}
            onChange={setDecision}
            blocked={blocked}
          />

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
          <DecisionList outcome={outcome} onClear={() => setDecisions(new Map())} onRemove={(id) => setDecision(id, null)} />
        </aside>
      </div>

      <Colophon board={board} />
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

function DecisionList({
  outcome,
  onRemove,
  onClear,
}: {
  outcome: ReturnType<typeof applyDecisions>
  onRemove: (id: string) => void
  onClear: () => void
}) {
  return (
    <div className="panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div className="eyebrow">Vos décisions</div>
        {outcome.decisions.length > 0 && (
          <button type="button" className="btn" style={{ padding: '0.15rem 0.45rem' }} onClick={onClear}>
            tout effacer
          </button>
        )}
      </div>

      {outcome.decisions.length === 0 ? (
        <p className="tile-sub" style={{ marginTop: '0.7rem' }}>
          Aucune décision prise. Dépliez le grand livre et ajustez un poste pour commencer.
        </p>
      ) : (
        <>
          <ul style={{ listStyle: 'none', padding: 0, margin: '0.8rem 0 0' }}>
            {outcome.decisions.map((d) => (
              <li key={d.targetId} style={{ borderTop: '1px solid var(--rule)', padding: '0.6rem 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem' }}>
                  <span style={{ fontSize: '0.85rem', minWidth: 0 }}>{d.label}</span>
                  <button
                    type="button"
                    onClick={() => onRemove(d.targetId)}
                    aria-label={`Retirer la décision sur ${d.label}`}
                    style={{ background: 'none', border: 0, color: 'var(--paper-faint)', cursor: 'pointer', font: 'inherit' }}
                  >
                    ✕
                  </button>
                </div>
                <div className="num tile-sub" style={{ color: d.balanceEffect >= 0 ? 'var(--bleu)' : 'var(--rouge)' }}>
                  {d.percent !== undefined && `${d.percent > 0 ? '+' : ''}${pct(d.percent, 0)} · `}
                  solde {signed(d.balanceEffect)}
                </div>
              </li>
            ))}
          </ul>

          <div style={{ borderTop: '1px solid var(--rule-strong)', marginTop: '0.5rem', paddingTop: '0.7rem' }}>
            <div className="eyebrow">Effet net sur le solde</div>
            <strong
              data-testid="net-effect"
              className="num"
              style={{ fontSize: '1.4rem', color: outcome.netEffect >= 0 ? 'var(--bleu)' : 'var(--rouge)' }}
            >
              {signed(outcome.netEffect)}
            </strong>
          </div>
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
