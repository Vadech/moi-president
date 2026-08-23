'use client'

import { useState } from 'react'
import type { Decision } from '../../lib/engine/index.ts'
import type { BoardNode } from '../lib/board'
import { euros, pct, signed } from '../lib/board'
import type { RolledUp } from '../lib/changes'

/** Postes qui transitent sans financer d'action publique — non modifiables. */
const LOCKED = new Set(['S1311.mission.RD', 'S1311.mission.ZC'])

type Props = {
  nodes: BoardNode[]
  kind: 'depense' | 'recette'
  decisions: Map<string, Decision>
  onChange: (id: string, percent: number | null) => void
  /** Identifiants dont un ascendant ou descendant porte déjà une décision. */
  blocked: Set<string>
  /** Effet cumulé des décisions prises dans chaque poste et sa descendance. */
  rolled: Map<string, RolledUp>
}

export default function Ledger({ nodes, kind, decisions, onChange, blocked, rolled }: Props) {
  const scale = Math.max(...nodes.map((n) => Math.abs(n.amount)), 1)
  return (
    <div className="ledger">
      {nodes.map((node) => (
        <Row
          key={node.id}
          node={node}
          depth={0}
          scale={scale}
          kind={kind}
          decisions={decisions}
          onChange={onChange}
          blocked={blocked}
          rolled={rolled}
        />
      ))}
    </div>
  )
}

function Row({
  node,
  depth,
  scale,
  kind,
  decisions,
  onChange,
  blocked,
  rolled,
}: {
  node: BoardNode
  depth: number
  scale: number
  kind: 'depense' | 'recette'
} & Pick<Props, 'decisions' | 'onChange' | 'blocked' | 'rolled'>) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)

  const hasChildren = Boolean(node.children?.length)
  const locked = LOCKED.has(node.id)
  const decision = decisions.get(node.id)
  const covered = blocked.has(node.id)

  const change = rolled.get(node.id)
  const delta = change?.delta ?? 0
  const touched = Boolean(change)
  // Une décision portée par un poste plus bas, invisible tant qu'il est replié.
  const inherited = touched && !decision

  const amount = node.amount
  const updated = amount + delta

  /*
   * La couleur dit l'effet sur le solde, jamais le sens du montant. Couper une
   * dépense la fait baisser mais améliore le solde : l'afficher en rouge parce
   * que le montant diminue contredirait tout le reste de l'interface, où le
   * bleu signale une ressource et le rouge un manque.
   */
  const tone = (change?.balanceEffect ?? 0) >= 0 ? 'ameliore' : 'degrade'

  /*
   * Les filets sont cadrés sur le poste parent, non sur le plus gros poste de
   * l'écran. Rapportée aux 777 Md€ de la Sécurité sociale, une coupe de 18 Md€
   * dans la Défense occuperait deux pixels : invisible, donc inutile.
   */
  const width = (value: number) => Math.max(0.5, (Math.abs(value) / scale) * 100)
  const childScale = Math.max(...(node.children ?? []).map((c) => Math.abs(c.amount)), 1)

  return (
    <>
      <div
        className={`row row-depth-${depth}${touched ? ' row-touched' : ''}`}
        style={{ paddingLeft: `${depth * 1.15}rem` }}
        data-node={node.id}
      >
        <button
          type="button"
          className="chevron"
          aria-expanded={open}
          aria-label={hasChildren ? `Déplier ${node.label}` : node.label}
          disabled={!hasChildren}
          onClick={() => setOpen((v) => !v)}
          style={{ background: 'none', border: 0, cursor: hasChildren ? 'pointer' : 'default', font: 'inherit' }}
        >
          <span className={open ? 'chevron open' : 'chevron'} style={{ display: 'inline-block' }}>
            {hasChildren ? '▶' : '·'}
          </span>
        </button>

        <span className="row-label">
          <span className="row-name-line">
            <span className={locked ? 'row-name locked' : 'row-name'} title={node.label}>
              {node.label}
            </span>
            {locked && <span className="eyebrow">flux neutre</span>}
            {decision && (
              <span className="tag" data-tone={tone}>
                {decision.percent! > 0 ? '+' : '−'}
                {pct(Math.abs(decision.percent!), 0)}
              </span>
            )}
            {/* Sur un poste replié, seul ce compteur signale ce qui a été décidé dessous. */}
            {inherited && !open && (
              <span className="tag" data-tone="cumul">
                {change!.count} décision{change!.count > 1 ? 's' : ''} · {signed(change!.balanceEffect)}
              </span>
            )}
          </span>

          <span className="row-bar-track">
            <span className="row-bar" style={{ width: `${width(updated)}%`, background: amount < 0 ? 'var(--rouge)' : undefined }} />
            {touched && (
              <span
                className="row-bar-change"
                data-tone={tone}
                style={{
                  left: `${width(Math.min(Math.abs(amount), Math.abs(updated)))}%`,
                  width: `${Math.abs(width(amount) - width(updated))}%`,
                }}
              />
            )}
          </span>
        </span>

        <span className="row-figures">
          {touched ? (
            <>
              <span className="row-amount num row-amount-old">{euros(amount)}</span>
              <span className="row-arrow" aria-hidden="true">→</span>
              <span className="row-amount num" data-tone={tone}>
                {euros(updated)}
              </span>
            </>
          ) : (
            <span className="row-amount num">{euros(amount)}</span>
          )}

          {!locked && (
            <button
              type="button"
              className="btn btn-tight"
              style={{ opacity: covered ? 0.35 : 1 }}
              disabled={covered}
              title={covered ? 'Un poste parent ou enfant porte déjà une décision' : 'Décider sur ce poste'}
              onClick={() => setEditing((v) => !v)}
            >
              {decision ? 'modifier' : '±'}
            </button>
          )}
        </span>
      </div>

      {editing && !locked && (
        <Control
          node={node}
          kind={kind}
          percent={decision?.percent ?? 0}
          onChange={(p) => onChange(node.id, p)}
          onClose={() => setEditing(false)}
        />
      )}

      {open &&
        node.children?.map((child) => (
          <Row
            key={child.id}
            node={child}
            depth={depth + 1}
            scale={childScale}
            kind={kind}
            decisions={decisions}
            onChange={onChange}
            blocked={blocked}
            rolled={rolled}
          />
        ))}
    </>
  )
}

/** Curseur de décision, inséré sous la ligne concernée. */
function Control({
  node,
  kind,
  percent,
  onChange,
  onClose,
}: {
  node: BoardNode
  kind: 'depense' | 'recette'
  percent: number
  onChange: (percent: number | null) => void
  onClose: () => void
}) {
  const delta = (node.amount * percent) / 100
  const effect = kind === 'depense' ? -delta : delta

  return (
    <div className="panel control">
      <div className="eyebrow">{kind === 'depense' ? 'Ajuster cette dépense' : 'Ajuster cette recette'}</div>

      <input
        className="slider"
        type="range"
        min={-100}
        max={50}
        step={1}
        value={percent}
        aria-label={`Variation de ${node.label}, en pourcentage`}
        onChange={(e) => onChange(Number(e.target.value))}
      />

      <div className="control-readout">
        <span className="num" style={{ fontSize: '1.3rem' }}>
          {percent > 0 ? '+' : ''}
          {pct(percent, 0)}
        </span>
        <span className="num" style={{ color: 'var(--paper-dim)' }}>
          {euros(node.amount)} → {euros(node.amount + delta)}
        </span>
        <span className="num" style={{ color: effect >= 0 ? 'var(--bleu)' : 'var(--rouge)' }}>
          solde&nbsp;{signed(effect)}
        </span>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem' }}>
        <button type="button" className="btn" onClick={() => { onChange(null); onClose() }}>
          annuler
        </button>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          valider
        </button>
      </div>
    </div>
  )
}
