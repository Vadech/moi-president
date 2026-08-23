import { chromium } from 'playwright'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const errs = []
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message))
await p.goto('http://localhost:4321/', { waitUntil: 'networkidle' })

const read = async () => ({
  solde: await p.locator('[data-tile="Solde public"] .tile-value').innerText(),
  soldeDelta: (await p.locator('[data-tile="Solde public"] .tile-sub').last().innerText()).trim(),
  dette: await p.locator('[data-tile="Dette publique"] .tile-value').innerText(),
  reste: await p.getByTestId('remaining').innerText(),
})
console.log('initial   ', JSON.stringify(await read()))

// Déplier « État », puis « Budget général »
await p.getByRole('button', { name: /Déplier État/ }).click()
await p.waitForTimeout(200)
await p.getByRole('button', { name: /Déplier Budget général/ }).click()
await p.waitForTimeout(200)
const rows = await p.locator('.row .row-name').allInnerTexts()
console.log('lignes visibles:', rows.length)
console.log('extrait:', rows.slice(0, 8).map(r => r.replace(/\n/g,' ')))

// Couper la Défense de 30 %
const defenseRow = p.locator('.row').filter({ hasText: 'Défense' }).first()
await defenseRow.getByRole('button', { name: '±' }).click()
await p.waitForTimeout(200)
const slider = p.locator('.slider').first()
await slider.fill('-30')
await p.waitForTimeout(900)
console.log('après -30% Défense', JSON.stringify(await read()))
console.log('effet net       ', await p.getByTestId('net-effect').innerText())
await p.screenshot({ path: 'shot-play.png' })

// Le poste verrouillé ne doit offrir aucun contrôle
const rd = p.locator('.row').filter({ hasText: 'Remboursements et dégrèvements' }).first()
console.log('boutons sur flux neutre:', await rd.locator('button.btn').count(), '(attendu 0)')
console.log('erreurs console:', errs.length ? errs : 'aucune')
await b.close()
