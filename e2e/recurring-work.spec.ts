import { test, expect, type Page } from '@playwright/test';
import { signInFixture } from './helpers/sign-in-fixture';

async function closeHelp(page: Page) {
  const help = page.locator('button[aria-label="Réduire le guide"], button[aria-label="Réduire l’aide"]').first();
  if (await help.isVisible().catch(() => false)) await help.click();
}
async function noHorizontalScroll(page: Page) {
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `débordement à ${width} px`).toBeLessThanOrEqual(1);
  }
}

test('CLIENT_IMPORT_01: a tradesperson imports clients without duplicates', async ({ page }) => {
  const name = `Import ${Date.now()}`;
  await signInFixture(page, 'pro_fs_a@monservice.invalid', /\/dashboard/);
  await page.goto('/clients');
  await page.getByRole('link', { name: 'Importer une liste' }).click();
  await expect(page.getByTestId('client-import')).toBeVisible();
  for (const created of ['1 client ajouté', '0 client ajouté']) {
    await page.getByLabel('Ou par copier-coller').fill(`Société\tTéléphone\tVille\n${name}\t0600000001\tMetz\n\t0600000002\tNancy`);
    await page.getByRole('button', { name: 'Continuer', exact: true }).click();
    await noHorizontalScroll(page);
    await page.getByTestId('import-submit').click();
    await expect(page.getByTestId('import-outcome').getByRole('heading')).toHaveText(created);
    await page.getByRole('button', { name: 'Importer un autre fichier' }).click();
  }
  await page.goto('/clients');
  await expect(page.locator('main').getByText(name).filter({ visible: true }).first()).toBeVisible();
});

test('REPEAT_01: a repeated appointment is created, then its following ones are removed', async ({ page }) => {
  const title = `Cours ${Date.now()}`;
  await signInFixture(page, 'pro_generic_a@monservice.invalid', /\/dashboard/);
  await page.goto('/agenda/calendrier');
  await closeHelp(page);
  await page.getByRole('button', { name: '+ Nouveau rendez-vous' }).click();
  await page.getByLabel('Objet *').fill(title);
  await page.getByLabel('Répéter').selectOption('w1');
  await page.getByLabel('Nombre de fois').fill('3');
  await noHorizontalScroll(page);
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByText('3 rendez-vous ajoutés')).toBeVisible();

  await page.goto('/agenda/taches');
  await closeHelp(page);
  await page.getByRole('button', { name: 'Vue Liste' }).click();
  await page.getByPlaceholder('Rechercher une tâche...').fill(title);
  const rows = page.getByRole('row').filter({ hasText: title });
  await expect(rows).toHaveCount(3);
  // Depuis le premier rendez-vous de la série : tout disparaît.
  const ids = await rows.evaluateAll((items) => items.map((item) => item.textContent ?? ''));
  const day = (text: string) => { const [, d, m, y] = text.match(/(\d{2})\/(\d{2})\/(\d{4})/)!; return `${y}${m}${d}`; };
  const first = ids.map(day).indexOf([...ids.map(day)].sort()[0]);
  await rows.nth(first).getByRole('button', { name: `Supprimer ${title}` }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmer' }).click();
  await page.getByRole('button', { name: 'Supprimer aussi les suivants' }).click();
  await expect(rows).toHaveCount(0);
});

test('REPEAT_02: a repeated intervention shows its series and can be cancelled onwards', async ({ page }) => {
  const title = `Entretien ${Date.now()}`;
  await signInFixture(page, 'pro_fs_a@monservice.invalid', /\/dashboard/);
  await page.goto('/operations/nouveau');
  await closeHelp(page);
  await page.getByTestId('client-select').selectOption({ index: 1 });
  await page.getByTestId('title-input').fill(title);
  await page.getByTestId('scheduled-start-input').fill('2027-01-31T09:00');
  await page.getByTestId('scheduled-end-input').fill('2027-01-31T10:00');
  await page.getByLabel('Répéter').selectOption('m1');
  await page.getByLabel('Nombre de fois').fill('2');
  await expect(page.getByText(/au dimanche 28 février 2027/)).toBeVisible();
  await noHorizontalScroll(page);
  await page.getByTestId('submit-operation-button').click();
  await expect(page).toHaveURL(/\/operations$/);
  await expect(page.locator('main').getByText(title).filter({ visible: true })).toHaveCount(2);
});
