import { ancestors, type Indexed, type ResolvedDecision } from '../../lib/engine/index.ts'

/** Effet cumulé des décisions prises à l'intérieur d'un poste et de sa descendance. */
export type RolledUp = {
  /** Nombre de décisions situées dans ce poste ou en dessous. */
  count: number
  /** Variation cumulée du montant du poste, en euros. */
  delta: number
  /** Amélioration du solde qui en résulte, en euros. */
  balanceEffect: number
}

/**
 * Fait remonter chaque décision le long de sa lignée.
 *
 * Sans cette agrégation, replier un poste ferait disparaître de l'écran les
 * décisions prises en dessous : le joueur perdrait la trace de ses propres
 * arbitrages dès qu'il referme une branche. Chaque ascendant porte donc le
 * cumul de ce qui a été décidé sous lui.
 */
export function rollUp(index: Map<string, Indexed>, decisions: ResolvedDecision[]): Map<string, RolledUp> {
  const out = new Map<string, RolledUp>()

  const add = (id: string, decision: ResolvedDecision): void => {
    const entry = out.get(id) ?? { count: 0, delta: 0, balanceEffect: 0 }
    entry.count += 1
    entry.delta += decision.delta
    entry.balanceEffect += decision.balanceEffect
    out.set(id, entry)
  }

  for (const decision of decisions) {
    add(decision.targetId, decision)
    for (const ancestorId of ancestors(index, decision.targetId)) add(ancestorId, decision)
  }

  return out
}

/**
 * Chemin menant à un poste, du sous-secteur jusqu'à son parent immédiat.
 *
 * « Défense » seul ne situe rien ; « État › Budget général › Défense » dit d'où
 * vient l'économie. Le poste lui-même est exclu, puisqu'il est déjà affiché.
 */
export function pathLabels(index: Map<string, Indexed>, id: string): string[] {
  return ancestors(index, id)
    .map((ancestorId) => index.get(ancestorId)?.node.label ?? '')
    .filter(Boolean)
    .reverse()
}
