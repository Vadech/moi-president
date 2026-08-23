'use client'

import { useState } from 'react'
import type { Decision } from '../../lib/engine/index.ts'
import type { BoardNode } from '../lib/board'
import { euros, pct, signed } from '../lib/board'

/** Postes qui transitent sans financer d'action publique — non modifiables. */
const LOCKED = new Set(['S1311.mission.RD', 'S1311.mission.ZC'])

type Props = {
  nodes: BoardNode[]
  kind: 'depense' | 'recette'
  decisions: Map<string, Decision>
  onChange: (id: string, percent: number | null) => void
  /** Identifiants dont un ascendant ou descendant porte déjà une décision. */
  blocked: Set<string>
}

export default function Ledger({ nodes, kind, decisions, onChange, blocked }: Props) {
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
}: {
  node: BoardNode
  depth: number
  scale: number
  kind: 'depense' | 'recette'
} & Pick<Props, 'decisions' | 'onChange' | 'blocked'>) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)

  const hasChildren = Boolean(node.children?.length)
  const locked = LOCKED.has(node.id)
  const decision = decisions.get(node.id)
  const covered = blocked.has(node.id)

  const percent = decision?.percent ?? 0
  const delta = (node.amount * percent) / 100

  return (
    <>
      <div
        className={`row row-depth-${depth}`}
        style={{ paddingLeft: `${depth * 1.15}rem` }}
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
          <span className={locked ? 'row-name locked' : 'row-name'} title={node.label}>
            {node.label}
            {locked && <span className="eyebrow" style={{ marginLeft: '0.6rem' }}>flux neutre</span>}
          </span>
          <span
            className="row-bar"
            style={{
              width: `${Math.max(1, (Math.abs(node.amount) / scale) * 100)}%`,
              background: node.amount < 0 ? 'var(--rouge)' : undefined,
            }}
          />
        </span>

        <span style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span className="row-amount num">{euros(node.amount)}</span>
          {decision && (
            <span className="num" style={{ fontSize: '0.8rem', color: delta < 0 ? 'var(--rouge)' : 'var(--bleu)' }}>
              {signed(delta)}
            </span>
          )}
          {!locked && (
            <button
              type="button"
              className="btn"
              style={{ padding: '0.15rem 0.5rem', opacity: covered ? 0.35 : 1 }}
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
          percent={percent}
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
            scale={scale}
            kind={kind}
            decisions={decisions}
            onChange={onChange}
            blocked={blocked}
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
    <div className="panel" style={{ margin: '0.5rem 0 0.9rem', borderLeft: '2px solid var(--bleu)' }}>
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

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'baseline', justifyContent: 'space-between' }}>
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
