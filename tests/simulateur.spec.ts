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
