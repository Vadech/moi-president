import { fetchJson, RETRIEVED } from '../lib/http.ts'
import type { BudgetNode, RevenueNode, SourceRef } from '../../lib/types.ts'

const ODS = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets'

/** Une ligne de la nomenclature par destination du budget de l'État. */
type SpendRow = {
  typebudget: string
  mission: string
  libelle_mission: string
  programme: string
  libelle_programme: string
  action: string | null
  libelle_action: string | null
  sous_action: string | null
  libelle_sous_action: string | null
  credit_de_paiement: number | null
  autorisation_engagement: number | null
}

type RevenueRow = {
  type_de_recettes: string
  code_ligne_recettes: number | null
  libelle: string
  montant_recettes_plf: number | null
}

/**
 * Catégories de la nomenclature budgétaire, dans l'ordre d'affichage.
 * Le budget général porte l'essentiel de l'action publique ; les autres
 * catégories sont conservées pour que les totaux se bouclent.
 */
const BUDGET_TYPES: Record<string, string> = {
  BG: 'Budget général',
  CAS: 'Comptes d’affectation spéciale',
  CCF: 'Comptes de concours financiers',
  BA: 'Budgets annexes',
}

/**
 * Missions qui ne financent aucune politique publique et ne constituent donc
 * pas des leviers de décision.
 *
 * « Remboursements et dégrèvements » restitue aux contribuables un impôt trop
 * perçu : la comptabilité nationale la traite en moindre recette, pas en
 * dépense. « Avances aux collectivités » verse aux collectivités le produit des
 * impôts locaux que l'État recouvre pour leur compte : le compte est équilibré
 * par construction. Les rendre actionnables laisserait croire qu'on peut
 * « économiser » 280 Md€ en les supprimant, ce qui est faux.
 */
const PASS_THROUGH_MISSIONS = new Set(['RD', 'ZC'])

function ref(dataset: string, id: string, year: number): SourceRef {
  return {
    producer: 'dgfip-direction-du-budget',
    dataset,
    url: `${ODS}/${id}/`,
    retrieved: RETRIEVED,
    year,
  }
}

async function exportAll<T>(datasetId: string, label: string): Promise<T[]> {
  return fetchJson<T[]>(`${ODS}/${datasetId}/exports/json?limit=-1`, label)
}

/**
 * Construit l'arbre des dépenses de l'État :
 * catégorie budgétaire → mission → programme → action → sous-action.
 *
 * Les montants retenus sont les crédits de paiement (CP), c'est-à-dire les
 * sommes effectivement décaissables dans l'année — et non les autorisations
 * d'engagement (AE), qui peuvent porter sur plusieurs exercices. C'est le CP
 * qui pèse sur le solde de l'année, donc le seul agrégat cohérent avec le
 * tableau de bord du jeu.
 */
export async function fetchEtatSpending(datasetId: string, datasetLabel: string, year: number): Promise<BudgetNode[]> {
  const rows = await exportAll<SpendRow>(datasetId, `etat-depenses-${year}`)
  const source = ref(datasetLabel, datasetId, year)

  const roots = new Map<string, BudgetNode>()

  /** Récupère ou crée un nœud enfant, en agrégeant les montants au passage. */
  const upsert = (parent: BudgetNode | null, id: string, label: string, kind: string, amount: number): BudgetNode => {
    const bag = parent ? (parent.children ??= []) : null
    const existing = bag ? bag.find((n) => n.id === id) : roots.get(id)
    if (existing) {
      existing.amount += amount
      return existing
    }
    const node: BudgetNode = { id, label, subsector: 'S1311', kind, amount, source }
    if (bag) bag.push(node)
    else roots.set(id, node)
    return node
  }

  for (const row of rows) {
    const cp = row.credit_de_paiement ?? 0
    if (cp === 0) continue

    const tb = upsert(null, `S1311.${row.typebudget}`, BUDGET_TYPES[row.typebudget] ?? row.typebudget, 'categorie-budgetaire', cp)
    const mission = upsert(tb, `S1311.mission.${row.mission}`, row.libelle_mission, 'lolf-mission', cp)
    const prog = upsert(mission, `S1311.programme.${row.programme}`, row.libelle_programme, 'lolf-programme', cp)
    if (row.action) {
      const action = upsert(prog, `S1311.action.${row.action}`, row.libelle_action ?? row.action, 'lolf-action', cp)
      if (row.sous_action && row.sous_action !== row.action) {
        upsert(action, `S1311.sous-action.${row.sous_action}`, row.libelle_sous_action ?? row.sous_action, 'lolf-sous-action', cp)
      }
    }
  }

  const sorted = [...roots.values()].sort((a, b) => b.amount - a.amount)
  sortDeep(sorted)
  return sorted
}

function sortDeep(nodes: BudgetNode[]): void {
  nodes.sort((a, b) => b.amount - a.amount)
  for (const n of nodes) if (n.children) sortDeep(n.children)
}

/** Vrai si le nœud relève d'un flux neutre, non actionnable par le joueur. */
export function isPassThrough(node: BudgetNode): boolean {
  const code = node.id.split('.').pop() ?? ''
  return PASS_THROUGH_MISSIONS.has(code)
}

/**
 * Recettes du budget général, regroupées par grande catégorie.
 *
 * Attention à la lecture des prélèvements sur recettes (PSR) au profit des
 * collectivités et de l'Union européenne : la source les publie en valeur
 * positive, alors qu'ils viennent en DÉDUCTION des recettes de l'État. Le
 * chargement les bascule en négatif pour que la somme de l'arbre donne bien
 * les recettes nettes.
 */
export async function fetchEtatRevenue(datasetId: string, datasetLabel: string, year: number): Promise<RevenueNode[]> {
  const rows = await exportAll<RevenueRow>(datasetId, `etat-recettes-${year}`)
  const source = ref(datasetLabel, datasetId, year)

  const groups = new Map<string, RevenueNode>()
  for (const row of rows) {
    const raw = row.montant_recettes_plf ?? 0
    if (raw === 0) continue
    const isDeduction = row.type_de_recettes.startsWith('Prélèvement')
    const amount = isDeduction ? -raw : raw

    const groupId = `S1311.recettes.${slug(row.type_de_recettes)}`
    let group = groups.get(groupId)
    if (!group) {
      group = { id: groupId, label: row.type_de_recettes, subsector: 'S1311', kind: 'categorie-recette', amount: 0, source, children: [] }
      groups.set(groupId, group)
    }
    group.amount += amount
    group.children!.push({
      id: `${groupId}.${row.code_ligne_recettes ?? slug(row.libelle)}`,
      label: row.libelle,
      subsector: 'S1311',
      kind: 'ligne-recette',
      amount,
      source,
    })
  }

  const out = [...groups.values()].sort((a, b) => b.amount - a.amount)
  for (const g of out) g.children!.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
  return out
}

function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
}
