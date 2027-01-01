import { z } from 'zod';

export const MAX_SERIES_SESSIONS = 40;

/** Répétition d'un rendez-vous : `count` séances, une toutes les `everyWeeks` semaines. */
export const appointmentRepeatSchema = z.object({
  everyWeeks: z.number().int().min(1, 'Rythme invalide.').max(4, 'Rythme invalide.'),
  count: z.number({ message: 'Indiquez le nombre de séances.' }).int('Indiquez un nombre entier de séances.')
    .min(2, 'Une série compte au moins 2 séances.').max(MAX_SERIES_SESSIONS, `Une série compte au plus ${MAX_SERIES_SESSIONS} séances.`),
});
export type AppointmentRepeat = z.infer<typeof appointmentRepeatSchema>;

/** Date de la série non réservée : hors horaires (congé, fermeture) ou créneau pris. */
export type SkippedSession = { localDate: string; reason: 'closed' | 'taken' };

/** Même jour de semaine, `weeks` semaines plus tard (dates locales, sans fuseau). */
export function addWeeks(localDate: string, weeks: number): string {
  const date = new Date(`${localDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 7 * weeks);
  return date.toISOString().slice(0, 10);
}

/** Dates de la série, première séance comprise. */
export function seriesDates(firstDate: string, repeat: AppointmentRepeat): string[] {
  return Array.from({ length: repeat.count }, (_, index) => addWeeks(firstDate, index * repeat.everyWeeks));
}

export function formatSessionDate(localDate: string): string {
  return new Date(`${localDate}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function describeSkipped(skipped: readonly SkippedSession[]): string[] {
  return skipped.map((session) => `${formatSessionDate(session.localDate)} : ${session.reason === 'closed' ? 'hors de vos horaires' : 'créneau déjà pris'}`);
}
