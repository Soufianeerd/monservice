// @vitest-environment node
import { provisionManagedFixture, runManagedFixture } from '../helpers/neon-managed-fixtures';
import { withFixtureMaintenance } from '../helpers/neon-fixtures';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { closeSession, getPracticeDay, markSessionAbsent } from '@/lib/services/practice-day.service';
import { ensureStarterPractice } from '@/lib/services/practice-starter.service';
import type { CloseSessionInput } from '@/lib/practice-day/types';
import { addWeeks } from '@/lib/scheduling/series';
import { closeSessionPackage, createSessionPackage, listPatientPackages } from '@/lib/services/session-package.service';
import { schedulingService } from '@/lib/services/scheduling.service';

vi.mock('server-only', () => ({}));

const url = new URL(process.env.DATABASE_URL!);
if (!process.env.NEON_BRANCH || process.env.NEON_BRANCH === 'production' || !url.hostname.endsWith('.neon.tech')) throw new Error('Isolated Neon test branch required');
const sql = postgres(url.toString());
const prefix = `day-${randomUUID()}`;
const org = `${prefix}-org`, pro = `${prefix}-pro`, peer = `${prefix}-peer`, staff = `${prefix}-staff`, patient = `${prefix}-patient`, other = `${prefix}-other`;
let practitioner = '', peerPractitioner = '', location = '', type = '', monday = '';

const context = () => ({ organizationId: org, practitionerId: practitioner, userId: pro });
const close = (input: Partial<CloseSessionInput> & { appointmentId: string }) =>
  runManagedFixture(pro, () => closeSession(context(), { note: null, invoice: null, packageId: null, next: null, ...input }));
const day = (user = pro, id: string | null = practitioner) => runManagedFixture(user, () => getPracticeDay(org, id));
const count = async (table: string) => (await sql`select count(*)::int as n from ${sql(table)} where organization_id = ${org}`)[0].n as number;

async function addSession(hoursAgo: number, options: { patientId?: string; practitionerId?: string } = {}) {
  const id = randomUUID();
  const starts = new Date(Date.now() - hoursAgo * 3600_000);
  const ends = new Date(starts.getTime() + 20 * 60_000);
  await sql`insert into appointments (id,organization_id,patient_id,practitioner_id,appointment_type_id,location_id,created_by_user_id,starts_at,ends_at,occupancy_starts_at,occupancy_ends_at,timezone)
    values (${id},${org},${options.patientId ?? patient},${options.practitionerId ?? practitioner},${type},${location},${pro},${starts},${ends},${starts},${ends},'Europe/Paris')`;
  return id;
}

beforeAll(async () => {
  await sql`insert into organizations (id,name,sector,profession,profile_type,country,created_at,updated_at) values (${org},'Cabinet','health','osteopath','professional','France',now(),now())`;
  for (const id of [pro, peer, staff]) {
    await sql`insert into users (id,email,name,organization_id,profile_type,created_at,updated_at) values (${id},${`${id}@example.test`},${id},${org},'professional',now(),now())`;
    await provisionManagedFixture(sql, id);
  }
  await runManagedFixture(pro, () => ensureStarterPractice(org, pro));
  [{ id: practitioner }] = await sql`select id from practice_practitioners where user_id = ${pro}`;
  [{ id: location }] = await sql`select id from practice_locations where organization_id = ${org}`;
  [{ id: type }] = await sql`select id from appointment_types where organization_id = ${org} order by name limit 1`;
  peerPractitioner = randomUUID();
  await sql`insert into practice_practitioners (id,organization_id,user_id,display_name,profession) values (${peerPractitioner},${org},${peer},'Confrère','osteopath')`;
  await sql`insert into practitioner_locations (id,organization_id,practitioner_id,location_id,is_primary,is_active) values (${randomUUID()},${org},${peerPractitioner},${location},true,true)`;
  for (const id of [patient, other]) await sql`insert into patient_profiles (id,organization_id,birth_name,first_birth_name,birth_date,sex,phone) values (${id},${org},'Martin',${id === patient ? 'Lea' : 'Paul'},'1990-01-01','unknown','0600000000')`;
  // Un lundi à venir : couvert par les horaires de départ (9 h – 12 h).
  const next = new Date();
  next.setUTCDate(next.getUTCDate() + ((8 - next.getUTCDay()) % 7 || 7));
  monday = addWeeks(next.toISOString().slice(0, 10), 1);
});

const wipe = () => withFixtureMaintenance(sql, async (tx) => {
  for (const table of ['clinical_notes', 'clinical_encounters', 'care_episodes', 'invoice_lines', 'appointments', 'session_packages', 'invoices', 'billing_document_sequences', 'patient_billing_links', 'clients']) await tx`delete from ${sql(table)} where organization_id = ${org}`;
});
// Le nettoyage du banc d'essai retire aussi les identités : on les remet entre deux cas.
beforeEach(async () => {
  const identities = await sql`select app_user_id, provider, provider_user_id, verified_at, linkage_method from user_identities where app_user_id in (${pro},${peer},${staff})`;
  await wipe();
  await sql`insert into user_identities ${sql(identities)}`;
});
afterAll(async () => {
  await wipe();
  await withFixtureMaintenance(sql, async (tx) => {
    for (const table of ['patient_profiles', 'practitioner_availability_rules', 'practitioner_locations', 'practice_practitioners', 'practice_locations', 'appointment_types', 'users']) await tx`delete from ${sql(table)} where organization_id = ${org}`;
    await tx`delete from organizations where id = ${org}`;
  });
  await sql.end();
});

describe('Aujourd’hui : clôture d’une séance', () => {
  it('enregistre présence, note, facture réglée et prochain rendez-vous ensemble', async () => {
    const id = await addSession(1);
    const result = await close({ appointmentId: id, note: { content: 'Séance bien tolérée.', final: true }, invoice: { description: 'Consultation', amount: 55, vatRate: 0, paidWith: 'card' }, next: { localDate: monday, localStartTime: '10:00', count: 1 } });
    const [invoice] = await sql`select status, payment_method, total_ttc, appointment_id from invoices where id = ${result.invoiceId}`;
    expect([invoice.status, invoice.payment_method, Number(invoice.total_ttc), invoice.appointment_id]).toEqual(['paid', 'card', 55, id]);
    expect((await sql`select status from clinical_notes where organization_id = ${org}`).map((row) => row.status)).toEqual(['finalized']);
    expect(result.nextCount).toBe(1);
    expect(await sql`select id from appointments where patient_id = ${patient} and starts_at > now()`).toHaveLength(1);

    const view = await day();
    expect(view.toClose).toEqual([]);
    expect(view.notesToWrite).toEqual([]);
    expect(view.unpaid.count).toBe(0);
    expect(view.prices[type]).toEqual({ amount: 55, vatRate: 0 });
  });

  it('n’enregistre rien si le prochain créneau est refusé', async () => {
    const id = await addSession(1);
    await expect(close({ appointmentId: id, note: { content: 'Note', final: false }, invoice: { description: 'Consultation', amount: 55, vatRate: 0, paidWith: null }, next: { localDate: monday, localStartTime: '23:00', count: 1 } })).rejects.toMatchObject({ name: 'AppError' });
    for (const table of ['clinical_encounters', 'clinical_notes', 'care_episodes', 'invoices']) expect(await count(table)).toBe(0);
  });

  it('se complète plus tard, sans séance ni facture en double', async () => {
    const id = await addSession(1);
    await close({ appointmentId: id });
    expect((await day()).notesToWrite).toMatchObject([{ patientId: patient, draft: false }]);
    const invoice = { description: 'Consultation', amount: 60, vatRate: 20 as const, paidWith: null };
    await close({ appointmentId: id, invoice });
    await expect(close({ appointmentId: id, invoice })).rejects.toMatchObject({ code: 'SESSION_ALREADY_BILLED' });
    expect([await count('clinical_encounters'), await count('invoices')]).toEqual([1, 1]);
    expect((await day()).unpaid).toMatchObject({ count: 1, total: 72 });
    // La base refuse aussi, même sans passer par l'application.
    await expect(sql`insert into invoices (id,organization_id,client_id,type,number,date,status,total_ht,tax_amount,total_ttc,appointment_id,created_at,updated_at) select ${randomUUID()},organization_id,client_id,'invoice','DOUBLE',date,'sent',1,0,1,appointment_id,created_at,updated_at from invoices where organization_id = ${org}`).rejects.toMatchObject({ code: '23505' });
  });

  it('refuse une séance future et celle d’un confrère', async () => {
    await expect(close({ appointmentId: await addSession(-2) })).rejects.toMatchObject({ code: 'APPOINTMENT_NOT_STARTED' });
    await expect(close({ appointmentId: await addSession(1, { practitionerId: peerPractitioner, patientId: other }) })).rejects.toMatchObject({ code: 'APPOINTMENT_NOT_FOUND' });
  });

  it('montre au secrétariat les séances, jamais l’état des notes', async () => {
    const id = await addSession(0.1);
    await close({ appointmentId: id, note: { content: 'Confidentiel', final: false } });
    const view = await day(staff, null);
    expect(view.isPractitioner).toBe(false);
    expect(view.notesToWrite).toEqual([]);
    expect(view.today.every((session) => session.note === null && !session.mine)).toBe(true);
    expect(JSON.stringify(view)).not.toContain('Confidentiel');
  });

  it('liste les séances oubliées et les absents à rappeler', async () => {
    const forgotten = await addSession(50);
    const missed = await addSession(74, { patientId: other });
    await sql`update appointments set status = 'no_show' where id = ${missed}`;
    let view = await day();
    expect(view.toClose.map((session) => [session.id, session.state])).toEqual([[forgotten, 'to_close']]);
    expect(view.toCallBack).toMatchObject([{ patientId: other, phone: '0600000000' }]);
    await addSession(-48, { patientId: other });
    view = await day();
    expect(view.toCallBack).toEqual([]);
  });

  it('prend les 5 prochaines séances depuis la clôture', async () => {
    const id = await addSession(1);
    expect(await close({ appointmentId: id, next: { localDate: monday, localStartTime: '10:00', count: 5 } })).toMatchObject({ nextCount: 5, skipped: [] });
  });
});

describe('Rendez-vous qui se répètent', () => {
  const slot = () => ({ patientId: patient, practitionerId: practitioner, appointmentTypeId: type, locationId: location, roomId: null, localDate: monday, localStartTime: '10:00' });
  const book = (count: number, everyWeeks = 1) => runManagedFixture(pro, () => schedulingService.createAppointmentSeries(org, pro, slot(), { everyWeeks, count }));
  const upcoming = async () => (await sql`select to_char(starts_at at time zone timezone, 'YYYY-MM-DD HH24:MI') as at, status, series_id from appointments where organization_id = ${org} and starts_at > now() order by starts_at`);

  it('garde le même jour et la même heure, changement d’heure compris', async () => {
    const result = await book(30);
    const rows = await upcoming();
    expect(result.createdCount).toBe(30);
    expect(rows.map((row) => row.at)).toEqual(Array.from({ length: 30 }, (_, i) => `${addWeeks(monday, i)} 10:00`));
    expect(new Set(rows.map((row) => row.series_id)).size).toBe(1);
  });

  it('signale les dates prises ou fermées sans perdre les autres', async () => {
    const taken = addWeeks(monday, 1), closed = addWeeks(monday, 2);
    await runManagedFixture(pro, () => schedulingService.createAppointment(org, pro, { ...slot(), patientId: other, localDate: taken }));
    await runManagedFixture(pro, () => schedulingService.createAvailabilityException(org, { practitionerId: practitioner, locationId: location, localDate: closed, kind: 'closed', startTime: null, endTime: null }));
    const result = await book(4);
    await sql`delete from practitioner_availability_exceptions where organization_id = ${org}`;
    expect(result).toMatchObject({ createdCount: 2, skipped: [{ localDate: taken, reason: 'taken' }, { localDate: closed, reason: 'closed' }] });
  });

  it('annule une séance, puis toutes les suivantes, sans toucher aux précédentes', async () => {
    await book(4, 2);
    const ids = (await sql`select id from appointments where organization_id = ${org} and starts_at > now() order by starts_at`).map((row) => row.id as string);
    await runManagedFixture(pro, () => schedulingService.cancelAppointment(org, pro, { appointmentId: ids[1], reasonCode: 'patient_request', following: true }));
    expect((await upcoming()).map((row) => row.status)).toEqual(['scheduled', 'cancelled', 'cancelled', 'cancelled']);
  });
});

describe('Forfaits de séances', () => {
  const sell = (input: Partial<Parameters<typeof createSessionPackage>[1]> = {}) => runManagedFixture(pro, () => createSessionPackage(context(), { patientId: patient, label: 'Forfait 3 séances', total: 3, alreadyUsed: 0, invoice: null, ...input }));
  const balance = async () => (await runManagedFixture(pro, () => listPatientPackages(org, patient))).map((item) => [item.used, item.remaining, item.active]);

  it('se vend avec sa facture réglée, puis se décompte à la clôture', async () => {
    const id = await sell({ alreadyUsed: 1, invoice: { amount: 150, vatRate: 0, paidWith: 'transfer' } });
    expect((await sql`select status, total_ttc::float as total from invoices where organization_id = ${org}`)[0]).toMatchObject({ status: 'paid', total: 150 });
    const session = await addSession(50);
    expect((await day()).toClose[0].package).toMatchObject({ id, remaining: 2, total: 3 });
    await close({ appointmentId: session, packageId: id });
    expect(await balance()).toEqual([[2, 1, true]]);
    const view = await day();
    expect(view.toRenew).toMatchObject([{ packageId: id, remaining: 1 }]);
    expect(await count('invoices')).toBe(1);
    // Déjà décomptée : ni deuxième décompte, ni facture en plus.
    await expect(close({ appointmentId: session, packageId: id })).rejects.toMatchObject({ code: 'SESSION_ALREADY_COUNTED' });
    await expect(close({ appointmentId: session, invoice: { description: 'Séance', amount: 50, vatRate: 0, paidWith: null } })).rejects.toMatchObject({ code: 'SESSION_ALREADY_COUNTED' });
  });

  it('ne dépasse jamais le nombre de séances, même en simultané', async () => {
    const id = await sell({ total: 2, alreadyUsed: 1 });
    const sessions = [await addSession(50), await addSession(74)];
    const results = await Promise.allSettled(sessions.map((appointmentId) => close({ appointmentId, packageId: id })));
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await balance()).toEqual([[2, 0, true]]);
    // La base refuse aussi, sans passer par l'application.
    await expect(sql`update appointments set package_id = ${id} where organization_id = ${org} and package_id is null`).rejects.toMatchObject({ code: '23514' });
  });

  it('décompte une absence sur demande et rend une séance annulée', async () => {
    const id = await sell();
    const [missed, cancelled] = [await addSession(50), await addSession(74)];
    await runManagedFixture(pro, () => markSessionAbsent({ organizationId: org, userId: pro }, { appointmentId: missed, packageId: id }));
    await sql`update appointments set package_id = ${id} where id = ${cancelled}`;
    expect(await balance()).toEqual([[2, 1, true]]);
    await runManagedFixture(pro, () => schedulingService.cancelAppointment(org, pro, { appointmentId: cancelled, reasonCode: 'other' }));
    expect(await balance()).toEqual([[1, 2, true]]);
  });

  it('refuse un forfait clôturé ou celui d’un autre patient', async () => {
    const [mine, theirs] = [await sell(), await sell({ patientId: other })];
    const session = await addSession(50);
    await expect(close({ appointmentId: session, packageId: theirs })).rejects.toMatchObject({ code: 'PACKAGE_UNAVAILABLE' });
    await runManagedFixture(pro, () => closeSessionPackage(org, mine));
    await expect(close({ appointmentId: session, packageId: mine })).rejects.toMatchObject({ code: 'PACKAGE_UNAVAILABLE' });
    expect(await count('clinical_encounters')).toBe(0);
  });

  it('reste invisible et intouchable depuis un autre cabinet', async () => {
    const id = await sell();
    const [outsider] = await sql`select i.provider_user_id from user_identities i join users u on u.id = i.app_user_id where u.email = 'pro_b@monservice.invalid'`;
    await sql.begin(async (tx) => {
      await tx`grant monservice_runtime to current_user with inherit false, set true`;
      await tx`select set_config('monservice.provider_user_id', ${outsider.provider_user_id}, true)`;
      await tx`set local role monservice_runtime`;
      expect(await tx`select public.current_organization_id() as id`).not.toEqual([{ id: org }]);
      expect(await tx`select id from session_packages where id = ${id}`).toHaveLength(0);
      expect((await tx`update session_packages set status = 'closed' where id = ${id}`).count).toBe(0);
    });
    expect(await balance()).toEqual([[0, 3, true]]);
  });
});
