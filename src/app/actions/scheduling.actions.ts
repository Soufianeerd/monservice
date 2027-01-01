'use server';

import { prepareStarterPractice } from '@/lib/services/practice-starter.service';

import { requireProfessional } from '@/lib/auth/session';
import { schedulingService } from '@/lib/services/scheduling.service';
import { organizationService } from '@/lib/services/organization.service';
import { resolveWorkspace } from '@/lib/workspaces';
import { revalidatePath } from 'next/cache';
import { ZodError } from 'zod';
import { AppError, isAppError } from '@/lib/errors';
import { appointmentRepeatSchema, type SkippedSession } from '@/lib/scheduling/series';
import {
  appointmentTypeCreateSchema,
  appointmentTypeUpdateSchema,
  availabilityRuleCreateSchema,
  availabilityRuleUpdateSchema,
  availabilityExceptionCreateSchema,
  availabilityExceptionUpdateSchema,
  appointmentCreateSchema,
  appointmentRescheduleSchema,
  appointmentCalendarRangeSchema,
  appointmentCancelSchema,
  appointmentNoShowSchema,
  waitlistCreateSchema,
  waitlistUpdateSchema,
  waitlistResolveSchema,
  waitlistFiltersSchema,
  patientSearchSchema,
} from '@/lib/scheduling/validation';

async function requireParamedicalContext() {
  const context = await requireProfessional();
  if (!context.organizationId) {
    throw new AppError('Organization introuvable', 404, 'ORGANIZATION_NOT_FOUND');
  }
  const organization = await organizationService.getById(context.organizationId);
  if (!organization) {
    throw new AppError('Organization introuvable', 404, 'ORGANIZATION_NOT_FOUND');
  }
  const workspace = resolveWorkspace({
    sector: organization.sector,
    profession: organization.profession,
    country: organization.country,
  });
  if (workspace.type !== 'paramedical') {
    throw new AppError('Cette action est réservée au workspace paramédical', 403, 'PARAMEDICAL_ACCESS_FORBIDDEN');
  }
  return { ...context, organizationId: context.organizationId, userId: context.userId, organization, workspace };
}

// ==========================================
// BOOTSTRAP & SEARCH
// ==========================================
export async function getSchedulingBootstrapAction() {
  const { organizationId, userId } = await requireParamedicalContext();
  await prepareStarterPractice(organizationId, userId);
  return schedulingService.getSchedulingBootstrap(organizationId);
}

export async function searchPatientsAction(query: string, limit: number = 10) {
  const { organizationId } = await requireParamedicalContext();
  const valid = patientSearchSchema.parse({ query, limit });
  return schedulingService.searchPatients(organizationId, valid.query, valid.limit);
}

// ==========================================
// APPOINTMENT TYPES
// ==========================================
export async function listAppointmentTypesAction() {
  const { organizationId } = await requireParamedicalContext();
  return schedulingService.listAppointmentTypes(organizationId);
}

export async function createAppointmentTypeAction(data: unknown) {
  const { organizationId } = await requireParamedicalContext();
  const validData = appointmentTypeCreateSchema.parse(data);
  const result = await schedulingService.createAppointmentType(organizationId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/types-seances');
  return result;
}

export async function updateAppointmentTypeAction(data: unknown) {
  const { organizationId } = await requireParamedicalContext();
  const validData = appointmentTypeUpdateSchema.parse(data);
  const result = await schedulingService.updateAppointmentType(organizationId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/types-seances');
  return result;
}

export async function setAppointmentTypeActiveAction(id: string, isActive: boolean) {
  const { organizationId } = await requireParamedicalContext();
  const result = await schedulingService.setAppointmentTypeActive(organizationId, id, isActive);
  revalidatePath('/agenda');
  revalidatePath('/agenda/types-seances');
  return result;
}

export async function installParamedicalAppointmentTypePresetAction(rawPresetId: unknown) {
  const { organizationId, workspace } = await requireParamedicalContext();
  const professionPack = workspace.professionPack;

  if (!professionPack) {
    throw new AppError(
      'Aucun pack professionnel disponible pour cette organisation',
      403,
      'PROFESSION_PACK_REQUIRED',
    );
  }

  const presetId = typeof rawPresetId === 'string' ? rawPresetId.trim() : '';
  if (!presetId) {
    throw new AppError('Identifiant de type de séance requis', 400, 'INVALID_PRESET_ID');
  }

  const preset = professionPack.appointmentTypePresets.find((p) => p.id === presetId);
  if (!preset) {
    throw new AppError(
      'Type de séance prédéfini introuvable pour votre profession',
      400,
      'PRESET_NOT_FOUND',
    );
  }

  const existingTypes = await schedulingService.listAppointmentTypes(organizationId);
  const normalizedName = preset.name.trim().toLowerCase();
  const existing = existingTypes.find(
    (t) => t.name.trim().toLowerCase() === normalizedName && t.durationMinutes === preset.durationMinutes,
  );

  if (existing) {
    if (!existing.isActive) {
      const reactivated = await schedulingService.setAppointmentTypeActive(organizationId, existing.id, true);
      revalidatePath('/agenda');
      revalidatePath('/agenda/types-seances');
      return reactivated;
    }
    return existing;
  }

  const validData = appointmentTypeCreateSchema.parse({
    name: preset.name,
    description: preset.description,
    durationMinutes: preset.durationMinutes,
    bufferBeforeMinutes: preset.bufferBeforeMinutes,
    bufferAfterMinutes: preset.bufferAfterMinutes,
    slotStepMinutes: preset.slotStepMinutes,
  });

  const created = await schedulingService.createAppointmentType(organizationId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/types-seances');
  return created;
}

// ==========================================
// AVAILABILITY RULES & EXCEPTIONS
// ==========================================
export async function listAvailabilityAction(practitionerId?: string, locationId?: string) {
  const { organizationId } = await requireParamedicalContext();
  const [rules, exceptions] = await Promise.all([
    schedulingService.listAvailabilityRules(organizationId, practitionerId, locationId),
    schedulingService.listAvailabilityExceptions(organizationId, practitionerId, locationId),
  ]);
  return { rules, exceptions };
}

export async function createAvailabilityRuleAction(data: unknown) {
  const { organizationId } = await requireParamedicalContext();
  const validData = availabilityRuleCreateSchema.parse(data);
  const result = await schedulingService.createAvailabilityRule(organizationId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/disponibilites');
  return result;
}

export async function updateAvailabilityRuleAction(data: unknown) {
  const { organizationId } = await requireParamedicalContext();
  const validData = availabilityRuleUpdateSchema.parse(data);
  const result = await schedulingService.updateAvailabilityRule(organizationId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/disponibilites');
  return result;
}

export async function setAvailabilityRuleActiveAction(id: string, isActive: boolean) {
  const { organizationId } = await requireParamedicalContext();
  const result = await schedulingService.setAvailabilityRuleActive(organizationId, id, isActive);
  revalidatePath('/agenda');
  revalidatePath('/agenda/disponibilites');
  return result;
}

export async function createAvailabilityExceptionAction(data: unknown) {
  const { organizationId } = await requireParamedicalContext();
  const validData = availabilityExceptionCreateSchema.parse(data);
  const result = await schedulingService.createAvailabilityException(organizationId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/disponibilites');
  return result;
}

export async function updateAvailabilityExceptionAction(data: unknown) {
  const { organizationId } = await requireParamedicalContext();
  const validData = availabilityExceptionUpdateSchema.parse(data);
  const result = await schedulingService.updateAvailabilityException(organizationId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/disponibilites');
  return result;
}

export async function setAvailabilityExceptionActiveAction(id: string, isActive: boolean) {
  const { organizationId } = await requireParamedicalContext();
  const result = await schedulingService.setAvailabilityExceptionActive(organizationId, id, isActive);
  revalidatePath('/agenda');
  revalidatePath('/agenda/disponibilites');
  return result;
}

// ==========================================
// APPOINTMENTS
// ==========================================
export async function listAppointmentsForCalendarAction(params: unknown) {
  const { organizationId } = await requireParamedicalContext();
  const validParams = appointmentCalendarRangeSchema.parse(params);
  return schedulingService.listAppointmentsForCalendar(organizationId, validParams);
}

export async function getAppointmentByIdAction(id: string) {
  const { organizationId } = await requireParamedicalContext();
  return schedulingService.getAppointmentById(organizationId, id);
}

export type SaveAppointmentResult =
  | { ok: true; createdCount: number; skipped: SkippedSession[] }
  | { ok: false; error: string };

/**
 * Prend, répète ou replanifie un rendez-vous. Le refus (créneau pris, hors
 * horaires…) est renvoyé et non levé : en production, le message d'une
 * exception d'action serveur est masqué au praticien.
 */
export async function saveAppointmentAction(data: unknown, rawRepeat: unknown = null): Promise<SaveAppointmentResult> {
  const { organizationId, userId } = await requireParamedicalContext();
  const isReschedule = typeof data === 'object' && data !== null && 'appointmentId' in data;
  let outcome: { createdCount: number; skipped: SkippedSession[] } = { createdCount: 1, skipped: [] };
  try {
    if (isReschedule) {
      await schedulingService.rescheduleAppointment(organizationId, userId, appointmentRescheduleSchema.parse(data));
    } else if (rawRepeat) {
      const { createdCount, skipped } = await schedulingService.createAppointmentSeries(
        organizationId, userId, appointmentCreateSchema.parse(data), appointmentRepeatSchema.parse(rawRepeat),
      );
      outcome = { createdCount, skipped };
    } else {
      await schedulingService.createAppointment(organizationId, userId, appointmentCreateSchema.parse(data));
    }
  } catch (error: unknown) {
    if (isAppError(error)) return { ok: false, error: error.message };
    if (error instanceof ZodError) return { ok: false, error: error.issues[0]?.message ?? 'Données invalides.' };
    console.error('[scheduling] rendez-vous non enregistré', error instanceof Error ? error.name : 'unknown');
    return { ok: false, error: 'Le rendez-vous n’a pas pu être enregistré. Réessayez.' };
  }
  revalidatePath('/agenda');
  revalidatePath('/agenda/calendrier');
  revalidatePath('/agenda/liste-attente');
  revalidatePath('/dashboard');
  return { ok: true, ...outcome };
}

export async function cancelAppointmentAction(data: unknown) {
  const { organizationId, userId } = await requireParamedicalContext();
  const validData = appointmentCancelSchema.parse(data);
  const result = await schedulingService.cancelAppointment(organizationId, userId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/calendrier');
  revalidatePath('/agenda/liste-attente');
  return result;
}

export async function markAppointmentNoShowAction(appointmentId: string) {
  const { organizationId, userId } = await requireParamedicalContext();
  const validData = appointmentNoShowSchema.parse({ appointmentId });
  const result = await schedulingService.markAppointmentNoShow(organizationId, userId, validData.appointmentId);
  revalidatePath('/agenda');
  revalidatePath('/agenda/calendrier');
  revalidatePath('/agenda/liste-attente');
  return result;
}

// ==========================================
// WAITING LIST
// ==========================================
export async function listWaitlistEntriesAction(filters?: unknown) {
  const { organizationId } = await requireParamedicalContext();
  const validFilters = filters ? waitlistFiltersSchema.parse(filters) : undefined;
  return schedulingService.listWaitlistEntries(organizationId, validFilters);
}

export async function getWaitlistEntryByIdAction(id: string) {
  const { organizationId } = await requireParamedicalContext();
  return schedulingService.getWaitlistEntryById(organizationId, id);
}

export async function createWaitlistEntryAction(data: unknown) {
  const { organizationId, userId } = await requireParamedicalContext();
  const validData = waitlistCreateSchema.parse(data);
  const result = await schedulingService.createWaitlistEntry(organizationId, userId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/liste-attente');
  return result;
}

export async function updateWaitlistEntryAction(data: unknown) {
  const { organizationId, userId } = await requireParamedicalContext();
  const validData = waitlistUpdateSchema.parse(data);
  const result = await schedulingService.updateWaitlistEntry(organizationId, userId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/liste-attente');
  return result;
}

export async function resolveWaitlistEntryAction(data: unknown) {
  const { organizationId, userId } = await requireParamedicalContext();
  const validData = waitlistResolveSchema.parse(data);
  const result = await schedulingService.resolveWaitlistEntry(organizationId, userId, validData);
  revalidatePath('/agenda');
  revalidatePath('/agenda/calendrier');
  revalidatePath('/agenda/liste-attente');
  return result;
}

export async function listMatchingWaitlistForAppointmentAction(appointmentId: string) {
  const { organizationId } = await requireParamedicalContext();
  return schedulingService.listMatchingWaitlistForAppointment(organizationId, appointmentId);
}

