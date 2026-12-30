import { test, expect } from '@playwright/test';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { signInFixture } from './helpers/sign-in-fixture';

// Écran « Aujourd'hui » : une séance se termine sans changer d'écran.
const proEmail = 'pro_a@monservice.invalid';

test('PRACTICE_DAY_01: a session is closed from the dashboard, on a phone', async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const appointmentId = randomUUID();
  try {
    // Séance d'hier : toujours passée, quelle que soit l'heure du test.
    const [seed] = await sql`
      select p.id as practitioner_id, p.organization_id, u.id as user_id, t.id as type_id, l.location_id,
        (select id from patient_profiles where organization_id = p.organization_id and is_active order by id limit 1) as patient_id
      from practice_practitioners p join users u on u.id = p.user_id
      join practitioner_locations l on l.practitioner_id = p.id and l.is_active
      join appointment_types t on t.organization_id = p.organization_id and t.is_active
      where u.email = ${proEmail} limit 1`;
    // Minute aléatoire : le test se rejoue sans heurter le créneau précédent.
    const starts = new Date(Date.now() - 24 * 3600_000 - Math.floor(Math.random() * 4 * 24 * 60) * 60_000);
    const ends = new Date(starts.getTime() + 60_000);
    await sql`insert into appointments (id, organization_id, patient_id, practitioner_id, appointment_type_id, location_id, created_by_user_id, starts_at, ends_at, occupancy_starts_at, occupancy_ends_at, timezone)
      values (${appointmentId}, ${seed.organization_id}, ${seed.patient_id}, ${seed.practitioner_id}, ${seed.type_id}, ${seed.location_id}, ${seed.user_id}, ${starts}, ${ends}, ${starts}, ${ends}, 'Europe/Paris')`;

    await page.setViewportSize({ width: 390, height: 844 });
    await signInFixture(page, proEmail, /\/dashboard/);
    const board = page.getByTestId('sessions-to-close');
    const label = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(starts);
    const row = board.getByTestId('day-session').filter({ hasText: label });
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: 'Terminer' }).click();

    const dialog = page.getByTestId('close-session-dialog');
    await dialog.getByTestId('close-note').fill('Séance de contrôle, bien tolérée.');
    await dialog.getByTestId('close-bill').check();
    await dialog.getByTestId('close-amount').fill('45,50');
    await dialog.getByTestId('close-paid').selectOption('card');
    // Aucun débordement horizontal sur téléphone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await dialog.getByTestId('close-session-submit').click();

    await expect(page.getByText('Séance terminée, facture réglée.')).toBeVisible();
    await expect(row).toHaveCount(0);
    const [stored] = await sql`
      select i.status, i.payment_method, i.total_ttc::float as total, n.status as note, n.content
      from invoices i join clinical_encounters e on e.appointment_id = i.appointment_id join clinical_notes n on n.encounter_id = e.id
      where i.appointment_id = ${appointmentId}`;
    expect(stored).toMatchObject({ status: 'paid', payment_method: 'card', total: 45.5, note: 'draft', content: 'Séance de contrôle, bien tolérée.' });
  } finally {
    await sql.end();
  }
});
