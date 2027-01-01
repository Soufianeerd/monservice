import { test, expect, type Page } from '@playwright/test';
import postgres from 'postgres';
import { signInFixture } from './helpers/sign-in-fixture';

// Rendez-vous répétés : prise d'une série, refus lisible, annulation des suivants.
const proEmail = 'pro_a@monservice.invalid';

async function openForm(page: Page, date: string, time: string) {
  await page.locator('[data-tour="new-appointment"]').click();
  const form = page.locator('form[data-guide-form="rendez-vous"]');
  await form.locator('input[placeholder="Rechercher par nom ou prénom..."]').fill('Martin');
  await form.getByRole('button').filter({ hasText: /Martin/i }).first().click();
  await form.locator('input[type="date"]').fill(date);
  await form.locator('input[type="time"]').fill(time);
  return form;
}

test('SERIES_01: a practitioner books, sees a refusal, then cancels a series', async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    // Semaine prochaine, premier jour et première heure réellement ouverts et libres.
    const [slot] = await sql`
      select to_char(d, 'YYYY-MM-DD') as day, to_char(d + make_interval(mins => m), 'HH24:MI') as time
      from practice_practitioners p join users u on u.id = p.user_id and u.email = ${proEmail}
      join practitioner_availability_rules r on r.practitioner_id = p.id and r.is_active
      cross join generate_series(date_trunc('week', now()) + interval '7 days', date_trunc('week', now()) + interval '13 days', interval '1 day') d
      cross join generate_series(0, 1380, 60) m
      where extract(dow from d) = r.weekday and r.valid_from <= d::date and (r.valid_until is null or r.valid_until >= d::date + 14)
        and m >= extract(epoch from r.start_time::time) / 60 and m + 60 <= extract(epoch from r.end_time::time) / 60
        and not exists (select 1 from appointments a where a.organization_id = p.organization_id and a.status = 'scheduled'
          and exists (select 1 from generate_series(0, 2) w where tstzrange(a.occupancy_starts_at, a.occupancy_ends_at) && tstzrange((d + make_interval(mins => m, weeks => w))::timestamp at time zone 'Europe/Paris', (d + make_interval(mins => m + 60, weeks => w))::timestamp at time zone 'Europe/Paris')))
      order by d, m limit 1`;
    expect(slot, 'aucun créneau libre dans le jeu d’essai').toBeTruthy();

    await signInFixture(page, proEmail, /\/dashboard/);
    await page.goto('/agenda/calendrier');
    const help = page.getByLabel('Réduire l’aide');
    if (await help.isVisible().catch(() => false)) await help.click();

    // Hors horaires : la vraie raison est affichée, pas un message technique.
    let form = await openForm(page, slot.day, '03:00');
    await form.getByRole('button', { name: 'Confirmer le rendez-vous', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'disponibilités du praticien' })).toBeVisible();
    await form.getByRole('button', { name: 'Annuler', exact: true }).click();

    form = await openForm(page, slot.day, slot.time);
    await form.getByLabel('Répéter').selectOption('1');
    await form.getByLabel('Nombre de séances').fill('3');
    await form.getByRole('button', { name: 'Confirmer les rendez-vous', exact: true }).click();
    await expect(form).toHaveCount(0);

    const [series] = await sql`select series_id from appointments where series_id is not null order by created_at desc limit 1`;
    const statuses = async () => (await sql`select status from appointments where series_id = ${series.series_id} order by starts_at`).map((row) => row.status);
    expect(await statuses()).toEqual(['scheduled', 'scheduled', 'scheduled']);

    await page.locator('[data-tour="calendar-controls"]').getByRole('button', { name: 'Suivant', exact: true }).click();
    await page.locator('main').getByText(new RegExp(`^${slot.time} - `)).first().click();
    await page.getByRole('button', { name: 'Annuler la séance' }).click();
    await page.getByLabel('Annuler aussi les séances suivantes de la série').check();
    await page.getByRole('button', { name: 'Confirmer l’annulation' }).click();
    await expect.poll(statuses).toEqual(['cancelled', 'cancelled', 'cancelled']);
  } finally {
    await sql.end();
  }
});
