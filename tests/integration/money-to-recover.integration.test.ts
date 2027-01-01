// @vitest-environment node
import { provisionManagedFixture, runManagedFixture } from '../helpers/neon-managed-fixtures';
import { withFixtureMaintenance } from '../helpers/neon-fixtures';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { getMoneyToRecover } from '@/lib/services/money-to-recover.service';

vi.mock('server-only', () => ({}));

const url = new URL(process.env.DATABASE_URL!);
if (!process.env.NEON_BRANCH || process.env.NEON_BRANCH === 'production' || !url.hostname.endsWith('.neon.tech')) throw new Error('Isolated Neon test branch required');
const sql = postgres(url.toString());
const prefix = `recover-${randomUUID()}`;
const org = `${prefix}-org`, otherOrg = `${prefix}-other`, pro = `${prefix}-pro`, otherPro = `${prefix}-otherpro`;
const now = new Date('2027-03-15T10:00:00.000Z');

type Doc = { id: string; type: 'quote' | 'invoice'; status: string; total: number; date?: string; due?: string; subtype?: string; quote?: string; amountDue?: number };
async function doc(organization: string, d: Doc) {
  await sql`insert into invoices (id,organization_id,client_id,type,number,date,due_date,status,total_ht,tax_amount,total_ttc,amount_due,invoice_subtype,source_quote_id,created_at,updated_at)
    values (${`${prefix}-${d.id}`},${organization},${`${organization}-client`},${d.type},${`${prefix}-${d.id}`},${d.date ?? '2027-03-14'},${d.due ?? null},${d.status},${d.total},0,${d.total},${d.amountDue ?? 0},${d.subtype ?? 'standard'},${d.quote ? `${prefix}-${d.quote}` : null},now(),now())`;
}
async function job(organization: string, user: string, id: string, status: 'in_progress' | 'completed', quote: string | null) {
  const jobId = `${prefix}-${id}`;
  await sql`insert into field_service_work_orders (id,organization_id,client_id,source_quote_id,created_by_user_id,reference,title,status,scheduled_start,scheduled_end)
    values (${jobId},${organization},${`${organization}-client`},${quote ? `${prefix}-${quote}` : null},${user},${jobId},${id},'scheduled','2027-03-01T08:00:00Z','2027-03-02T08:00:00Z')`;
  // La base impose les étapes : planifié, en cours, terminé (elle pose elle-même les dates réelles).
  await sql`update field_service_work_orders set status = 'in_progress' where id = ${jobId}`;
  if (status === 'completed') await sql`update field_service_work_orders set status = 'completed' where id = ${jobId}`;
}

beforeAll(async () => {
  for (const [organization, user] of [[org, pro], [otherOrg, otherPro]]) {
    await sql`insert into organizations (id,name,sector,profession,profile_type,country,created_at,updated_at) values (${organization},'Atelier','field_services','plumber','professional','France',now(),now())`;
    await sql`insert into users (id,email,name,organization_id,profile_type,created_at,updated_at) values (${user},${`${user}@example.test`},${user},${organization},'professional',now(),now())`;
    await sql`insert into clients (id,name,organization_id,created_at,updated_at) values (${`${organization}-client`},'Durand',${organization},now(),now())`;
    await provisionManagedFixture(sql, user);
  }
  // À facturer : 1000 moins 300 d'acompte déjà facturé.
  await doc(org, { id: 'q-due', type: 'quote', status: 'accepted', total: 1000 });
  await doc(org, { id: 'deposit', type: 'invoice', status: 'paid', total: 300, subtype: 'deposit', quote: 'q-due' });
  await job(org, pro, 'job-due', 'completed', 'q-due');
  // Déjà facturé, pas terminé, ou sans devis : ignorés.
  await doc(org, { id: 'q-done', type: 'quote', status: 'accepted', total: 500 });
  await doc(org, { id: 'final', type: 'invoice', status: 'paid', total: 500, subtype: 'final', quote: 'q-done' });
  await job(org, pro, 'job-done', 'completed', 'q-done');
  await doc(org, { id: 'q-open', type: 'quote', status: 'accepted', total: 700 });
  await job(org, pro, 'job-open', 'in_progress', 'q-open');
  await job(org, pro, 'job-alone', 'completed', null);
  // Factures : en retard, due aujourd'hui, brouillon.
  await doc(org, { id: 'late', type: 'invoice', status: 'sent', total: 240, amountDue: 200, due: '2027-03-14' });
  await doc(org, { id: 'today', type: 'invoice', status: 'sent', total: 90, due: '2027-03-15' });
  await doc(org, { id: 'draft', type: 'invoice', status: 'draft', total: 80, due: '2027-01-01' });
  // Devis : sept jours pile, puis six jours.
  await doc(org, { id: 'q-silent', type: 'quote', status: 'viewed', total: 360, date: '2027-03-08' });
  await doc(org, { id: 'q-recent', type: 'quote', status: 'sent', total: 50, date: '2027-03-09' });
  await sql`insert into field_service_assets (id,organization_id,client_id,label,status,next_maintenance_on) values
    (${`${prefix}-a1`},${org},${`${org}-client`},'Chaudière','active','2027-03-14'),
    (${`${prefix}-a2`},${org},${`${org}-client`},'Pompe','active','2027-03-15'),
    (${`${prefix}-a3`},${org},${`${org}-client`},'Ancienne','decommissioned','2027-01-01')`;
  await doc(otherOrg, { id: 'foreign', type: 'invoice', status: 'sent', total: 9999, due: '2027-01-01' });
});

afterAll(async () => {
  await withFixtureMaintenance(sql, async (tx) => {
    for (const table of ['field_service_assets', 'field_service_work_order_status_history', 'field_service_work_orders']) await tx`delete from ${sql(table)} where organization_id in (${org},${otherOrg})`;
    await tx`update invoices set status = 'draft' where organization_id in (${org},${otherOrg})`;
    await tx`delete from invoices where organization_id in (${org},${otherOrg}) and source_quote_id is not null`;
    for (const table of ['invoices', 'clients', 'users']) await tx`delete from ${sql(table)} where organization_id in (${org},${otherOrg})`;
    await tx`delete from organizations where id in (${org},${otherOrg})`;
  });
  await sql.end();
});

it('compte seulement ce qui reste réellement à facturer, encaisser ou relancer', async () => {
  const data = await runManagedFixture(pro, () => getMoneyToRecover(org, now));
  expect(data.toInvoice).toEqual({ count: 1, amount: 700, items: [{ id: `${prefix}-q-due`, label: 'job-due', clientName: 'Durand', amount: 700 }] });
  expect(data.overdueInvoices).toMatchObject({ count: 1, amount: 200, items: [{ id: `${prefix}-late` }] });
  expect(data.silentQuotes).toMatchObject({ count: 1, amount: 360, items: [{ id: `${prefix}-q-silent` }] });
  expect(data.maintenanceOverdue).toBe(1);
});

it('ne montre rien d’une autre organisation', async () => {
  const data = await runManagedFixture(pro, () => getMoneyToRecover(otherOrg, now));
  expect(data.overdueInvoices.count).toBe(0);
});
