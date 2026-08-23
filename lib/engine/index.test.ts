import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { applyDecisions, gapToTarget, indexSnapshot } from './index.ts'
import type { BudgetNode, FiscalSnapshot } from '../types.ts'

const snapshot: FiscalSnapshot = JSON.parse(
  await readFile(new URL('../../data/generated/snapshot.json', import.meta.url), 'utf8'),
)

test('l’instantané est cohérent avec les comptes nationaux', () => {
  const a = snapshot.aggregates
  assert.equal(a.balance, a.revenue - a.expenditure, 'le solde doit être la différence recettes − dépenses')
  assert.ok(a.gdp > 2.5e12 && a.gdp < 3.5e12, 'PIB français hors de l’ordre de grandeur attendu')
  assert.ok(a.debt / a.gdp > 1 && a.debt / a.gdp < 1.3, 'ratio de dette hors de l’ordre de grandeur attendu')
})

test('chaque nœud parent égale la somme de ses enfants', () => {
  const walk = (nodes: FiscalSnapshot['spending']): void => {
    for (const n of nodes) {
      if (n.children?.length) {
        const sum = n.children.reduce((s, c) => s + c.amount, 0)
        // Les sous-secteurs viennent des comptes nationaux tandis que leurs
        // enfants viennent des nomenclatures budgétaires : les deux cadres
        // comptables diffèrent et ne sont pas censés coïncider.
        if (n.kind !== 'sous-secteur') {
          assert.ok(Math.abs(sum - n.amount) < 1, `écart sur ${n.id} : ${n.amount} ≠ ${sum}`)
        }
        walk(n.children)
      }
    }
  }
  walk(snapshot.spending)
})

/**
 * « Défense » sert de cobaye dans les tests : c'est une mission substantielle,
 * stable d'un exercice à l'autre, et qui n'est pas un flux neutre verrouillé.
 */
const DEFENSE = 'S1311.mission.DA'

function node(id: string): BudgetNode {
  const found = indexSnapshot(snapshot).get(id)
  if (!found) throw new Error(`poste ${id} absent de l'instantané`)
  return found.node as BudgetNode
}

test('une coupe dans la dépense améliore le solde du même montant', () => {
  const out = applyDecisions(snapshot, [{ targetId: DEFENSE, euros: -1e9 }])
  assert.equal(out.warnings.length, 0)
  assert.ok(Math.abs(out.netEffect - 1e9) < 1, 'couper 1 Md€ doit améliorer le solde de 1 Md€')
  assert.ok(Math.abs(out.after.expenditure - (out.before.expenditure - 1e9)) < 1)
})

test('une hausse de recette améliore le solde, une baisse le dégrade', () => {
  const revenueId = snapshot.revenue[0]!.children![0]!.id
  const up = applyDecisions(snapshot, [{ targetId: revenueId, euros: 5e9 }])
  const down = applyDecisions(snapshot, [{ targetId: revenueId, euros: -5e9 }])
  assert.ok(Math.abs(up.netEffect - 5e9) < 1)
  assert.ok(Math.abs(down.netEffect + 5e9) < 1)
})

test('la dette de clôture absorbe le déficit de l’exercice', () => {
  const out = applyDecisions(snapshot, [])
  const opening = snapshot.aggregates.debt
  assert.ok(Math.abs(out.after.debt - (opening - out.before.balance)) < 1)
  // Ne rien décider ne doit rien changer : les deux états suivent la même convention.
  assert.equal(out.before.debt, out.after.debt)
})

test('une économie réduit la dette de clôture d’autant', () => {
  const out = applyDecisions(snapshot, [{ targetId: 'S1311.mission.DA', euros: -2e10 }])
  assert.ok(Math.abs(out.after.debt - (out.before.debt - 2e10)) < 1)
})

test('les flux neutres sont verrouillés', () => {
  const out = applyDecisions(snapshot, [{ targetId: 'S1311.mission.RD', percent: -100 }])
  assert.equal(out.decisions.length, 0)
  assert.match(out.warnings[0]!, /flux neutre/)
  assert.equal(out.netEffect, 0)
})

test('une coupe imbriquée dans une autre est refusée', () => {
  const mission = node(DEFENSE)
  const programme = mission.children![0]!
  const out = applyDecisions(snapshot, [
    { targetId: mission.id, percent: -10 },
    { targetId: programme.id, percent: -10 },
  ])
  assert.equal(out.decisions.length, 1, 'seule la décision parente doit être retenue')
  assert.match(out.warnings[0]!, /recoupe/)
})

test('on ne peut pas couper plus de 100 % d’un poste', () => {
  const mission = node(DEFENSE)
  const out = applyDecisions(snapshot, [{ targetId: mission.id, euros: -mission.amount * 3 }])
  assert.equal(out.decisions[0]!.delta, -mission.amount)
  assert.match(out.warnings[0]!, /ramenée à 100 %/)
})

test('l’effort vers la cible des 3 % correspond à l’écart réel', () => {
  const out = applyDecisions(snapshot, [])
  const gap = gapToTarget(out.after, snapshot, -3)
  const expected = -0.03 * snapshot.aggregates.gdp - out.after.balance
  assert.ok(Math.abs(gap - expected) < 1)
  assert.ok(gap > 5e10, 'l’écart aux 3 % doit se compter en dizaines de milliards')
})
