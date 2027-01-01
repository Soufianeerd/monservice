// @vitest-environment node
import { provisionManagedFixture, runManagedFixture } from '../helpers/neon-managed-fixtures';
import { withFixtureMaintenance } from '../helpers/neon-fixtures';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { calendarService } from '@/lib/services/calendar.service';
import { clientService } from '@/lib/services/client.service';
import { createFieldServiceWorkOrderSeries, transitionFieldServiceWorkOrder } from '@/lib/services/field-service-operations.service';
import { taskService } from '@/lib/services/task.service';

vi.mock('server-only', () => ({}));

const url = new URL(process.env.DATABASE_URL!);
if (!process.env.NEON_BRANCH || process.env.NEON_BRANCH === 'production' || !url.hostname.endsWith('.neon.tech')) throw new Error('Isolated Neon test branch required');
const sql = postgres(url.toString());
const prefix = `recurring-${randomUUID()}`;
const org = `${prefix}-org`, otherOrg = `${prefix}-other`, pro = `${prefix}-pro`, otherPro = `${prefix}-otherpro`;
const starts = ['2027-03-22T08:00:00.000Z', '2027-03-29T07:00:00.000Z', '2027-04-05T07:00:00.000Z'];
const person = (name: string, phone = '') => ({ name, email: '', phone, address: '', zipCode: '', city: '', country: '', website: '', contactFirstName: '', contactLastName: '', notes: '' });

beforeAll(async () => {
  for (const [organization, user] of [[org, pro], [otherOrg, otherPro]]) {
    await sql`insert into organizations (id,name,sector,profession,profile_type,country,created_at,updated_at) values (${organization},'Atelier','field_services','plumber','professional','France',now(),now())`;
    await sql`insert into users (id,email,name,organization_id,profile_type,created_at,updated_at) values (${user},${`${user}@example.test`},${user},${organization},'professional',now(),now())`;
    await provisionManagedFixture(sql, user);
  }
});
afterAll(async () => {
  await withFixtureMaintenance(sql, async (tx) => {
    for (const table of ['field_service_work_order_status_history', 'field_service_work_orders', 'tasks', 'clients', 'users']) await tx`delete from ${sql(table)} where organization_id in (${org},${otherOrg})`;
    await tx`delete from organizations where id in (${org},${otherOrg})`;
  });
  await sql.end();
});

describe('import de clients', () => {
  const run = (names: string[], limit: number | null = null, user = pro, organization = org) => runManagedFixture(user, () => clientService.importMany(organization, names.map((name) => person(name)), limit));
  it('ne recrée personne, respecte la limite et résiste à deux envois simultanés', async () => {
    expect(await run(['Durand', 'Petit'])).toEqual({ created: 2, duplicates: [], overLimit: [] });
    expect(await run(['DURAND', 'Neuf', 'Trop'], 3)).toEqual({ created: 1, duplicates: [0], overLimit: [2] });
    const results = await Promise.all([run(['Simultane']), run(['Simultane'])]);
    expect(results.map((result) => result.created).sort()).toEqual([0, 1]);
  });
  it('n’écrit jamais dans une autre organisation', async () => {
    await expect(run(['Intrus'], null, pro, otherOrg)).rejects.toThrow();
    expect(await sql`select 1 from clients where organization_id = ${otherOrg}`).toHaveLength(0);
  });
});

describe('séries', () => {
  it('supprime un rendez-vous et les suivants, en gardant le passé et les terminés', async () => {
    const tasks = await runManagedFixture(pro, () => taskService.createSeries(org, 'Cours', [...starts, '2027-04-12T07:00:00.000Z'], pro));
    await sql`update tasks set status = 'completed' where id = ${tasks[3].id}`;
    await runManagedFixture(pro, () => taskService.delete(tasks[1].id, org, pro, true));
    const left = await sql`select id from tasks where organization_id = ${org} order by due_date`;
    expect(left.map((row) => row.id)).toEqual([tasks[0].id, tasks[3].id]);
  });

  it('planifie les interventions, les montre dans l’agenda et annule la suite', async () => {
    const clientId = `${prefix}-client`;
    await sql`insert into clients (id,name,organization_id,created_at,updated_at) values (${clientId},'Syndic',${org},now(),now())`;
    await runManagedFixture(pro, () => createFieldServiceWorkOrderSeries(org, pro, { clientId, title: 'Entretien chaudière' }, starts.map((start) => ({ start, end: null }))));
    const orders = await sql`select id, series_id, status from field_service_work_orders where organization_id = ${org} order by scheduled_start`;
    expect(orders.map((row) => row.status)).toEqual(['scheduled', 'scheduled', 'scheduled']);
    expect(new Set(orders.map((row) => row.series_id)).size).toBe(1);

    const agenda = () => runManagedFixture(pro, () => calendarService.getEvents(org, '2027-03-01T00:00:00.000Z', '2027-05-01T00:00:00.000Z'));
    const shown = (await agenda()).filter((event) => event.extendedProps.type === 'operation');
    expect(shown.map((event) => event.start).sort()).toEqual(starts.map((start) => start.replace('.000', '')));
    expect(shown.every((event) => event.allDay === false)).toBe(true);

    await expect(runManagedFixture(otherPro, () => transitionFieldServiceWorkOrder(otherOrg, orders[1].id, 'cancelled', 'other', null, true))).rejects.toThrow();
    await runManagedFixture(pro, () => transitionFieldServiceWorkOrder(org, orders[1].id, 'cancelled', 'customer_request', null, true));
    expect((await sql`select status from field_service_work_orders where organization_id = ${org} order by scheduled_start`).map((row) => row.status)).toEqual(['scheduled', 'cancelled', 'cancelled']);
    expect((await agenda()).filter((event) => event.extendedProps.type === 'operation')).toHaveLength(1);
  });
});
