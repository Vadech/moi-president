import { fetchJson, RETRIEVED } from '../lib/http.ts'
import type { Aggregates, CofogEntry, SourceRef, SubsectorCode } from '../../lib/types.ts'

const API = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data'

/** Réponse Eurostat au format JSON-stat 2.0, réduite aux champs que nous lisons. */
type JsonStat = {
  label: string
  id: string[]
  size: number[]
  dimension: Record<string, { label: string; category: { index: Record<string, number>; label: Record<string, string> } }>
  value: Record<string, number>
}

/**
 * Décode une réponse JSON-stat en lignes plates.
 *
 * JSON-stat indexe les valeurs par un entier unique correspondant à la position
 * dans l'hypercube aplati (ordre « row-major » suivant `id`/`size`). On inverse
 * cette indexation pour retrouver la combinaison de modalités de chaque valeur.
 */
function decode(js: JsonStat): Array<{ keys: Record<string, string>; value: number }> {
  const dims = js.id
  const sizes = js.size
  // Poids positionnel de chaque dimension, calculé de droite à gauche.
  const strides: number[] = new Array(dims.length)
  let acc = 1
  for (let i = dims.length - 1; i >= 0; i--) {
    strides[i] = acc
    acc *= sizes[i]!
  }
  // Index inverse : position numérique → code de modalité, pour chaque dimension.
  const byPos = dims.map((d) => {
    const out: string[] = []
    for (const [code, pos] of Object.entries(js.dimension[d]!.category.index)) out[pos] = code
    return out
  })

  return Object.entries(js.value).map(([flat, value]) => {
    let rest = Number(flat)
    const keys: Record<string, string> = {}
    for (let i = 0; i < dims.length; i++) {
      const pos = Math.floor(rest / strides[i]!)
      rest -= pos * strides[i]!
      keys[dims[i]!] = byPos[i]![pos]!
    }
    return { keys, value }
  })
}

function ref(dataset: string, url: string, year: number, table: string): SourceRef {
  return {
    producer: 'eurostat',
    dataset: `Eurostat — ${dataset} (${table})`,
    url,
    retrieved: RETRIEVED,
    year,
  }
}

/** Eurostat publie en millions d'euros ; le jeu raisonne en euros. */
const MIO = 1e6

export async function fetchAggregates(year: number): Promise<Aggregates> {
  const mainUrl = `${API}/gov_10a_main?format=JSON&lang=fr&geo=FR&time=${year}&unit=MIO_EUR&sector=S13&na_item=TE&na_item=TR&na_item=B9`
  const debtUrl = `${API}/gov_10dd_edpt1?format=JSON&lang=fr&geo=FR&time=${year}&unit=MIO_EUR&sector=S13&na_item=GD`
  const gdpUrl = `${API}/nama_10_gdp?format=JSON&lang=fr&geo=FR&time=${year}&unit=CP_MEUR&na_item=B1GQ`

  const [main, debt, gdp] = await Promise.all([
    fetchJson<JsonStat>(mainUrl, `eurostat-gov_10a_main-${year}`),
    fetchJson<JsonStat>(debtUrl, `eurostat-gov_10dd_edpt1-${year}`),
    fetchJson<JsonStat>(gdpUrl, `eurostat-nama_10_gdp-${year}`),
  ])

  const pick = (js: JsonStat, item: string): number => {
    const row = decode(js).find((r) => r.keys['na_item'] === item)
    if (!row) throw new Error(`Eurostat : agrégat ${item} introuvable pour ${year}`)
    return row.value * MIO
  }

  return {
    year,
    gdp: pick(gdp, 'B1GQ'),
    expenditure: pick(main, 'TE'),
    revenue: pick(main, 'TR'),
    balance: pick(main, 'B9'),
    debt: pick(debt, 'GD'),
    sources: [
      ref('Comptes des administrations publiques', mainUrl, year, 'gov_10a_main'),
      ref('Dette publique notifiée', debtUrl, year, 'gov_10dd_edpt1'),
      ref('PIB et principaux agrégats', gdpUrl, year, 'nama_10_gdp'),
    ],
  }
}

/**
 * Dépense publique par fonction (COFOG), pour l'ensemble des APU et par
 * sous-secteur.
 *
 * Cette ventilation est reprise telle quelle : nous ne reconstruisons à aucun
 * moment une correspondance entre missions budgétaires et fonctions COFOG. Une
 * telle table de passage existe, mais l'établir nous-mêmes reviendrait à
 * fabriquer des chiffres — or le jeu n'affiche que des chiffres publiés.
 */
export async function fetchCofog(year: number): Promise<CofogEntry[]> {
  const sectors: Array<'S13' | SubsectorCode> = ['S13', 'S1311', 'S1313', 'S1314']
  const url =
    `${API}/gov_10a_exp?format=JSON&lang=fr&geo=FR&time=${year}&unit=MIO_EUR&na_item=TE` +
    sectors.map((s) => `&sector=${s}`).join('')

  const js = await fetchJson<JsonStat>(url, `eurostat-gov_10a_exp-${year}`)
  const labels = js.dimension['cofog99']!.category.label
  const source = ref('Dépenses publiques par fonction', url, year, 'gov_10a_exp')

  const entries = new Map<string, CofogEntry>()
  for (const { keys, value } of decode(js)) {
    const code = keys['cofog99']!
    // Les divisions COFOG de premier niveau (GF01…GF10) suffisent : les groupes
    // détaillés (GF1001…) sont incomplets pour la France certaines années.
    if (code === 'TOTAL' || code.length !== 4) continue
    const amount = value * MIO
    const entry = entries.get(code) ?? { code, label: labels[code] ?? code, amount: 0, bySubsector: {}, source }
    const sector = keys['sector']!
    if (sector === 'S13') entry.amount = amount
    else entry.bySubsector[sector as SubsectorCode] = amount
    entries.set(code, entry)
  }

  return [...entries.values()].filter((e) => e.amount > 0).sort((a, b) => b.amount - a.amount)
}

/** Dépense totale de chaque sous-secteur, avant consolidation des flux croisés. */
export async function fetchSubsectorTotals(year: number): Promise<Record<SubsectorCode, { amount: number; source: SourceRef }>> {
  const url =
    `${API}/gov_10a_main?format=JSON&lang=fr&geo=FR&time=${year}&unit=MIO_EUR&na_item=TE` +
    ['S1311', 'S1313', 'S1314'].map((s) => `&sector=${s}`).join('')
  const js = await fetchJson<JsonStat>(url, `eurostat-gov_10a_main-subsectors-${year}`)
  const source = ref('Comptes des administrations publiques', url, year, 'gov_10a_main')

  const out = {} as Record<SubsectorCode, { amount: number; source: SourceRef }>
  for (const { keys, value } of decode(js)) {
    out[keys['sector'] as SubsectorCode] = { amount: value * MIO, source }
  }
  return out
}

/**
 * Population au 1er janvier.
 *
 * Sert à traduire les milliards en euros par habitant. Un arbitrage de 18 Md€
 * ne parle à personne ; 262 € par habitant, si.
 */
export async function fetchPopulation(year: number): Promise<{ count: number; source: SourceRef }> {
  const url = `${API}/demo_pjan?format=JSON&lang=fr&geo=FR&time=${year}&sex=T&age=TOTAL`
  const js = await fetchJson<JsonStat>(url, `eurostat-demo_pjan-${year}`)
  const row = decode(js)[0]
  if (!row) throw new Error(`Eurostat : population introuvable pour ${year}`)
  return { count: row.value, source: ref('Population au 1er janvier', url, year, 'demo_pjan') }
}

/** Un pays de comparaison, avec ses grands ratios de finances publiques. */
export type Peer = {
  code: string
  label: string
  /** Dépense publique en pourcentage du PIB. */
  expenditureRatio: number
  /** Recette publique en pourcentage du PIB. */
  revenueRatio: number
  /** Dette brute consolidée en pourcentage du PIB. */
  debtRatio: number
}

/**
 * Voisins européens retenus : la moyenne de l'Union, les trois autres grandes
 * économies de la zone euro, et deux modèles souvent invoqués dans le débat
 * français — l'un réputé frugal, l'autre réputé social-démocrate.
 */
const PEER_CODES = ['EU27_2020', 'DE', 'IT', 'ES', 'NL', 'SE'] as const

export async function fetchPeers(year: number): Promise<{ peers: Peer[]; sources: SourceRef[] }> {
  const geos = ['FR', ...PEER_CODES].map((g) => `&geo=${g}`).join('')
  const mainUrl = `${API}/gov_10a_main?format=JSON&lang=fr&time=${year}&unit=PC_GDP&sector=S13&na_item=TE&na_item=TR${geos}`
  const debtUrl = `${API}/gov_10dd_edpt1?format=JSON&lang=fr&time=${year}&unit=PC_GDP&sector=S13&na_item=GD${geos}`

  const [main, debt] = await Promise.all([
    fetchJson<JsonStat>(mainUrl, `eurostat-peers-main-${year}`),
    fetchJson<JsonStat>(debtUrl, `eurostat-peers-debt-${year}`),
  ])

  const labels = main.dimension['geo']!.category.label
  const byGeo = new Map<string, Partial<Peer>>()
  const put = (geo: string, patch: Partial<Peer>): void => {
    byGeo.set(geo, { ...byGeo.get(geo), ...patch })
  }

  for (const { keys, value } of decode(main)) {
    const geo = keys['geo']!
    put(geo, keys['na_item'] === 'TE' ? { expenditureRatio: value } : { revenueRatio: value })
  }
  for (const { keys, value } of decode(debt)) put(keys['geo']!, { debtRatio: value })

  const peers = ['FR', ...PEER_CODES]
    .map((code) => {
      const found = byGeo.get(code)
      if (!found?.expenditureRatio || !found.revenueRatio || !found.debtRatio) return null
      return { code, label: labels[code] ?? code, ...found } as Peer
    })
    .filter((p): p is Peer => p !== null)

  return {
    peers,
    sources: [
      ref('Comptes des administrations publiques', mainUrl, year, 'gov_10a_main'),
      ref('Dette publique notifiée', debtUrl, year, 'gov_10dd_edpt1'),
    ],
  }
}

/**
 * Description d'un levier fiscal : le prélèvement, et l'assiette sur laquelle
 * il pèse.
 *
 * Le jeu ne peut pas faire porter les curseurs sur les taux légaux (20 %, 10 %,
 * 5,5 %… pour la TVA) : la répartition de la recette entre ces taux n'est pas
 * publiée dans les données ouvertes que nous ingérons, et l'inventer
 * contredirait la règle du projet. Les curseurs portent donc sur le TAUX
 * EFFECTIF — la recette rapportée à son assiette économique — dont la variation
 * se traduit exactement en euros, sans hypothèse.
 */
type LeverSpec = {
  id: string
  label: string
  /** Ce que le levier recouvre, en langue claire. */
  description: string
  /** Code Eurostat de la recette (table gov_10a_taxag). */
  yieldCode: string
  /** Recettes à retrancher, quand le code retenu en englobe d'autres. */
  minusCodes?: string[]
  /** Code Eurostat de l'assiette (table nama_10_gdp). */
  baseCode: string
  baseLabel: string
  /** Qui l'acquitte, pour que le joueur voie sur qui pèsent ses choix. */
  incidence: 'menages' | 'entreprises'
  /** Taux légaux, cités pour situer le taux effectif sans servir au calcul. */
  statutory?: string
}

/**
 * Les sept leviers couvrent l'essentiel des prélèvements obligatoires français.
 * Chacun rapporte une recette publiée à une assiette publiée : aucun des deux
 * termes n'est estimé.
 */
const LEVERS: LeverSpec[] = [
  {
    id: 'tva',
    label: 'Taxe sur la valeur ajoutée',
    description: 'Prélevée sur la consommation, à des taux légaux différents selon les biens et services.',
    yieldCode: 'D211',
    baseCode: 'P31_S14',
    baseLabel: 'Consommation finale des ménages',
    incidence: 'menages',
    statutory: '20 % · 10 % · 5,5 % · 2,1 %',
  },
  {
    id: 'accises',
    label: 'Accises et autres impôts sur les produits',
    description: 'Carburants, tabac, alcool, électricité — la fiscalité assise sur des consommations particulières.',
    yieldCode: 'D214',
    baseCode: 'P31_S14',
    baseLabel: 'Consommation finale des ménages',
    incidence: 'menages',
  },
  {
    id: 'impot-revenu-menages',
    label: 'Impôts sur le revenu des ménages',
    description:
      'Impôt sur le revenu et contribution sociale généralisée réunis : la comptabilité nationale les classe ensemble.',
    yieldCode: 'D51A',
    baseCode: 'D1',
    baseLabel: 'Rémunération des salariés',
    incidence: 'menages',
    statutory: 'barème 0 · 11 · 30 · 41 · 45 % ; CSG 9,2 %',
  },
  {
    id: 'impot-societes',
    label: 'Impôts sur les bénéfices des sociétés',
    description: 'Prélevés sur le résultat des entreprises.',
    yieldCode: 'D51',
    minusCodes: ['D51A'],
    baseCode: 'B2A3G',
    baseLabel: 'Excédent d’exploitation et revenu mixte',
    incidence: 'entreprises',
    statutory: '25 % ; 15 % pour les petites entreprises',
  },
  {
    id: 'cotisations-employeurs',
    label: 'Cotisations sociales employeurs',
    description: 'La part patronale du financement de la protection sociale.',
    yieldCode: 'D611',
    baseCode: 'D11',
    baseLabel: 'Salaires et traitements bruts',
    incidence: 'entreprises',
  },
  {
    id: 'cotisations-salaries',
    label: 'Cotisations sociales salariés',
    description: 'La part salariale, prélevée sur la fiche de paie.',
    yieldCode: 'D613',
    baseCode: 'D11',
    baseLabel: 'Salaires et traitements bruts',
    incidence: 'menages',
  },
  {
    id: 'impots-production',
    label: 'Impôts sur la production',
    description:
      'Prélevés sur l’activité indépendamment du bénéfice : contribution foncière, taxe sur les salaires, versement mobilité.',
    yieldCode: 'D29',
    baseCode: 'B1G',
    baseLabel: 'Valeur ajoutée brute',
    incidence: 'entreprises',
  },
]

export type TaxLever = {
  id: string
  label: string
  description: string
  incidence: 'menages' | 'entreprises'
  statutory?: string
  /** Recette annuelle du prélèvement, en euros. */
  revenue: number
  /** Assiette économique sur laquelle il pèse, en euros. */
  base: number
  baseLabel: string
  /** Taux effectif, en pourcentage : recette rapportée à l'assiette. */
  effectiveRate: number
  sources: SourceRef[]
}

export async function fetchTaxSystem(year: number): Promise<TaxLever[]> {
  const taxUrl = `${API}/gov_10a_taxag?format=JSON&lang=fr&geo=FR&time=${year}&unit=MIO_EUR&sector=S13`
  const baseUrl = `${API}/nama_10_gdp?format=JSON&lang=fr&geo=FR&time=${year}&unit=CP_MEUR`

  const [taxes, bases] = await Promise.all([
    fetchJson<JsonStat>(taxUrl, `eurostat-gov_10a_taxag-${year}`),
    fetchJson<JsonStat>(baseUrl, `eurostat-nama_10_gdp-bases-${year}`),
  ])

  const taxByCode = new Map(decode(taxes).map((r) => [r.keys['na_item']!, r.value * MIO]))
  const baseByCode = new Map(decode(bases).map((r) => [r.keys['na_item']!, r.value * MIO]))

  const taxSource = ref('Recettes fiscales et cotisations sociales', taxUrl, year, 'gov_10a_taxag')
  const baseSource = ref('PIB et principaux agrégats', baseUrl, year, 'nama_10_gdp')

  return LEVERS.map((spec) => {
    const gross = taxByCode.get(spec.yieldCode)
    const base = baseByCode.get(spec.baseCode)
    if (gross === undefined) throw new Error(`Eurostat : recette ${spec.yieldCode} absente pour ${year}`)
    if (base === undefined) throw new Error(`Eurostat : assiette ${spec.baseCode} absente pour ${year}`)

    const revenue = (spec.minusCodes ?? []).reduce((total, code) => total - (taxByCode.get(code) ?? 0), gross)

    return {
      id: spec.id,
      label: spec.label,
      description: spec.description,
      incidence: spec.incidence,
      statutory: spec.statutory,
      revenue,
      base,
      baseLabel: spec.baseLabel,
      effectiveRate: (revenue / base) * 100,
      sources: [taxSource, baseSource],
    }
  })
}
