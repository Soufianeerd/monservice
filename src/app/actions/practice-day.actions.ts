'use server';

import { revalidatePath } from 'next/cache';
import { z, ZodError } from 'zod';
import { requireProfessional } from '@/lib/auth/session';
import { findActiveClinicalPractitioner, requireClinicalPractitionerContext } from '@/lib/clinical/auth';
import { isAppError } from '@/lib/errors';
import { closeSessionSchema } from '@/lib/practice-day/types';
import { closeSession, getPracticeDay, markSessionAbsent } from '@/lib/services/practice-day.service';

export async function getPracticeDayAction() {
  const { organizationId, userId } = await requireProfessional();
  return getPracticeDay(organizationId, await findActiveClinicalPractitioner(organizationId, userId));
}

export type CloseSessionResult = ({ ok: true } & Awaited<ReturnType<typeof closeSession>>) | { ok: false; error: string };

/** Message lisible : une exception d'action serveur est masquée en production. */
export async function closeSessionAction(rawInput: unknown): Promise<CloseSessionResult> {
  const context = await requireClinicalPractitionerContext();
  try {
    const result = await closeSession(context, closeSessionSchema.parse(rawInput));
    for (const path of ['/dashboard', '/agenda/calendrier', '/patients', '/facturation/factures', '/facturation/tresorerie']) revalidatePath(path);
    return { ok: true, ...result };
  } catch (error: unknown) {
    if (isAppError(error)) return { ok: false, error: error.message };
    if (error instanceof ZodError) return { ok: false, error: error.issues[0]?.message ?? 'Données invalides.' };
    console.error('[practice-day] clôture impossible', error instanceof Error ? error.name : 'unknown');
    return { ok: false, error: 'La séance n’a pas pu être enregistrée. Rien n’a été modifié, réessayez.' };
  }
}

const absenceSchema = z.object({ appointmentId: z.string().min(1).max(200), packageId: z.string().min(1).max(200).nullable() });

export async function markSessionAbsentAction(rawInput: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const { organizationId, userId } = await requireClinicalPractitionerContext();
  try {
    await markSessionAbsent({ organizationId, userId }, absenceSchema.parse(rawInput));
    for (const path of ['/dashboard', '/agenda/calendrier']) revalidatePath(path);
    return { ok: true };
  } catch (error: unknown) {
    if (isAppError(error)) return { ok: false, error: error.message };
    console.error('[practice-day] absence impossible', error instanceof Error ? error.name : 'unknown');
    return { ok: false, error: 'L’absence n’a pas pu être enregistrée. Actualisez la page puis réessayez.' };
  }
}
