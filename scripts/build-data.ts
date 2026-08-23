import { fetchAggregates, fetchCofog, fetchPeers, fetchPopulation, fetchSubsectorTotals, fetchTaxSystem } from './sources/eurostat.ts'
import { fetchEtatRevenue, fetchEtatSpending } from './sources/etat-lolf.ts'
import { md, writeGenerated } from './lib/http.ts'
import type { BudgetNode, Consolidation, FiscalSnapshot, RevenueNode, SubsectorCode } from '../lib/types.ts'

/**
 * Année des comptes nationaux servant de tableau de bord.
 * C'est le dernier exercice définitivement arrêté et publié par Eurostat ;
 * l'avancer suppose de vérifier que toutes les tables mobilisées sont à jour.
 */
const ACCOUNTS_YEAR = 2024

/** Exercice budgétaire dont on tire la nomenclature fine de l'État. */
const BUDGET_YEAR = 2025
const ETAT_SPENDING_DS = 'plf25-depenses-2025-selon-destination'
const ETAT_REVENUE_DS = 'plf25-recettes-du-budget-general'

async function main(): Promise<void> {
  process.stdout.write(`Construction de l'instantané (comptes ${ACCOUNTS_YEAR}, budget ${BUDGET_YEAR})\n`)

  const [aggregates, cofog, subsectorTotals, etatSpending, etatRevenue, population, peers, taxSystem] = await Promise.all([
    fetchAggregates(ACCOUNTS_YEAR),
    fetchCofog(ACCOUNTS_YEAR),
    fetchSubsectorTotals(ACCOUNTS_YEAR),
    fetchEtatSpending(ETAT_SPENDING_DS, `PLF ${BUDGET_YEAR} — Dépenses selon destination`, BUDGET_YEAR),
    fetchEtatRevenue(ETAT_REVENUE_DS, `PLF ${BUDGET_YEAR} — Recettes du budget général`, BUDGET_YEAR),
    fetchPopulation(ACCOUNTS_YEAR),
    fetchPeers(ACCOUNTS_YEAR),
    fetchTaxSystem(ACCOUNTS_YEAR),
  ])

  /**
   * Dépense de la Sécurité sociale et des collectivités, ventilée par fonction.
   *
   * Ces deux sous-secteurs n'ont pas, à ce stade, de nomenclature native chargée
   * (ONDAM pour l'une, comptes locaux pour l'autre). Plutôt que d'inventer une
   * décomposition, on reprend la ventilation fonctionnelle publiée par Eurostat :
   * elle est officielle, exhaustive, et boucle exactement sur le total du
   * sous-secteur. L'arbre de l'État, lui, est bien plus fin — cette asymétrie
   * est assumée et visible.
   */
  const fromCofog = (subsector: SubsectorCode): BudgetNode[] =>
    cofog
      .filter((e) => (e.bySubsector[subsector] ?? 0) > 0)
      .map((e) => ({
        id: `${subsector}.cofog.${e.code}`,
        label: e.label,
        subsector,
        kind: 'cofog-division',
        amount: e.bySubsector[subsector]!,
        source: e.source,
      }))
      .sort((a, b) => b.amount - a.amount)

  const spending: BudgetNode[] = [
    {
      id: 'S1311',
      label: 'État et organismes d’administration centrale',
      subsector: 'S1311',
      kind: 'sous-secteur',
      amount: subsectorTotals.S1311!.amount,
      source: subsectorTotals.S1311!.source,
      children: etatSpending,
    },
    {
      id: 'S1314',
      label: 'Administrations de sécurité sociale',
      subsector: 'S1314',
      kind: 'sous-secteur',
      amount: subsectorTotals.S1314!.amount,
      source: subsectorTotals.S1314!.source,
      children: fromCofog('S1314'),
    },
    {
      id: 'S1313',
      label: 'Administrations publiques locales',
      subsector: 'S1313',
      kind: 'sous-secteur',
      amount: subsectorTotals.S1313!.amount,
      source: subsectorTotals.S1313!.source,
      children: fromCofog('S1313'),
    },
  ]

  const sumOfSubsectors = spending.reduce((s, n) => s + n.amount, 0)
  const spendingConsolidation: Consolidation = {
    sumOfSubsectors,
    consolidatedTotal: aggregates.expenditure,
    adjustment: aggregates.expenditure - sumOfSubsectors,
  }

  /*
   * Les leviers fiscaux rejoignent l'arbre des recettes sous une racine propre.
   * Un point de taux effectif équivaut exactement à un pourcentage de la
   * recette — puisque recette = assiette × taux — si bien que le moteur les
   * traite comme n'importe quel autre poste, sans code particulier.
   */
  const revenue: RevenueNode[] = [
    ...etatRevenue,
    {
      id: 'fisc',
      label: 'Système fiscal',
      subsector: 'S1311',
      kind: 'systeme-fiscal',
      amount: taxSystem.reduce((sum, lever) => sum + lever.revenue, 0),
      source: taxSystem[0]!.sources[0]!,
      children: taxSystem.map((lever) => ({
        id: `fisc.${lever.id}`,
        label: lever.label,
        subsector: 'S1311' as const,
        kind: 'levier-fiscal',
        amount: lever.revenue,
        source: lever.sources[0]!,
      })),
    },
  ]

  const snapshot: FiscalSnapshot = {
    aggregates,
    taxSystem,
    context: {
      population: population.count,
      peers: peers.peers,
      sources: [population.source, ...peers.sources],
    },
    spending,
    revenue,
    spendingConsolidation,
    cofog,
    builtAt: new Date().toISOString(),
  }

  report(snapshot)
  // L'instantané complet reste l'artefact d'audit : lisible, chaque nœud
  // portant sa source en clair. L'application, elle, consomme une version
  // compacte où les sources sont dédupliquées.
  await writeGenerated('snapshot.json', snapshot)
  await writeGenerated('board.json', compact(snapshot))
}

/**
 * Compacte l'instantané pour le chargement navigateur.
 *
 * Chaque nœud porte la même poignée de références de source, répétées un
 * millier de fois — l'essentiel du poids du fichier. On les extrait dans une
 * table et les nœuds n'en gardent qu'un indice. La traçabilité est intacte,
 * le fichier divisé par plusieurs.
 */
function compact(snapshot: FiscalSnapshot): unknown {
  const sources: string[] = []
  const keyed = new Map<string, number>()
  const intern = (source: unknown): number => {
    const key = JSON.stringify(source)
    let i = keyed.get(key)
    if (i === undefined) {
      i = sources.length
      sources.push(key)
      keyed.set(key, i)
    }
    return i
  }
  const strip = (nodes: Array<BudgetNode | { id: string; label: string; amount: number; kind: string; source: unknown; children?: unknown[] }>): unknown[] =>
    nodes.map((n) => ({
      id: n.id,
      label: n.label,
      kind: n.kind,
      // Arrondi à l'euro : la précision infra-euro est du bruit de conversion.
      amount: Math.round(n.amount),
      src: intern(n.source),
      ...(n.children?.length ? { children: strip(n.children as never) } : {}),
    }))

  // Les sources des agrégats ne sont portées par aucun nœud : sans cet appel
  // explicite, elles manqueraient au colophon alors qu'elles fondent le
  // tableau de bord tout entier.
  for (const source of [
    ...snapshot.aggregates.sources,
    ...snapshot.context.sources,
    ...snapshot.taxSystem.flatMap((lever) => lever.sources),
  ]) {
    intern(source)
  }

  return {
    aggregates: snapshot.aggregates,
    context: snapshot.context,
    taxSystem: snapshot.taxSystem,
    spending: strip(snapshot.spending),
    revenue: strip(snapshot.revenue),
    spendingConsolidation: snapshot.spendingConsolidation,
    cofog: snapshot.cofog.map((c) => ({ ...c, source: undefined, src: intern(c.source) })),
    sources: sources.map((s) => JSON.parse(s)),
    builtAt: snapshot.builtAt,
  }
}

/** Journal de construction : rend visible tout écart entre sources. */
function report(s: FiscalSnapshot): void {
  const { aggregates: a, spendingConsolidation: c } = s
  const pct = (v: number) => `${((v / a.gdp) * 100).toFixed(1)} % du PIB`

  process.stdout.write(`
  PIB                ${md(a.gdp)}
  Dépenses APU       ${md(a.expenditure)}   ${pct(a.expenditure)}
  Recettes APU       ${md(a.revenue)}   ${pct(a.revenue)}
  Solde              ${md(a.balance)}   ${pct(a.balance)}
  Dette              ${md(a.debt)}   ${pct(a.debt)}

  Somme sous-secteurs  ${md(c.sumOfSubsectors)}
  Total consolidé      ${md(c.consolidatedTotal)}
  Flux internes        ${md(c.adjustment)}
`)

  const cofogSum = s.cofog.reduce((t, e) => t + e.amount, 0)
  const gap = cofogSum - a.expenditure
  if (Math.abs(gap) > 0.005 * a.expenditure) {
    throw new Error(`Écart COFOG/total supérieur au seuil toléré : ${md(gap)}`)
  }
  process.stdout.write(`  Écart COFOG / total  ${md(gap)}  (millésimes de tables différents)\n\n`)
}

await main()
