'use client'

import { useEffect, useRef } from 'react'
import type { Indexed, Outcome } from '../../lib/engine/index.ts'
import { analyse, DEFICIT_CEILING } from '../lib/analysis'
import type { Board } from '../lib/board'
import { euros, pct, signed } from '../lib/board'
import CritiqueSection from './Critique'
import PeerChart from './PeerChart'

/**
 * Analyse du budget soumis.
 *
 * Présentée comme un texte officiel plutôt que comme un écran de score : le
 * joueur vient de voter un budget, il en lit les conséquences. Tout ce qui est
 * avancé ici se déduit par l'arithmétique de montants publiés — des parts, des
 * divisions, des comparaisons entre postes réels. Rien n'est projeté.
 */
export default function Verdict({
  board,
  outcome,
  index,
  onClose,
}: {
  board: Board
  outcome: Outcome
  index: Map<string, Indexed>
  onClose: () => void
}) {
  const analysis = analyse(board, outcome, index)
  const panel = useRef<HTMLDivElement>(null)

  // Ferme au clavier et donne le focus au panneau : sans cela, la lecture au
  // clavier resterait bloquée dans la page qui se trouve derrière.
  useEffect(() => {
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const { after, before } = outcome

  return (
    <div className="verdict-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="verdict"
        role="dialog"
        aria-modal="true"
        aria-label="Analyse de votre budget"
        tabIndex={-1}
        ref={panel}
      >
        <header className="verdict-head">
          <div className="eyebrow">Exercice {board.aggregates.year} · budget soumis</div>
          <h2 className="display verdict-title">
            {analysis.reached ? 'Le budget passe sous les 3 %' : 'Le déficit reste au-dessus des 3 %'}
          </h2>
          <button type="button" className="btn verdict-close" onClick={onClose} aria-label="Fermer l’analyse">
            ✕
          </button>
        </header>

        <div className="verdict-body">
          <Section title="Le verdict">
            <div className="verdict-figures">
              <Figure label="Solde public" value={euros(after.balance)} note={`${pct(after.balanceRatio)} du PIB`} tone={analysis.reached ? 'bleu' : 'rouge'} />
              <Figure label="Effet de vos décisions" value={signed(outcome.netEffect)} note={`${outcome.decisions.length} décision${outcome.decisions.length > 1 ? 's' : ''}`} tone={outcome.netEffect >= 0 ? 'bleu' : 'rouge'} />
              <Figure label="Dette à la clôture" value={pct(after.debtRatio)} note={`${pct(before.debtRatio)} sans rien décider`} tone={after.debtRatio <= before.debtRatio ? 'bleu' : 'rouge'} />
              <Figure
                label={analysis.reached ? 'Marge sous le plafond' : 'Reste à trouver'}
                value={euros(analysis.reached ? Math.abs(after.balance - (DEFICIT_CEILING / 100) * board.aggregates.gdp) : analysis.remaining)}
                note={`plafond à ${DEFICIT_CEILING} % du PIB`}
                tone={analysis.reached ? 'bleu' : 'rouge'}
              />
            </div>
          </Section>

          <Section title="Ce que cela représente" lede={`Rapporté aux ${new Intl.NumberFormat('fr-FR').format(board.context.population)} habitants de la France.`}>
            <ul className="verdict-list">
              <Item
                figure={signed(analysis.effortPerCapita, 0, 1)}
                text="d’effort par habitant, sur l’année"
              />
              <Item
                figure={euros(analysis.expenditurePerCapita.after, 0)}
                text={`de dépense publique par habitant, contre ${euros(analysis.expenditurePerCapita.before, 0)} avant vos décisions`}
              />
              <Item figure={euros(analysis.debtPerCapita, 0)} text="de dette publique par habitant à la clôture" />
            </ul>
          </Section>

          {outcome.decisions.length > 0 && (
            <Section
              title="L’anatomie de votre effort"
              lede="D’où vient ce que vous avez trouvé, et à quoi chaque arbitrage équivaut."
            >
              <div className="split-bar" aria-hidden="true">
                {analysis.fromSpending !== 0 && (
                  <span
                    className="split-seg"
                    data-kind="depense"
                    style={{ flex: Math.abs(analysis.fromSpending) }}
                  />
                )}
                {analysis.fromRevenue !== 0 && (
                  <span className="split-seg" data-kind="recette" style={{ flex: Math.abs(analysis.fromRevenue) }} />
                )}
              </div>
              <div className="split-legend num">
                <span><i data-kind="depense" /> {signed(analysis.fromSpending)} sur la dépense</span>
                <span><i data-kind="recette" /> {signed(analysis.fromRevenue)} sur la recette</span>
              </div>

              <ul className="verdict-list">
                {analysis.byOrigin.map((o) => (
                  <Item
                    key={o.label}
                    figure={pct(o.share * 100, 0)}
                    text={`de l’effort porte sur « ${o.label} » (${signed(o.balanceEffect)})`}
                  />
                ))}
              </ul>

              <ul className="verdict-list">
                {analysis.equivalences
                  .filter((e) => e.yardstick)
                  .map((e) => (
                    <Item
                      key={e.decision.targetId}
                      figure={signed(e.decision.balanceEffect)}
                      text={`sur « ${e.decision.label} » — soit ${e.times.toFixed(1).replace('.', ',')} fois le budget de la mission « ${e.yardstick!.label} » (${euros(e.yardstick!.amount)})`}
                    />
                  ))}
              </ul>
            </Section>
          )}

          <Section
            title="La France comparée"
            lede={`Vos décisions déplacent la France parmi ses voisins. Données ${board.aggregates.year}, comptes nationaux harmonisés.`}
          >
            <PeerChart
              peers={board.context.peers}
              metric="expenditureRatio"
              title="Dépense publique, en % du PIB"
              franceValue={after.expenditureRatio}
              franceBaseline={before.expenditureRatio}
            />
            <PeerChart
              peers={board.context.peers}
              metric="revenueRatio"
              title="Recettes publiques, en % du PIB"
              franceValue={after.revenueRatio}
              franceBaseline={before.revenueRatio}
            />
          </Section>

          <CritiqueSection board={board} outcome={outcome} analysis={analysis} index={index} />

          <Section title="Points de vigilance">
            <ul className="flags">
              {analysis.flags.map((f) => (
                <li key={f.title} className="flag" data-tone={f.tone}>
                  <strong>{f.title}</strong>
                  <p>{f.body}</p>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <footer className="verdict-foot">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            revenir au budget
          </button>
        </footer>
      </div>
    </div>
  )
}

function Section({ title, lede, children }: { title: string; lede?: string; children: React.ReactNode }) {
  return (
    <section className="verdict-section">
      <h3 className="display verdict-section-title">{title}</h3>
      {lede && <p className="lede">{lede}</p>}
      {children}
    </section>
  )
}

function Figure({ label, value, note, tone }: { label: string; value: string; note: string; tone: 'bleu' | 'rouge' }) {
  return (
    <div className="verdict-figure">
      <div className="eyebrow">{label}</div>
      <strong className="num" style={{ color: `var(--${tone})` }}>{value}</strong>
      <div className="tile-sub num">{note}</div>
    </div>
  )
}

function Item({ figure, text }: { figure: string; text: string }) {
  return (
    <li>
      <span className="num verdict-item-figure">{figure}</span>
      <span>{text}</span>
    </li>
  )
}
