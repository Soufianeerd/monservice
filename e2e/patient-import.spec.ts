import { test, expect } from '@playwright/test';
import { signInFixture } from './helpers/sign-in-fixture';

// Reprise d'une liste : fichier Excel, puis collage avec erreur, et relance sans doublon.
test('IMPORT_01: a practitioner imports a list without creating duplicates', async ({ page }) => {
  const suffix = Date.now().toString(36).replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
  await signInFixture(page, 'pro_a@monservice.invalid', /\/dashboard/);
  await page.goto('/patients');
  await page.getByRole('link', { name: 'Importer une liste' }).click();

  await page.getByTestId('import-file').setInputFiles('tests/fixtures/patients.xlsx');
  await expect(page.getByTestId('import-summary')).toHaveText('2 patients à importer, 1 ligne à corriger');
  await expect(page.getByText('Ligne 5 : Date de naissance manquante')).toBeVisible();
  await page.getByRole('button', { name: 'Changer de fichier' }).click();

  const table = `Nom\tPrénom\tDate de naissance\nImport${suffix}\tAnna\t14/02/1985\nImport${suffix}\tPaul\t31/02/1985`;
  for (const [created, refused] of [['1 patient ajouté', 1], ['0 patient ajouté', 2]] as const) {
    await page.getByLabel('Ou par copier-coller').fill(table);
    await page.getByRole('button', { name: 'Continuer', exact: true }).click();
    await page.getByTestId('import-submit').click();
    const outcome = page.getByTestId('import-outcome');
    await expect(outcome.getByRole('heading')).toHaveText(created);
    await expect(outcome.getByRole('listitem')).toHaveCount(refused);
    await page.getByRole('button', { name: 'Importer un autre fichier' }).click();
  }

  await page.goto('/patients');
  await page.locator('#filter-birth-name').fill(`Import${suffix}`);
  await page.locator('#filter-birth-name').press('Enter');
  await expect(page.getByText(new RegExp(`Import${suffix}`, 'i')).filter({ visible: true }).first()).toBeVisible();
});
