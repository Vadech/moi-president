import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { applyDecisions, indexSnapshot } from '../../lib/engine/index.ts'
import { analyse, DEFICIT_CEILING } from './analysis.ts'
import type { Board } from './board.ts'

const board: Board = JSON.parse(
  await readFile(new URL('../../data/generated/board.json', import.meta.url), 'utf8'),
)
const index = indexSnapshot(board)

const DEFENSE = 'S1311.mission.DA'
/** La Sécurité sociale, seul poste assez large pour absorber l'écart aux 3 %. */
const SECU = 'S1314'
const run = (decisions: Parameters<typeof applyDecisions>[1]) => {
  const outcome = applyDecisions(board, decisions)
  return { outcome, analysis: analyse(board, outcome, index) }
}

test('le contexte de mise en perspective est chargé', () => {
  assert.ok(board.context.population > 6e7, 'population française hors ordre de grandeur')
  assert.ok(board.context.peers.length >= 5, 'trop peu de pays de comparaison')
  const france = board.context.peers.find((p) => p.code === 'FR')
  assert.ok(france, 'la France doit figurer parmi les points de comparaison')
  assert.ok(Math.abs(france.expenditureRatio - 57) < 1, 'ratio de dépense français inattendu')
})

test('l’effort par habitant est l’effet net divisé par la population', () => {
  const { outcome, analysis } = run([{ targetId: DEFENSE, euros: -18e9 }])
  assert.ok(Math.abs(analysis.effortPerCapita - outcome.netEffect / board.context.population) < 1e-6)
  // 18 Md€ répartis sur ~68,7 millions d'habitants : de l'ordre de 260 €.
  assert.ok(analysis.effortPerCapita > 200 && analysis.effortPerCapita < 320)
})

test('l’objectif n’est atteint que sous le plafond de déficit', () => {
  assert.equal(run([]).analysis.reached, false)
  const gap = -(DEFICIT_CEILING / 100) * board.aggregates.gdp
  const needed = Math.abs(board.aggregates.balance) - gap
  // La Défense ne pèse que 60 Md€ : le moteur plafonnerait la coupe bien avant
  // l'objectif. Seul un poste plus large peut le couvrir en une décision.
  const { analysis } = run([{ targetId: SECU, euros: -(needed + 1e9) }])
  assert.equal(analysis.reached, true)
  assert.equal(analysis.remaining, 0, 'atteint la cible, il ne doit plus rien rester à trouver')
})

test('l’effort se répartit entre dépense et recette', () => {
  const revenueLine = board.revenue[0]!.children![0]!.id
  const { analysis } = run([
    { targetId: DEFENSE, euros: -10e9 },
    { targetId: revenueLine, euros: 4e9 },
  ])
  assert.ok(Math.abs(analysis.fromSpending - 10e9) < 1)
  assert.ok(Math.abs(analysis.fromRevenue - 4e9) < 1)
  // Les parts d'origine doivent totaliser l'intégralité de l'effort.
  const shares = analysis.byOrigin.reduce((s, o) => s + o.share, 0)
  assert.ok(Math.abs(shares - 1) < 1e-9)
})

test('chaque arbitrage est rapporté à un poste réel de taille voisine', () => {
  const { analysis } = run([{ targetId: DEFENSE, euros: -12e9 }])
  const [equivalence] = analysis.equivalences
  assert.ok(equivalence?.yardstick, 'un point de repère doit être trouvé')
  // Le repère ne peut pas être le poste modifié lui-même ni l'un de ses parents.
  assert.notEqual(equivalence.yardstick.label, 'Défense')
  // Un repère utile reste dans le même ordre de grandeur que l'effort.
  assert.ok(equivalence.times > 0.2 && equivalence.times < 5, `rapport inexploitable : ${equivalence.times}`)
})

test('une coupe de plus de la moitié d’un poste déclenche une alerte', () => {
  const { analysis } = run([{ targetId: DEFENSE, percent: -70 }])
  const alert = analysis.flags.find((f) => f.tone === 'alerte' && f.title.includes('Défense'))
  assert.ok(alert, 'une coupe de 70 % doit être signalée')
  assert.match(alert.body, /Il resterait/)
})

test('un budget porté par la seule dépense est signalé comme tel', () => {
  const { analysis } = run([
    { targetId: DEFENSE, euros: -5e9 },
    { targetId: 'S1311.mission.JA', euros: -2e9 },
  ])
  assert.ok(analysis.flags.some((f) => f.title.includes('la seule dépense')))
})

test('la mise en garde sur la portée du calcul est toujours présente', () => {
  for (const decisions of [[], [{ targetId: DEFENSE, euros: -1e9 }]]) {
    const { analysis } = run(decisions)
    assert.ok(analysis.flags.some((f) => f.title === 'Ce que ce budget ne dit pas'))
  }
})
