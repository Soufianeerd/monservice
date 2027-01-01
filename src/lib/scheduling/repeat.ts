import { z } from 'zod';
import { MAX_SERIES_SESSIONS } from './series';

/** Répétition d'un rendez-vous ou d'une intervention (univers général et BTP). */
export const REPEAT_RHYTHMS = [
  { code: 'w1', label: 'Chaque semaine', weeks: 1 },
  { code: 'w2', label: 'Toutes les 2 semaines', weeks: 2 },
  { code: 'w4', label: 'Toutes les 4 semaines', weeks: 4 },
  { code: 'm1', label: 'Chaque mois', months: 1 },
  { code: 'm3', label: 'Tous les 3 mois', months: 3 },
  { code: 'm6', label: 'Tous les 6 mois', months: 6 },
  { code: 'y1', label: 'Chaque année', months: 12 },
] as const;
export type RepeatRhythm = (typeof REPEAT_RHYTHMS)[number]['code'];
export type RepeatChoice = { rhythm: RepeatRhythm | ''; count: string };
export const NO_REPEAT: RepeatChoice = { rhythm: '', count: '6' };

const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (localDate: string) => new Date(`${localDate}T12:00:00Z`);

/** Nombre choisi, ou `null` s'il n'est pas utilisable. */
export function repeatCount(choice: RepeatChoice): number | null {
  const count = Number(choice.count);
  return Number.isInteger(count) && count >= 2 && count <= MAX_SERIES_SESSIONS ? count : null;
}

/** Dates locales de la série, première comprise. Le 31 devient le dernier jour des mois plus courts. */
export function repeatDates(firstDate: string, rhythm: RepeatRhythm, count: number): string[] {
  const rule = REPEAT_RHYTHMS.find((item) => item.code === rhythm)!;
  const first = utc(firstDate);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(first);
    if ('weeks' in rule) date.setUTCDate(first.getUTCDate() + 7 * rule.weeks * index);
    else {
      date.setUTCDate(1);
      date.setUTCMonth(first.getUTCMonth() + rule.months * index);
      const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
      date.setUTCDate(Math.min(first.getUTCDate(), lastDay));
    }
    return iso(date);
  });
}

/**
 * Créneaux d'une série à partir de saisies locales « AAAA-MM-JJTHH:MM ». L'heure
 * reste la même au changement d'heure, et la durée en jours est conservée.
 */
export function repeatSlots(start: string, end: string | null, rhythm: RepeatRhythm, count: number): Array<{ start: string; end: string | null }> {
  const [startDate, startTime] = start.split('T');
  const [endDate, endTime] = end ? end.split('T') : [null, null];
  const extraDays = endDate ? Math.round((utc(endDate).getTime() - utc(startDate).getTime()) / 86_400_000) : 0;
  return repeatDates(startDate, rhythm, count).map((date) => {
    const last = utc(date);
    last.setUTCDate(last.getUTCDate() + extraDays);
    return {
      start: new Date(`${date}T${startTime}`).toISOString(),
      end: endTime ? new Date(`${iso(last)}T${endTime}`).toISOString() : null,
    };
  });
}

const instant = z.iso.datetime({ offset: true });
export const appointmentStartsSchema = z.array(instant).min(2).max(MAX_SERIES_SESSIONS);
export const workOrderSlotsSchema = z.array(
  z.object({ start: instant, end: instant.nullable() }).strict()
    .refine((slot) => slot.end === null || Date.parse(slot.end) > Date.parse(slot.start), 'La fin planifiée doit être postérieure au début planifié'),
).min(2).max(MAX_SERIES_SESSIONS);
