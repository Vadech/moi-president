import { expect, test } from '@playwright/test'

/**
 * Ces tests visent l'export statique servi sur le port 4321. Ils vérifient
 * l'enchaînement complet — données réelles, moteur, rendu — plutôt que le
 * moteur seul, déjà couvert par les tests unitaires.
 */

/** Lit un indicateur du tableau de bord. */
async function tile(page: import('@playwright/test').Page, label: string) {
  return page.locator(`[data-tile="${label}"] .tile-value`).innerText()
}

test('le tableau de bord affiche les comptes publics réels', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Président')
  // Déficit 2024 des administrations publiques : 169,1 Md€.
  expect(await tile(page, 'Solde public')).toContain('169,1 Md€')
  expect(await tile(page, 'Dépense publique')).toContain('57,0 %')
})

test('sans décision, aucun indicateur ne bouge', async ({ page }) => {
  await page.goto('/')
  for (const label of ['Solde public', 'Dette publique', 'Dépense publique', 'Recettes publiques']) {
    await expect(page.locator(`[data-tile="${label}"] .tile-sub`).last()).toHaveText('inchangé')
  }
})

test('couper un poste améliore le solde du montant exact', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Déplier État/ }).click()
  await page.getByRole('button', { name: /Déplier Budget général/ }).click()

  const defense = page.locator('.row').filter({ hasText: 'Défense' }).first()
  await defense.getByRole('button', { name: '±' }).click()
  await page.locator('.slider').first().fill('-30')

  // La mission « Défense » pèse 60,0 Md€ : en retirer 30 % rend 18,0 Md€.
  await expect(page.getByTestId('net-effect')).toHaveText('+ 18,0 Md€')
  await expect(page.getByTestId('remaining')).toHaveText('63,1 Md€')
  await expect(page.locator('[data-tile="Solde public"] .tile-value')).toHaveText('−151,1 Md€')
})

test('les flux neutres n’offrent aucun levier', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Déplier État/ }).click()
  await page.getByRole('button', { name: /Déplier Budget général/ }).click()

  const passThrough = page.locator('.row').filter({ hasText: 'Remboursements et dégrèvements' }).first()
  await expect(passThrough).toContainText('flux neutre')
  await expect(passThrough.locator('button.btn')).toHaveCount(0)
})

test('une décision se retire et remet les compteurs à zéro', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Déplier État/ }).click()
  await page.getByRole('button', { name: /Déplier Budget général/ }).click()

  const defense = page.locator('.row').filter({ hasText: 'Défense' }).first()
  await defense.getByRole('button', { name: '±' }).click()
  await page.locator('.slider').first().fill('-30')
  await expect(page.getByTestId('net-effect')).toBeVisible()

  await page.getByRole('button', { name: 'tout effacer' }).click()
  await expect(page.getByTestId('net-effect')).toHaveCount(0)
  await expect(page.getByTestId('remaining')).toHaveText('81,1 Md€')
})

/** Déplace le curseur d'un levier fiscal de `points` points de taux effectif. */
async function moveRate(page: import('@playwright/test').Page, lever: string, points: number) {
  await page.locator('.tax-lever').filter({ hasText: lever }).first().locator('.slider')
    .evaluate((el, points) => {
      const input = el as HTMLInputElement
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, String(Number(input.value) + points))
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }, points)
}

test('l’atelier fiscal chiffre un point de taux au centième de l’assiette', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'impôts', exact: true }).click()
  await expect(page.locator('.tax-lever')).toHaveCount(7)

  // La TVA pèse sur 1 527 Md€ de consommation : un point vaut 15,3 Md€.
  const tva = page.locator('.tax-lever').filter({ hasText: 'Taxe sur la valeur ajoutée' }).first()
  await expect(tva.locator('.tax-facts dd').nth(1)).toHaveText('15,3 Md€')

  await moveRate(page, 'Taxe sur la valeur ajoutée', 1)
  await expect(page.getByTestId('net-effect')).toHaveText('+ 15,3 Md€')
  await expect(tva.locator('.tax-rate')).toHaveText('14,51 %')
})

test('la décision fiscale se relit en points de taux, pas en pourcentage', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'impôts', exact: true }).click()
  await moveRate(page, 'Impôts sur les bénéfices', 2)
  await expect(page.locator('.decision').first()).toContainText('+2,00 pt')
})

test('un même impôt ne s’ajuste pas sous deux angles à la fois', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'impôts', exact: true }).click()
  await moveRate(page, 'Taxe sur la valeur ajoutée', 1)

  await page.getByRole('button', { name: 'recettes' }).click()
  await page.getByRole('button', { name: /Déplier Recettes fiscales/ }).click()
  const line = page.locator('.row').filter({ hasText: 'Taxe sur la valeur ajoutée' }).first()
  await expect(line.locator('button.btn')).toBeDisabled()
})
