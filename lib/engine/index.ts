import type { SourceRef } from '../types.ts'

/**
 * Le moteur ne réclame que la structure strictement nécessaire au calcul :
 * un identifiant, un intitulé, un montant et d'éventuels enfants. Il ignore
 * tout des sources et des métadonnées.
 *
 * Cette exigence minimale lui permet d'opérer indifféremment sur l'instantané
 * complet et sur la version compacte servie au navigateur, sans conversion.
 */
export type NodeLike = {
  id: string
  label: string
  kind: string
  amount: number
  children?: NodeLike[]
}

export type SimulationInput = {
  aggregates: { gdp: number; expenditure: number; revenue: number; balance: number; debt: number }
  spending: NodeLike[]
  revenue: NodeLike[]
}

/**
 * Une décision du joueur portant sur un poste de dépense ou de recette.
 *
 * Une décision s'exprime soit en pourcentage du poste visé, soit en montant
 * absolu. Le pourcentage est le mode naturel du débat public (« baisser les
 * dépenses de fonctionnement de 5 % »), le montant absolu celui des chiffrages
 * officiels (« supprimer cette niche : 3,2 Md€ »).
 */
export type Decision = {
  /** Identifiant du nœud visé dans l'arbre des dépenses ou des recettes. */
  targetId: string
  /** Variation relative, en points (−10 = « je coupe 10 % »). */
  percent?: number
  /** Variation absolue en euros. Prioritaire sur `percent` si les deux sont fournis. */
  euros?: number
  /** Justification affichée au joueur. */
  note?: string
  /** Chiffrage officiel adossé à la décision, lorsqu'il en existe un. */
  source?: SourceRef
}

/** Effet chiffré d'une décision, une fois résolue contre l'instantané. */
export type ResolvedDecision = Decision & {
  label: string
  kind: 'depense' | 'recette'
  /** Montant du poste avant décision. */
  baseline: number
  /** Variation appliquée, en euros (signée). */
  delta: number
  /** Amélioration du solde qui en résulte, en euros. */
  balanceEffect: number
}

export type Indicators = {
  expenditure: number
  revenue: number
  balance: number
  /** Dette à l'ouverture de l'exercice, avant absorption du solde. */
  openingDebt: number
  /** Dette projetée à la clôture : dette d'ouverture augmentée du déficit. */
  debt: number
  /** Solde en pourcentage du PIB. Négatif = déficit. */
  balanceRatio: number
  /** Dette de clôture en pourcentage du PIB. */
  debtRatio: number
  /** Dette d'ouverture en pourcentage du PIB, pour situer le point de départ. */
  openingDebtRatio: number
  expenditureRatio: number
  revenueRatio: number
}

export type Outcome = {
  before: Indicators
  after: Indicators
  decisions: ResolvedDecision[]
  /** Effet net de l'ensemble des décisions sur le solde, en euros. */
  netEffect: number
  warnings: string[]
}

/**
 * Postes verrouillés : flux qui transitent par le budget sans financer de
 * politique publique. Les couper n'économiserait rien — l'État se contenterait
 * de ne pas reverser un impôt qu'il a encaissé pour le compte d'autrui.
 */
const LOCKED = new Set(['S1311.mission.RD', 'S1311.mission.ZC'])

/**
 * Postes qui désignent le même impôt de deux points de vue.
 *
 * Un levier fiscal porte sur l'ensemble des administrations publiques ; la
 * ligne de recette correspondante ne retrace que la part revenant à l'État. Les
 * actionner tous les deux compterait deux fois la même recette. Le second est
 * donc refusé, comme l'est une coupe imbriquée dans une autre.
 */
const SAME_TAX: Array<readonly string[]> = [
  ['fisc.tva', 'S1311.recettes.recettes-fiscales.1601'],
  ['fisc.impot-revenu-menages', 'S1311.recettes.recettes-fiscales.1101'],
  ['fisc.impot-societes', 'S1311.recettes.recettes-fiscales.1301'],
  ['fisc.accises', 'S1311.recettes.recettes-fiscales.1501'],
]

/** Identifiants désignant le même impôt que celui passé en argument. */
export function sameTaxAs(id: string): string[] {
  const group = SAME_TAX.find((pair) => pair.includes(id))
  return group ? group.filter((other) => other !== id) : []
}

export type Indexed = {
  node: NodeLike
  kind: 'depense' | 'recette'
  /** Identifiant du poste englobant, absent à la racine. */
  parentId?: string
}

/**
 * Construit un index plat de tous les postes adressables, dépenses et recettes.
 *
 * Chaque entrée mémorise son parent : la hiérarchie n'est pas déductible des
 * identifiants, qui portent la nomenclature d'origine (une mission `…mission.DA`
 * a pour enfant un programme `…programme.146`) et non le chemin dans l'arbre.
 */
export function indexSnapshot(snapshot: SimulationInput): Map<string, Indexed> {
  const index = new Map<string, Indexed>()
  const walk = (nodes: NodeLike[], kind: 'depense' | 'recette', parentId?: string): void => {
    for (const n of nodes) {
      index.set(n.id, { node: n, kind, parentId })
      if (n.children) walk(n.children, kind, n.id)
    }
  }
  walk(snapshot.spending, 'depense')
  walk(snapshot.revenue, 'recette')
  return index
}

/** Remonte la chaîne des postes englobants, du parent immédiat à la racine. */
export function ancestors(index: Map<string, Indexed>, id: string): string[] {
  const out: string[] = []
  let current = index.get(id)?.parentId
  while (current) {
    out.push(current)
    current = index.get(current)?.parentId
  }
  return out
}

/**
 * Calcule les indicateurs à partir d'un couple dépenses/recettes.
 *
 * La dette affichée est toujours celle de CLÔTURE : la dette d'ouverture
 * augmentée du déficit de l'exercice. Appliquer la même convention à l'état
 * initial et à l'état simulé est indispensable — sinon, ne rien décider
 * afficherait déjà une dette en hausse, et le joueur croirait avoir aggravé
 * une situation à laquelle il n'a pas touché.
 */
function indicators(snapshot: SimulationInput, expenditure: number, revenue: number): Indicators {
  const { gdp } = snapshot.aggregates
  const balance = revenue - expenditure
  const openingDebt = snapshot.aggregates.debt
  const debt = openingDebt - balance
  return {
    expenditure,
    revenue,
    balance,
    openingDebt,
    debt,
    balanceRatio: (balance / gdp) * 100,
    debtRatio: (debt / gdp) * 100,
    openingDebtRatio: (openingDebt / gdp) * 100,
    expenditureRatio: (expenditure / gdp) * 100,
    revenueRatio: (revenue / gdp) * 100,
  }
}

/**
 * Applique un ensemble de décisions et recalcule les grands équilibres.
 *
 * Le calcul est délibérément comptable : un euro non dépensé améliore le solde
 * d'un euro. Aucun effet de retour sur la croissance, l'emploi ou l'assiette
 * fiscale n'est simulé. Ce choix n'est pas une simplification par paresse —
 * c'est la condition pour que chaque chiffre affiché reste traçable jusqu'à une
 * publication officielle. Les multiplicateurs budgétaires existent, mais leur
 * valeur est débattue, et les afficher comme des faits serait malhonnête.
 *
 * La dette de fin d'année est la dette initiale augmentée du déficit de
 * l'exercice — c'est la mécanique de l'accumulation, pas une prévision.
 */
export function applyDecisions(snapshot: SimulationInput, decisions: Decision[]): Outcome {
  const index = indexSnapshot(snapshot)
  const { expenditure, revenue } = snapshot.aggregates
  const before = indicators(snapshot, expenditure, revenue)

  const warnings: string[] = []
  const resolved: ResolvedDecision[] = []
  const seen = new Set<string>()

  let expenditureDelta = 0
  let revenueDelta = 0

  for (const decision of decisions) {
    const entry = index.get(decision.targetId)
    if (!entry) {
      warnings.push(`Poste inconnu, décision ignorée : ${decision.targetId}`)
      continue
    }
    if (LOCKED.has(decision.targetId)) {
      warnings.push(`« ${entry.node.label} » est un flux neutre : il ne peut pas être modifié.`)
      continue
    }
    if (seen.has(decision.targetId)) {
      warnings.push(`Plusieurs décisions visent « ${entry.node.label} » ; seule la première est retenue.`)
      continue
    }
    // Une décision sur un poste parent recouvre celles portant sur ses enfants :
    // les cumuler compterait deux fois la même économie.
    const lineage = new Set(ancestors(index, decision.targetId))
    const conflict =
      [...seen].some((id) => lineage.has(id)) ||
      [...seen].some((id) => ancestors(index, id).includes(decision.targetId))
    if (conflict) {
      warnings.push(`« ${entry.node.label} » recoupe une décision déjà prise sur un poste parent ou enfant ; elle est ignorée.`)
      continue
    }

    const duplicate = sameTaxAs(decision.targetId).find((id) => seen.has(id))
    if (duplicate) {
      warnings.push(
        `« ${entry.node.label} » désigne le même impôt qu’une décision déjà prise (${index.get(duplicate)?.node.label}) ; elle est ignorée pour ne pas compter deux fois la même recette.`,
      )
      continue
    }
    seen.add(decision.targetId)

    const baseline = entry.node.amount
    let delta = decision.euros ?? (baseline * (decision.percent ?? 0)) / 100

    // On ne peut pas supprimer plus que ce qui existe.
    if (baseline > 0 && delta < -baseline) {
      warnings.push(`« ${entry.node.label} » : coupe ramenée à 100 % du poste (${fmt(baseline)}).`)
      delta = -baseline
    }

    if (entry.kind === 'depense') expenditureDelta += delta
    else revenueDelta += delta

    resolved.push({
      ...decision,
      label: entry.node.label,
      kind: entry.kind,
      baseline,
      delta,
      // Une dépense en moins et une recette en plus améliorent toutes deux le solde.
      balanceEffect: entry.kind === 'depense' ? -delta : delta,
    })
  }

  const after = indicators(snapshot, expenditure + expenditureDelta, revenue + revenueDelta)

  return {
    before,
    after,
    decisions: resolved,
    netEffect: after.balance - before.balance,
    warnings,
  }
}

/**
 * Effort restant pour atteindre un objectif de solde exprimé en points de PIB.
 * Renvoie un montant positif tant qu'il reste des économies à trouver.
 */
export function gapToTarget(indicators: Indicators, snapshot: SimulationInput, targetRatio: number): number {
  const targetBalance = (targetRatio / 100) * snapshot.aggregates.gdp
  return Math.max(0, targetBalance - indicators.balance)
}

export function fmt(euros: number): string {
  const abs = Math.abs(euros)
  if (abs >= 1e9) return `${(euros / 1e9).toFixed(1)} Md€`
  if (abs >= 1e6) return `${(euros / 1e6).toFixed(0)} M€`
  return `${Math.round(euros)} €`
}
