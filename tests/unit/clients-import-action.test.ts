import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ session: vi.fn(), plan: vi.fn(), known: [] as unknown[], inserted: [] as Record<string, unknown>[] }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ requireProfessional: mocks.session }));
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }));
vi.mock('@/lib/billing/quota', () => ({ assertQuota: vi.fn(), getUserPlan: mocks.plan }));
vi.mock('@/lib/services/user.service', () => ({ userService: {} }));
vi.mock('@/lib/db/server', () => {
  const tx = {
    execute: vi.fn(),
    select: () => ({ from: () => ({ where: () => Promise.resolve(mocks.known) }) }),
    insert: () => ({ values: (rows: Record<string, unknown>[]) => { mocks.inserted.push(...rows); return Promise.resolve(); } }),
  };
  return { db: { transaction: (run: (t: typeof tx) => unknown) => run(tx) } };
});

import { importClientsAction } from '@/app/actions/client.actions';

const client = (name: string, phone = '') => ({ name, email: '', phone, address: '', zipCode: '', city: '', country: '', website: '', contactFirstName: '', contactLastName: '', notes: '' });
beforeEach(() => {
  mocks.session.mockResolvedValue({ organizationId: 'org-session', userId: 'u' });
  mocks.plan.mockResolvedValue({ name: 'Gratuit', limits: { clients: 3 } });
  mocks.known = [{ name: 'Durand', email: null, phone: null }];
  mocks.inserted.length = 0;
});

it('écrit dans l’organisation de la session, écarte les doublons et respecte la limite de l’offre', async () => {
  const result = await importClientsAction([client('DURAND'), client('A'), client('B'), client('C')]);
  expect(result).toEqual({ ok: true, created: 2, duplicates: [0], overLimit: { rows: [3], reason: 'Limite de 3 clients de l’offre Gratuit atteinte' } });
  expect(mocks.inserted.map((row) => [row.name, row.organizationId])).toEqual([['A', 'org-session'], ['B', 'org-session']]);
});

it('refuse une organisation glissée dans la ligne, un lot trop long ou vide', async () => {
  for (const batch of [[{ ...client('A'), organizationId: 'autre' }], Array.from({ length: 201 }, (_, i) => client(`N${i}`)), []]) {
    expect(await importClientsAction(batch)).toEqual({ ok: false, error: 'Certaines lignes sont invalides.' });
  }
  expect(mocks.inserted).toEqual([]);
});
