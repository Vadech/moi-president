import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { applyDecisions } from '../../lib/engine/index.ts'
import type { Board } from './board.ts'

const board: Board = JSON.parse(
  await readFile(new URL('../../data/generated/board.json', import.meta.url), 'utf8'),
)

const lever = (id: string) => {
  const found = board.taxSystem.find((l) => l.id === id)
  if (!found) throw new Error(`levier ${id} absent`)
  return found
}

/** Convertit des points de taux effectif en pourcentage de recette, comme l'atelier. */
const points = (id: string, delta: number) => ({
  targetId: `fisc.${id}`,
  percent: (delta / lever(id).effectiveRate) * 100,
})

test('chaque levier fiscal rapporte sa recette à une assiette réelle', () => {
  assert.equal(board.taxSystem.length, 7)
  for (const l of board.taxSystem) {
    assert.ok(l.revenue > 0, `${l.id} sans recette`)
    assert.ok(l.base > l.revenue, `${l.id} : l’assiette doit dépasser la recette`)
    // Le taux effectif est bien le quotient des deux montants publiés.
    assert.ok(Math.abs(l.effectiveRate - (l.revenue / l.base) * 100) < 1e-9)
  }
})

test('un point de taux effectif vaut exactement un centième de l’assiette', () => {
  const tva = lever('tva')
  const out = applyDecisions(board, [points('tva', 1)])
  assert.equal(out.warnings.length, 0)
  assert.ok(Math.abs(out.netEffect - tva.base / 100) < 1, `attendu ${tva.base / 100}, obtenu ${out.netEffect}`)
})

test('baisser un taux dégrade le solde du même montant', () => {
  const is = lever('impot-societes')
  const out = applyDecisions(board, [points('impot-societes', -2)])
  assert.ok(Math.abs(out.netEffect + (2 * is.base) / 100) < 1)
})

test('les leviers se cumulent sans interférer', () => {
  const out = applyDecisions(board, [points('tva', -1), points('impot-societes', 2)])
  assert.equal(out.decisions.length, 2)
  const attendu = (2 * lever('impot-societes').base) / 100 - lever('tva').base / 100
  assert.ok(Math.abs(out.netEffect - attendu) < 1)
})

test('un impôt ne peut pas être modifié deux fois sous deux angles', () => {
  // La TVA figure comme levier d'ensemble ET comme ligne de recette de l'État :
  // les deux désignent la même taxe, à des périmètres différents.
  const out = applyDecisions(board, [
    points('tva', 1),
    { targetId: 'S1311.recettes.recettes-fiscales.1601', percent: 10 },
  ])
  assert.equal(out.decisions.length, 1, 'la seconde décision doit être écartée')
  assert.match(out.warnings[0]!, /même impôt/)
  assert.ok(Math.abs(out.netEffect - lever('tva').base / 100) < 1)
})

test('l’ordre des décisions ne change pas le refus du double compte', () => {
  const out = applyDecisions(board, [
    { targetId: 'S1311.recettes.recettes-fiscales.1601', percent: 10 },
    points('tva', 1),
  ])
  assert.equal(out.decisions.length, 1)
  assert.match(out.warnings[0]!, /même impôt/)
})

test('les leviers couvrent la majeure partie des prélèvements obligatoires', () => {
  const total = board.taxSystem.reduce((sum, l) => sum + l.revenue, 0)
  const part = total / board.aggregates.revenue
  assert.ok(part > 0.75 && part < 0.95, `couverture inattendue : ${(part * 100).toFixed(0)} %`)
})
