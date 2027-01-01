import { test, expect } from '@playwright/test';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { signInFixture } from './helpers/sign-in-fixture';

const proEmail = 'pro_a@monservice.invalid';

test('PACKAGE_01: a package is sold, counted down when a session ends, then closed (phone)', async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const appointmentId = randomUUID();
  const label = `Carnet ${Date.now()}`;
  try {
    const [seed] = await sql`
      select p.id as practitioner_id, p.organization_id, u.id as user_id, t.id as type_id, l.location_id,
        (select id from patient_profiles where organization_id = p.organization_id and is_active order by id limit 1) as patient_id
      from practice_practitioners p join users u on u.id = p.user_id
      join practitioner_locations l on l.practitioner_id = p.id and l.is_active
      join appointment_types t on t.organization_id = p.organization_id and t.is_active
      where u.email = ${proEmail} limit 1`;
    const starts = new Date(Date.now() - 24 * 3600_000 - Math.floor(Math.random() * 4 * 24 * 60) * 60_000);
    const ends = new Date(starts.getTime() + 60_000);
    await sql`insert into appointments (id, organization_id, patient_id, practitioner_id, appointment_type_id, location_id, created_by_user_id, starts_at, ends_at, occupancy_starts_at, occupancy_ends_at, timezone)
      values (${appointmentId}, ${seed.organization_id}, ${seed.patient_id}, ${seed.practitioner_id}, ${seed.type_id}, ${seed.location_id}, ${seed.user_id}, ${starts}, ${ends}, ${starts}, ${ends}, 'Europe/Paris')`;

    await page.setViewportSize({ width: 390, height: 844 });
    await signInFixture(page, proEmail, /\/dashboard/);
    await page.goto(`/patients/${seed.patient_id}`);
    const section = page.getByTestId('session-packages');
    await section.getByRole('button', { name: 'Ajouter un forfait' }).click();
    await section.getByLabel('Nom', { exact: true }).fill(label);
    await section.getByLabel('Nombre de séances').fill('2');
    await section.getByLabel('Prix hors TVA (€)').fill('90');
    await section.getByLabel('Règlement').selectOption('card');
    await section.getByRole('button', { name: 'Enregistrer le forfait' }).click();
    const card = section.getByTestId('session-package').filter({ hasText: label });
    await expect(card).toContainText('reste 2 sur 2');
    await expect(card).toContainText('réglée');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await section.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('forfait-patient.png') });

    await page.goto('/dashboard');
    const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(starts);
    await page.getByTestId('sessions-to-close').getByTestId('day-session').filter({ hasText: time }).getByRole('button', { name: 'Terminer' }).click();
    const dialog = page.getByTestId('close-session-dialog');
    await expect(dialog.getByTestId('close-package')).toBeChecked();
    await expect(dialog).toContainText('reste 2 sur 2');
    await expect(dialog.getByTestId('close-bill')).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('forfait-cloture.png') });
    await dialog.getByTestId('close-session-submit').click();
    await expect(page.getByText('Séance terminée, forfait décompté, reste 1.')).toBeVisible();
    await expect(page.getByTestId('practice-follow-up')).toContainText('Forfaits à renouveler');

    await page.goto(`/patients/${seed.patient_id}`);
    await expect(card).toContainText('reste 1 sur 2');
    await card.getByRole('button', { name: 'Clôturer' }).click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Clôturer' }).click();
    await expect(card).toContainText('clôturé, 1 faites sur 2');
  } finally {
    await sql.end();
  }
});
