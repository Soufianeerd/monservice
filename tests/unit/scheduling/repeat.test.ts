import { describe, expect, it } from 'vitest';
import { appointmentStartsSchema, repeatCount, repeatDates, repeatSlots, workOrderSlotsSchema } from '@/lib/scheduling/repeat';

describe('répétition des rendez-vous et interventions', () => {
  it('suit le rythme choisi', () => {
    expect(repeatDates('2027-01-06', 'w2', 3)).toEqual(['2027-01-06', '2027-01-20', '2027-02-03']);
    expect(repeatDates('2027-11-15', 'm3', 3)).toEqual(['2027-11-15', '2028-02-15', '2028-05-15']);
    expect(repeatDates('2028-02-29', 'y1', 3)).toEqual(['2028-02-29', '2029-02-28', '2030-02-28']);
  });
  it('ramène le 31 au dernier jour du mois, sans dériver ensuite', () => {
    expect(repeatDates('2027-01-31', 'm1', 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
  it('garde la même heure au changement d’heure, et la durée en jours', () => {
    const slots = repeatSlots('2027-03-22T09:00', '2027-03-23T17:30', 'w1', 2);
    const local = (value: string | null) => { const d = new Date(value!); return [d.getDate(), d.getHours(), d.getMinutes()]; };
    expect(local(slots[1].start)).toEqual([29, 9, 0]);
    expect(local(slots[1].end)).toEqual([30, 17, 30]);
    const shortMonth = repeatSlots('2027-01-29T14:00', '2027-01-31T10:00', 'm1', 2)[1];
    expect(Date.parse(shortMonth.end!)).toBeGreaterThan(Date.parse(shortMonth.start));
  });
  it('borne le nombre de fois dans l’écran et sur le serveur', () => {
    expect(['1', '41', '2.5', '', '12'].map((count) => repeatCount({ rhythm: 'w1', count }))).toEqual([null, null, null, null, 12]);
    const start = '2027-01-06T09:00:00.000Z';
    expect(appointmentStartsSchema.safeParse(Array(41).fill(start)).success).toBe(false);
    expect(appointmentStartsSchema.safeParse(['demain', start]).success).toBe(false);
    expect(workOrderSlotsSchema.safeParse([{ start, end: null }, { start, end: '2027-01-06T08:00:00Z' }]).success).toBe(false);
  });
});
