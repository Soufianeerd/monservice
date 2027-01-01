'use server';

import { taskService } from '@/lib/services/task.service';
import { requireProfessional } from '@/lib/auth/session';
import { appointmentStartsSchema } from '@/lib/scheduling/repeat';
import { z } from 'zod';

/**
 * Les paramètres préfixés par `_` sont conservés pour la compatibilité des
 * appelants, mais leur valeur est ignorée : l'identité et l'organisation
 * proviennent exclusivement de la session serveur (MS-002, MS-005, MS-006).
 */

export async function findAllAction(_legacyOrganizationId?: unknown) {
  const { organizationId } = await requireProfessional();
  return taskService.findAll(organizationId);
}

export async function findByOrganizationAction(_legacyOrganizationId?: unknown) {
  const { organizationId } = await requireProfessional();
  return taskService.findByOrganization(organizationId);
}

export async function findByIdAction(id: string, _legacyOrganizationId?: unknown) {
  const { organizationId } = await requireProfessional();
  return taskService.findById(id, organizationId);
}

export async function findByEntityAction(
  entityType: string,
  entityId: string,
  _legacyOrganizationId?: unknown,
) {
  const { organizationId } = await requireProfessional();
  return taskService.findByEntity(entityType, entityId, organizationId);
}

export async function createAction(data: Record<string, unknown>, _legacyUserId?: unknown) {
  const { organizationId, userId } = await requireProfessional();
  return taskService.create({ ...data, organizationId } as never, userId);
}

const appointmentSeriesSchema = z.object({ title: z.string().trim().min(2).max(200), starts: appointmentStartsSchema }).strict();

/** Rendez-vous répété. Le résultat est renvoyé, jamais levé (message masqué en production). */
export async function createSeriesAction(raw: unknown) {
  const { organizationId, userId } = await requireProfessional();
  const parsed = appointmentSeriesSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const, error: 'Vérifiez l’objet, la date et le nombre de fois.' };
  try {
    return { ok: true as const, tasks: await taskService.createSeries(organizationId, parsed.data.title, parsed.data.starts, userId) };
  } catch (error: unknown) {
    console.error('[tasks] série impossible', error instanceof Error ? error.name : 'unknown');
    return { ok: false as const, error: 'L’enregistrement a échoué. Aucun rendez-vous n’a été créé.' };
  }
}

export async function updateAction(
  id: string,
  _legacyOrganizationId: unknown,
  data: Record<string, unknown>,
  _legacyUserId?: unknown,
) {
  const { organizationId, userId } = await requireProfessional();
  return taskService.update(id, organizationId, data as never, userId);
}

export async function markAsDoneAction(id: string, _legacyOrganizationId?: unknown, _legacyUserId?: unknown) {
  const { organizationId, userId } = await requireProfessional();
  return taskService.markAsDone(id, organizationId, userId);
}

export async function deleteAction(id: string, _legacyOrganizationId?: unknown, options?: { following?: boolean }) {
  const { organizationId, userId } = await requireProfessional();
  return taskService.delete(id, organizationId, userId, options?.following === true);
}
