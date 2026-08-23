/**
 * Modèle de données de « Moi, Président ».
 *
 * Principe directeur : aucun montant n'existe dans ce jeu sans une référence
 * vérifiable vers la publication officielle dont il est tiré. Un chiffre sans
 * `SourceRef` est un bug, pas une approximation.
 *
 * Toutes les valeurs monétaires sont en EUROS COURANTS (pas en millions, pas en
 * milliards) et stockées en `number`. À l'échelle des finances publiques le plus
 * grand montant manipulé (~1,7e12) reste très en deçà de Number.MAX_SAFE_INTEGER
 * (~9,0e15), donc la précision entière est garantie.
 */

/** Référence vers la publication officielle d'où provient une donnée. */
export type SourceRef = {
  /** Identifiant du producteur : 'eurostat', 'dgfip', 'insee', 'ofgl', 'secu'… */
  producer: string
  /** Intitulé humain de la publication. */
  dataset: string
  /** URL directe vers la donnée ou sa fiche descriptive. */
  url: string
  /** Date de consultation, au format ISO (AAAA-MM-JJ). */
  retrieved: string
  /** Exercice comptable auquel le montant se rapporte. */
  year: number
}

/**
 * Sous-secteurs des administrations publiques, au sens de la comptabilité
 * nationale (SEC 2010). Le jeu raisonne d'abord par sous-secteur, car chacun
 * dispose d'une nomenclature native exacte — plutôt que par une ventilation
 * fonctionnelle qu'il faudrait reconstruire nous-mêmes.
 */
export const SUBSECTORS = {
  S1311: 'État et organismes divers d’administration centrale',
  S1313: 'Administrations publiques locales',
  S1314: 'Administrations de sécurité sociale',
} as const

export type SubsectorCode = keyof typeof SUBSECTORS

/**
 * Nœud de l'arbre budgétaire. L'arbre est volontairement récursif et agnostique
 * de la nomenclature : il porte aussi bien une mission LOLF, une branche de la
 * Sécurité sociale qu'un agrégat de dépense locale.
 */
export type BudgetNode = {
  /** Identifiant stable et unique dans tout l'arbre (ex. 'S1311.mission.DA'). */
  id: string
  /** Intitulé officiel, tel que publié. */
  label: string
  /** Sous-secteur de rattachement. */
  subsector: SubsectorCode
  /** Nomenclature d'origine : 'lolf-mission', 'lolf-programme', 'ondam'… */
  kind: string
  /** Montant en euros courants. Pour un nœud parent, doit égaler la somme des enfants. */
  amount: number
  /** Provenance du montant. */
  source: SourceRef
  /** Effectifs en équivalents temps plein travaillé, lorsque la donnée existe. */
  etpt?: number
  children?: BudgetNode[]
}

/**
 * Levier fiscal : un prélèvement rapporté à l'assiette économique sur laquelle
 * il pèse.
 *
 * Les curseurs du jeu portent sur le TAUX EFFECTIF — la recette divisée par
 * l'assiette — et non sur les taux légaux. La répartition d'un impôt entre ses
 * différents taux légaux (20 %, 10 %, 5,5 %… pour la TVA) n'est pas publiée
 * dans les données ouvertes ingérées ici ; la reconstituer reviendrait à
 * fabriquer un chiffre. Le taux effectif, lui, se déduit de deux montants
 * publiés, et sa variation se traduit exactement en euros.
 */
export type TaxLever = {
  id: string
  label: string
  description: string
  /** Qui acquitte le prélèvement, pour rendre visible sur qui pèsent les choix. */
  incidence: 'menages' | 'entreprises'
  /** Taux légaux, cités pour situer le taux effectif — ils n'entrent dans aucun calcul. */
  statutory?: string
  revenue: number
  base: number
  baseLabel: string
  /** Recette rapportée à l'assiette, en pourcentage. */
  effectiveRate: number
  sources: SourceRef[]
}

/** Recette publique : prélèvement obligatoire ou autre ressource. */
export type RevenueNode = {
  id: string
  label: string
  subsector: SubsectorCode
  kind: string
  amount: number
  source: SourceRef
  children?: RevenueNode[]
}

/** Agrégats macro-budgétaires de l'ensemble des administrations publiques. */
export type Aggregates = {
  year: number
  /** Produit intérieur brut en euros courants. */
  gdp: number
  /** Dépense totale des APU (TE), consolidée. */
  expenditure: number
  /** Recette totale des APU (TR), consolidée. */
  revenue: number
  /** Capacité (+) ou besoin (−) de financement, au sens de Maastricht. */
  balance: number
  /** Dette brute consolidée au sens de Maastricht. */
  debt: number
  sources: SourceRef[]
}

/**
 * Écart de consolidation entre la somme des sous-secteurs et le total APU.
 *
 * Les transferts entre administrations (dotations de l'État aux collectivités,
 * subventions d'équilibre aux régimes de retraite…) sont comptés une fois dans
 * chaque sous-secteur mais une seule fois dans le total. Cet écart est affiché
 * au joueur, jamais absorbé silencieusement : le masquer reviendrait à laisser
 * croire que les sous-secteurs s'additionnent, ce qui est faux.
 */
export type Consolidation = {
  sumOfSubsectors: number
  consolidatedTotal: number
  /** Négatif : montant des flux internes neutralisés. */
  adjustment: number
}

/**
 * Éléments de mise en perspective. Ils ne servent à aucun calcul de solde :
 * ils traduisent les milliards en grandeurs que le joueur peut se représenter,
 * et situent la France parmi ses voisins.
 */
export type Context = {
  /** Population au 1er janvier de l'exercice. */
  population: number
  peers: PeerRatios[]
  sources: SourceRef[]
}

export type PeerRatios = {
  code: string
  label: string
  expenditureRatio: number
  revenueRatio: number
  debtRatio: number
}

/** Instantané complet des finances publiques, servi à l'application. */
export type FiscalSnapshot = {
  aggregates: Aggregates
  context: Context
  taxSystem: TaxLever[]
  spending: BudgetNode[]
  revenue: RevenueNode[]
  spendingConsolidation: Consolidation
  /** Vue fonctionnelle COFOG, reprise telle quelle d'Eurostat (aucun remapping). */
  cofog: CofogEntry[]
  builtAt: string
}

export type CofogEntry = {
  code: string
  label: string
  amount: number
  /** Ventilation par sous-secteur, lorsqu'Eurostat la publie. */
  bySubsector: Partial<Record<SubsectorCode, number>>
  source: SourceRef
}
