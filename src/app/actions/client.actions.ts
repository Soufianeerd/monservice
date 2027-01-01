'use server';

import { recordAudit } from '@/lib/audit/record';
import { clientService } from '@/lib/services/client.service';
import { requireProfessional } from '@/lib/auth/session';
import { revalidatePath } from 'next/cache';
import { assertQuota, getUserPlan } from '@/lib/billing/quota';
import { clientImportBatchSchema } from '@/lib/clients/import';

/**
 * Server actions — clients.
 *
 * Les paramètres préfixés par `_` sont conservés pour ne pas casser les
 * appelants existants, mais leur valeur est **délibérément ignorée** :
 * l'identité et l'organisation proviennent exclusivement de la session
 * serveur (anomalies MS-002, MS-005, MS-006).
 *
 * TODO(P2) : retirer ces paramètres et nettoyer les sites d'appel.
 */

export async function findAllAction(_legacyOrganizationId?: unknown) {
  const { organizationId } = await requireProfessional();
  return clientService.findAll(organizationId);
}

export async function findByIdAction(id: string, _legacyOrganizationId?: unknown) {
  const { organizationId } = await requireProfessional();
  return clientService.findById(id, organizationId);
}

export async function createAction(data: Record<string, unknown>, _legacyUserId?: unknown) {
  const ctx = await requireProfessional();
  const { organizationId, userId } = ctx;
  // Quota du plan appliqué côté serveur (anomalie MS-019).
  await assertQuota(ctx, 'clients');
  // L'organisation est forcée côté serveur : un client ne peut pas être créé
  // dans une organisation tierce en manipulant le corps de la requête.
  return clientService.create({ ...data, organizationId } as never, userId);
}

/**
 * Un lot de l'import. Le résultat est renvoyé, jamais levé (message masqué en
 * production). La limite de l'offre s'applique comme pour une création.
 */
export async function importClientsAction(rawClients: unknown): Promise<
  | { ok: true; created: number; duplicates: number[]; overLimit?: { rows: number[]; reason: string } }
  | { ok: false; error: string }
> {
  const { organizationId, userId } = await requireProfessional();
  const parsed = clientImportBatchSchema.safeParse(rawClients);
  if (!parsed.success) return { ok: false, error: 'Certaines lignes sont invalides.' };
  try {
    const plan = await getUserPlan(userId);
    const { overLimit, ...result } = await clientService.importMany(organizationId, parsed.data, plan.limits.clients);
    revalidatePath('/clients');
    return { ok: true, ...result, ...(overLimit.length > 0 ? { overLimit: { rows: overLimit, reason: `Limite de ${plan.limits.clients} clients de l’offre ${plan.name} atteinte` } } : {}) };
  } catch (error: unknown) {
    console.error('[clients] import impossible', error instanceof Error ? error.name : 'unknown');
    return { ok: false, error: 'L’enregistrement a échoué.' };
  }
}

export async function updateAction(
  id: string,
  _legacyOrganizationId: unknown,
  data: Record<string, unknown>,
  _legacyUserId?: unknown,
) {
  const { organizationId, userId } = await requireProfessional();
  return clientService.update(id, organizationId, data as never, userId);
}

export async function deleteWithCascadeAction(
  id: string,
  _legacyOrganizationId?: unknown,
  _legacyUserId?: unknown,
) {
  const { organizationId, userId } = await requireProfessional();
  const result = await clientService.deleteWithCascade(id, organizationId, userId);
  await recordAudit({ userId, organizationId, action: 'client.deleted', entityType: 'client', entityId: id });
  return result;
}
