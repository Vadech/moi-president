import type { Indexed, Outcome, ResolvedDecision } from '../../lib/engine/index.ts'
import type { Board, BoardNode } from './board'

/** Plafond de déficit du pacte de stabilité, en points de PIB. */
export const DEFICIT_CEILING = -3
/** Plafond d'endettement du pacte de stabilité, en points de PIB. */
export const DEBT_CEILING = 60

export type Equivalence = {
  decision: ResolvedDecision
  /** Poste de taille comparable, servant de point de repère. */
  yardstick: { label: string; amount: number } | null
  /** Nombre de fois que l'effort couvre ce poste de repère. */
  times: number
}

export type Flag = {
  tone: 'alerte' | 'remarque'
  title: string
  body: string
}

export type Analysis = {
  reached: boolean
  /** Effort restant pour atteindre le plafond de déficit, en euros. */
  remaining: number
  /** Effort net rapporté à chaque habitant, en euros. */
  effortPerCapita: number
  expenditurePerCapita: { before: number; after: number }
  debtPerCapita: number
  /** Décomposition de l'effort entre baisses de dépense et hausses de recette. */
  fromSpending: number
  fromRevenue: number
  /** Part de l'effort porté par chaque sous-secteur ou catégorie de recette. */
  byOrigin: Array<{ label: string; balanceEffect: number; share: number }>
  equivalences: Equivalence[]
  flags: Flag[]
}

/**
 * Analyse les conséquences d'un budget soumis.
 *
 * Tout ce qui est produit ici reste de l'arithmétique sur des données publiées :
 * des divisions, des parts, des comparaisons entre postes existants. Aucune
 * projection de croissance, aucun effet de comportement — le jeu ne prétend pas
 * savoir ce qu'une coupe produirait dans l'économie réelle, seulement ce qu'elle
 * change dans les comptes.
 */
export function analyse(board: Board, outcome: Outcome, index: Map<string, Indexed>): Analysis {
  const { population } = board.context
  const gdp = board.aggregates.gdp

  const remaining = Math.max(0, (DEFICIT_CEILING / 100) * gdp - outcome.after.balance)
  const decisions = outcome.decisions

  const fromSpending = decisions.filter((d) => d.kind === 'depense').reduce((s, d) => s + d.balanceEffect, 0)
  const fromRevenue = decisions.filter((d) => d.kind === 'recette').reduce((s, d) => s + d.balanceEffect, 0)

  return {
    reached: outcome.after.balanceRatio >= DEFICIT_CEILING,
    remaining,
    effortPerCapita: outcome.netEffect / population,
    expenditurePerCapita: {
      before: outcome.before.expenditure / population,
      after: outcome.after.expenditure / population,
    },
    debtPerCapita: outcome.after.debt / population,
    fromSpending,
    fromRevenue,
    byOrigin: originBreakdown(decisions, index),
    equivalences: decisions.map((d) => equivalence(board, index, d)),
    flags: flags(board, outcome, remaining),
  }
}

/**
 * Répartit l'effort selon le poste racine dont relève chaque décision — les
 * trois sous-secteurs côté dépense, les grandes catégories côté recette.
 */
function originBreakdown(
  decisions: ResolvedDecision[],
  index: Map<string, Indexed>,
): Analysis['byOrigin'] {
  const totals = new Map<string, number>()
  for (const decision of decisions) {
    // On remonte jusqu'à la racine : c'est elle qui nomme l'origine de l'effort.
    let current = index.get(decision.targetId)
    let label = decision.label
    while (current?.parentId) {
      const parent = index.get(current.parentId)
      if (!parent) break
      label = parent.node.label
      current = parent
    }
    totals.set(label, (totals.get(label) ?? 0) + decision.balanceEffect)
  }

  const magnitude = [...totals.values()].reduce((s, v) => s + Math.abs(v), 0)
  return [...totals.entries()]
    .map(([label, balanceEffect]) => ({
      label,
      balanceEffect,
      share: magnitude === 0 ? 0 : Math.abs(balanceEffect) / magnitude,
    }))
    .sort((a, b) => b.share - a.share)
}

/**
 * Cherche un poste de taille comparable à l'effort consenti.
 *
 * « 18 milliards » reste abstrait. « Un peu plus que la mission Justice » situe
 * immédiatement l'ordre de grandeur, et le point de comparaison est un poste
 * réel du budget, pas une image inventée. Les postes de la lignée de la décision
 * sont écartés : se comparer à soi-même n'apprendrait rien.
 */
function equivalence(board: Board, index: Map<string, Indexed>, decision: ResolvedDecision): Equivalence {
  const effort = Math.abs(decision.balanceEffect)
  if (effort < 1e8) return { decision, yardstick: null, times: 0 }

  const excluded = new Set<string>([decision.targetId])
  let cursor = index.get(decision.targetId)
  while (cursor?.parentId) {
    excluded.add(cursor.parentId)
    cursor = index.get(cursor.parentId)
  }

  let best: { label: string; amount: number } | null = null
  let bestDistance = Infinity
  const visit = (nodes: BoardNode[]): void => {
    for (const node of nodes) {
      // Les missions offrent des repères que tout le monde peut nommer.
      if (node.kind === 'lolf-mission' && !excluded.has(node.id) && node.amount > 0) {
        const distance = Math.abs(Math.log(effort / node.amount))
        if (distance < bestDistance) {
          bestDistance = distance
          best = { label: node.label, amount: node.amount }
        }
      }
      if (node.children) visit(node.children)
    }
  }
  visit(board.spending)

  return { decision, yardstick: best, times: best ? effort / (best as { amount: number }).amount : 0 }
}

/**
 * Points de vigilance.
 *
 * Chacun est une constatation vérifiable sur les comptes — une part, un reste,
 * un dépassement de seuil — et jamais un jugement sur l'opportunité politique
 * d'un choix. Le jeu chiffre les conséquences ; il ne dit pas au joueur ce
 * qu'il aurait fallu faire.
 */
function flags(board: Board, outcome: Outcome, remaining: number): Flag[] {
  const out: Flag[] = []
  const { after, before, decisions, netEffect } = outcome

  for (const decision of decisions) {
    if ((decision.percent ?? 0) <= -50) {
      out.push({
        tone: 'alerte',
        title: `${decision.label} : ${Math.abs(decision.percent!)} % des crédits retirés`,
        body:
          `Il resterait ${fmtShort(decision.baseline + decision.delta)} pour l’ensemble de ce poste. ` +
          `Les rémunérations, les contrats en cours et les engagements déjà pris devraient tenir dans ce montant.`,
      })
    }
  }

  const spendingShare = decisions.filter((d) => d.kind === 'depense').reduce((s, d) => s + Math.abs(d.balanceEffect), 0)
  const total = decisions.reduce((s, d) => s + Math.abs(d.balanceEffect), 0)
  if (total > 0 && decisions.length > 1) {
    const ratio = spendingShare / total
    if (ratio > 0.95) {
      out.push({
        tone: 'remarque',
        title: 'Un budget porté par la seule dépense',
        body: 'La totalité de l’effort vient de baisses de dépense ; les recettes sont inchangées.',
      })
    } else if (ratio < 0.05) {
      out.push({
        tone: 'remarque',
        title: 'Un budget porté par les seules recettes',
        body: 'La totalité de l’effort vient de hausses de recette ; la dépense est inchangée.',
      })
    }
  }

  if (after.debtRatio > DEBT_CEILING) {
    out.push({
      tone: after.debtRatio > before.debtRatio ? 'alerte' : 'remarque',
      title: `Dette à ${after.debtRatio.toFixed(1).replace('.', ',')} % du PIB`,
      body:
        `Le plafond européen est de ${DEBT_CEILING} %. Tant que le solde reste négatif, la dette continue de croître ` +
        `d’un exercice à l’autre, quel que soit l’effort consenti sur l’année.`,
    })
  }

  if (remaining > 0 && netEffect > 0) {
    out.push({
      tone: 'remarque',
      title: `Il manque encore ${fmtShort(remaining)}`,
      body: `L’effort consenti couvre ${Math.round((netEffect / (netEffect + remaining)) * 100)} % du chemin vers le plafond de 3 % du PIB.`,
    })
  }

  out.push({
    tone: 'remarque',
    title: 'Ce que ce budget ne dit pas',
    body:
      'Les montants sont ceux d’un exercice unique. Une réforme dont le rendement s’étale sur dix ans apparaît ici ' +
      'comme un effet immédiat. Aucun effet sur la croissance, l’emploi ou l’assiette fiscale n’est simulé.',
  })

  void board
  return out
}

function fmtShort(euros: number): string {
  return `${(Math.abs(euros) / 1e9).toFixed(1).replace('.', ',')} Md€`
}
