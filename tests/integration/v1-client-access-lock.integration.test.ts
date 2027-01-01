import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';

// 0026 et 0027. Chaque cas modifie le réglage DANS une transaction annulée :
// l'état partagé de la branche (ouvert pour les suites des portails) ne bouge pas.
const admin = postgres(process.env.NEON_ADMIN_DATABASE_URL!, { max: 1, onnotice: () => {} });
const runtime = postgres(process.env.NEON_RUNTIME_DATABASE_URL!, { max: 1, prepare: false, onnotice: () => {} });
class Rollback extends Error {}

const TABLES = ['clients', 'invoices', 'appointments', 'patient_profiles', 'clinical_documents', 'field_service_work_orders', 'messages', 'organizations'];

async function inTransaction(open: boolean, providerId: string, run: (tx: postgres.TransactionSql) => Promise<void>) {
  await admin.begin(async (tx) => {
    await tx`grant monservice_runtime to current_user with inherit false, set true`;
    await tx`update app_private.platform_settings set client_access_open = ${open}`;
    await tx`select set_config('monservice.provider_user_id', ${providerId}, true)`;
    await tx`set local role monservice_runtime`;
    await run(tx);
    throw new Rollback();
  }).catch((error: unknown) => { if (!(error instanceof Rollback)) throw error; });
}

const visible = async (tx: postgres.TransactionSql) => {
  const counts: Record<string, number> = {};
  for (const table of TABLES) counts[table] = (await tx`select count(*)::int as n from ${tx(table)}`)[0].n;
  return counts;
};

afterAll(async () => { await admin.end(); await runtime.end(); });

describe('Verrou V1 en base (0026)', () => {
  const providers: Record<string, string> = {};
  beforeAll(async () => {
    for (const email of ['client_fs_a@monservice.invalid', 'pro_fs_a@monservice.invalid']) {
      const [row] = await admin`select i.provider_user_id as id from user_identities i join users u on u.id = i.app_user_id where u.email = ${email}`;
      if (!row) throw new Error(`Mandatory fixture missing: ${email}`);
      providers[email] = row.id;
    }
  });

  it('ne laisse un compte client lire aucune ligne métier quand l’accès est fermé', async () => {
    const id = providers['client_fs_a@monservice.invalid'];
    let opened = 0;
    await inTransaction(true, id, async (tx) => { opened = Object.values(await visible(tx)).reduce((a, b) => a + b, 0); });
    // Témoin : sans ce contrôle, un jeu d'essai vide ferait passer le test.
    expect(opened).toBeGreaterThan(0);
    await inTransaction(false, id, async (tx) => {
      expect(Object.values(await visible(tx)).every((n) => n === 0)).toBe(true);
      // Sa propre ligne seulement, pour la redirection vers /acces-clients.
      const own = await tx`select email from users`;
      expect(own.map((row) => row.email)).toEqual(['client_fs_a@monservice.invalid']);
    });
  });

  it('refuse les écritures d’un client, y compris sur son propre compte', async () => {
    await inTransaction(false, providers['client_fs_a@monservice.invalid'], async (tx) => {
      await expect(tx.savepoint((sp) => sp`update users set name = 'x'`)).rejects.toMatchObject({ code: '42501' });
    });
  });

  it('ne change rien pour un professionnel', async () => {
    const id = providers['pro_fs_a@monservice.invalid'];
    const seen: Array<Record<string, number>> = [];
    for (const open of [true, false]) await inTransaction(open, id, async (tx) => { seen.push(await visible(tx)); });
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[1].clients).toBeGreaterThan(0);
  });

  it('interdit au rôle d’exécution de lire ou d’ouvrir le réglage', async () => {
    await expect(runtime`select * from app_private.platform_settings`).rejects.toMatchObject({ code: '42501' });
    await expect(runtime`update app_private.platform_settings set client_access_open = true`).rejects.toMatchObject({ code: '42501' });
    await expect(runtime`select public.client_access_is_open()`).rejects.toMatchObject({ code: '42501' });
  });
});

describe('Totaux pour Business OS (0027)', () => {
  it('ne renvoie que des nombres et consomme le ticket', async () => {
    const hash = (randomUUID() + randomUUID()).replaceAll('-', '').slice(0, 64);
    const [row] = await runtime`select public.partner_usage_summary(${hash}) as summary`;
    expect(Object.keys(row.summary).sort()).toEqual(['activeProfessionals30d', 'fieldWorkspaces', 'genericWorkspaces', 'invoices30d', 'newProfessionals30d', 'newProfessionals7d', 'paramedicalWorkspaces', 'professionals', 'quotes30d']);
    expect(Object.values(row.summary).every((value) => Number.isSafeInteger(value) && Number(value) >= 0)).toBe(true);
    expect(row.summary.professionals).toBeGreaterThan(0);
    await expect(runtime`select public.partner_usage_summary(${hash})`).rejects.toMatchObject({ code: '42501' });
    await expect(runtime`select * from app_private.partner_tickets`).rejects.toMatchObject({ code: '42501' });
  });
});
