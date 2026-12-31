// @vitest-environment node
import { provisionManagedFixture, runManagedFixture } from '../helpers/neon-managed-fixtures';
import { withFixtureMaintenance } from '../helpers/neon-fixtures';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { patientRegistryService } from '@/lib/services/patient-registry.service';
import { patientCreateSchema } from '@/lib/patients/validation';

vi.mock('server-only', () => ({}));

const url = new URL(process.env.DATABASE_URL!);
if (!process.env.NEON_BRANCH || process.env.NEON_BRANCH === 'production' || !url.hostname.endsWith('.neon.tech')) throw new Error('Isolated Neon test branch required');
const sql = postgres(url.toString());
const prefix = `import-${randomUUID()}`;
const org = `${prefix}-org`, otherOrg = `${prefix}-other`, pro = `${prefix}-pro`, otherPro = `${prefix}-otherpro`;
const person = (birthName: string, firstBirthName = 'Lea') => patientCreateSchema.parse({ birthName, firstBirthName, birthDate: '1990-01-01', sex: 'unknown' });
const run = (names: string[], user = pro, organization = org) => runManagedFixture(user, () => patientRegistryService.importPatients(organization, names.map((name) => person(name))));
const total = async (organization: string) => (await sql`select count(*)::int as n from patient_profiles where organization_id = ${organization}`)[0].n as number;

beforeAll(async () => {
  for (const [organization, user] of [[org, pro], [otherOrg, otherPro]]) {
    await sql`insert into organizations (id,name,sector,profession,profile_type,country,created_at,updated_at) values (${organization},'Cabinet','health','osteopath','professional','France',now(),now())`;
    await sql`insert into users (id,email,name,organization_id,profile_type,created_at,updated_at) values (${user},${`${user}@example.test`},${user},${organization},'professional',now(),now())`;
    await provisionManagedFixture(sql, user);
  }
});
afterAll(async () => {
  await withFixtureMaintenance(sql, async (tx) => {
    for (const table of ['patient_profiles', 'users']) await tx`delete from ${sql(table)} where organization_id in (${org},${otherOrg})`;
    await tx`delete from organizations where id in (${org},${otherOrg})`;
  });
  await sql.end();
});

describe('import des patients', () => {
  it('ajoute les personnes, puis rien quand le même fichier est relancé', async () => {
    expect(await run(['Durand', 'Lefèvre'])).toEqual({ created: 2, duplicates: [] });
    expect(await run(['DURAND', 'lefevre', 'Nouveau'])).toEqual({ created: 1, duplicates: [0, 1] });
    expect(await total(org)).toBe(3);
  });
  it('deux imports simultanés ne créent pas de doublon', async () => {
    const results = await Promise.all([run(['Simultane']), run(['Simultane'])]);
    expect(results.map((result) => result.created).sort()).toEqual([0, 1]);
  });
  it('reconnaît une personne archivée', async () => {
    await sql`update patient_profiles set is_active = false where organization_id = ${org} and birth_name = 'Durand'`;
    expect(await run(['Durand'])).toEqual({ created: 0, duplicates: [0] });
  });
  it('n’écrit jamais dans un autre cabinet et ignore ses doublons', async () => {
    expect(await run(['Durand'], otherPro, otherOrg)).toEqual({ created: 1, duplicates: [] });
    await expect(run(['Intrus'], pro, otherOrg)).rejects.toThrow();
    expect(await total(otherOrg)).toBe(1);
  });
});
