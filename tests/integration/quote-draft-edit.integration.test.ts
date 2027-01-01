// @vitest-environment node
import { provisionManagedFixture, runManagedFixture } from '../helpers/neon-managed-fixtures';
import { withFixtureMaintenance } from '../helpers/neon-fixtures';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { quoteService } from '@/lib/services/quote.service';

// Régression : un devis dont les lignes appartiennent à des lots doit rester
// modifiable, et chaque ligne rester rattachée au bon lot.
const url = new URL(process.env.DATABASE_URL!);
if (!process.env.NEON_BRANCH || process.env.NEON_BRANCH === 'production' || !url.hostname.endsWith('.neon.tech')) throw new Error('Isolated Neon test branch required');
const sql = postgres(url.toString());
const prefix = `quote-edit-${randomUUID()}`;
const org = `${prefix}-org`, pro = `${prefix}-pro`, client = `${prefix}-client`;

type DraftUpdate = Parameters<typeof quoteService.updateDraftQuote>[3];
type DraftLine = NonNullable<DraftUpdate['lines']>[number];
const line = (description: string, sectionId: string | null): DraftLine => ({
  sectionId, lineType: 'service', description, position: 0, quantity: 1, unitCode: 'unit', unitPrice: 100, discountRate: 0, taxRate: 20,
});
const lot = (id: string, title: string, position = 0) => ({ id, kind: 'lot' as const, title, position, isOptional: false, isSelected: true });

let quoteId = '';
const stored = async () => (await sql`select l.description, s.title from invoice_lines l left join invoice_sections s on s.id = l.section_id where l.invoice_id = ${quoteId} order by l.position`)
  .map((row) => [row.description, row.title]);
const update = (changes: Partial<DraftUpdate>) => runManagedFixture(pro, () => quoteService.updateDraftQuote(quoteId, org, pro, { id: quoteId, ...changes }));

beforeAll(async () => {
  await sql`insert into organizations (id,name,created_at,updated_at) values (${org},'Org',now(),now())`;
  await sql`insert into users (id,email,organization_id,profile_type,created_at,updated_at) values (${pro},${`${pro}@example.test`},${org},'professional',now(),now())`;
  await sql`insert into clients (id,organization_id,name,created_at,updated_at) values (${client},${org},'Client',now(),now())`;
  await provisionManagedFixture(sql, pro);
});
beforeEach(async () => {
  const quote = await runManagedFixture(pro, () => quoteService.createQuote(org, pro, {
    clientId: client, title: 'Devis', depositMode: 'none',
    sections: [lot('a', 'Lot A'), lot('b', 'Lot B', 1)], lines: [line('Une', 'a'), line('Deux', 'b')],
  }));
  quoteId = quote.id;
});
afterAll(async () => {
  await withFixtureMaintenance(sql, async (tx) => {
    for (const table of ['invoice_lines', 'invoice_sections', 'invoices', 'billing_document_sequences', 'clients', 'users']) await tx`delete from ${sql(table)} where organization_id = ${org}`;
    await tx`delete from organizations where id = ${org}`;
  });
  await sql.end();
});

describe('Modification d’un devis avec lots', () => {
  it('remplace les lots et les lignes ensemble', async () => {
    expect(await stored()).toEqual([['Une', 'Lot A'], ['Deux', 'Lot B']]);
    await update({ sections: [lot('x', 'Lot A modifié'), lot('y', 'Lot C', 1)], lines: [line('Une', 'x'), line('Trois', 'y'), line('Libre', null)] });
    expect(await stored()).toEqual([['Une', 'Lot A modifié'], ['Trois', 'Lot C'], ['Libre', null]]);
  });

  it('garde les lignes quand seuls les lots changent', async () => {
    const [first] = await sql`select id from invoice_sections where invoice_id = ${quoteId} order by position limit 1`;
    await update({ sections: [lot(first.id, 'Lot A renommé')] });
    expect(await stored()).toEqual([['Une', 'Lot A renommé'], ['Deux', null]]);
  });

  it('refuse un lot inconnu sans rien modifier', async () => {
    await expect(update({ sections: [lot('x', 'Lot X')], lines: [line('Une', 'inconnu')] })).rejects.toMatchObject({ code: 'INVALID_SECTION' });
    expect(await stored()).toEqual([['Une', 'Lot A'], ['Deux', 'Lot B']]);
  });
});
