'use server';

import { revalidatePath } from 'next/cache';
import { ZodError } from 'zod';
import { requireClinicalPractitionerContext } from '@/lib/clinical/auth';
import { isAppError } from '@/lib/errors';
import { createSessionPackageSchema } from '@/lib/packages/types';
import { closeSessionPackage, createSessionPackage } from '@/lib/services/session-package.service';

type PackageResult = { ok: true } | { ok: false; error: string };

async function run(patientPath: () => Promise<string>): Promise<PackageResult> {
  try {
    const patientId = await patientPath();
    for (const path of [`/patients/${patientId}`, '/dashboard', '/facturation/factures', '/facturation/tresorerie']) revalidatePath(path);
    return { ok: true };
  } catch (error: unknown) {
    if (isAppError(error)) return { ok: false, error: error.message };
    if (error instanceof ZodError) return { ok: false, error: error.issues[0]?.message ?? 'Données invalides.' };
    console.error('[packages] opération impossible', error instanceof Error ? error.name : 'unknown');
    return { ok: false, error: 'Le forfait n’a pas pu être enregistré. Rien n’a été modifié, réessayez.' };
  }
}

export async function createSessionPackageAction(rawInput: unknown): Promise<PackageResult> {
  const context = await requireClinicalPractitionerContext();
  return run(async () => {
    const input = createSessionPackageSchema.parse(rawInput);
    await createSessionPackage(context, input);
    return input.patientId;
  });
}

export async function closeSessionPackageAction(packageId: string): Promise<PackageResult> {
  const { organizationId } = await requireClinicalPractitionerContext();
  return run(() => closeSessionPackage(organizationId, String(packageId)));
}
