import { z } from 'zod';
import { MANUAL_PAYMENT_METHODS } from '@/lib/growth/payment';
import { MAX_SERIES_SESSIONS } from '@/lib/scheduling/series';

/**
 * État d'une séance dans « Aujourd'hui ».
 * - upcoming : pas encore commencée ;
 * - to_close : commencée, présence pas encore confirmée ;
 * - done     : présence confirmée (séance créée dans le dossier) ;
 * - no_show  : absence constatée.
 */
export type SessionState = 'upcoming' | 'to_close' | 'done' | 'no_show';

export interface PracticeDaySession {
  id: string;
  patientId: string;
  patientName: string;
  practitionerName: string;
  typeId: string;
  typeName: string;
  place: string;
  localDate: string;
  localStart: string;
  localEnd: string;
  state: SessionState;
  /** La séance est celle du praticien connecté : lui seul peut la clôturer. */
  mine: boolean;
  /** Note de la séance ; `null` quand la séance n'est pas à soi (secret professionnel). */
  note: 'none' | 'draft' | 'final' | null;
  invoice: { id: string; number: string; paid: boolean } | null;
  /** Forfait en cours du patient, tant que la séance n'est ni facturée ni décomptée. */
  package: { id: string; label: string; remaining: number; total: number } | null;
  /** Séance déjà décomptée d'un forfait. */
  countedInPackage: boolean;
}

export interface PracticeDay {
  /** Le compte connecté est un praticien du cabinet (et pas le secrétariat). */
  isPractitioner: boolean;
  today: PracticeDaySession[];
  /** Séances des jours précédents restées sans présence ni absence. */
  toClose: PracticeDaySession[];
  notesToWrite: Array<{ patientId: string; patientName: string; date: string; draft: boolean }>;
  unpaid: { count: number; total: number; oldest: Array<{ id: string; number: string; name: string; due: string; amount: number; late: boolean }> };
  toCallBack: Array<{ patientId: string; patientName: string; phone: string | null; date: string }>;
  /** Forfaits terminés ou à leur dernière séance, sans autre forfait en cours. */
  toRenew: Array<{ packageId: string; patientId: string; patientName: string; label: string; remaining: number }>;
  /** Dernier tarif facturé par type de séance, pour préremplir la facture. */
  prices: Record<string, { amount: number; vatRate: number }>;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

export const closeSessionSchema = z.object({
  appointmentId: z.string().min(1).max(200),
  note: z
    .object({
      content: z.string().trim().min(1, 'La note est vide.').max(50000, 'La note ne doit pas dépasser 50 000 caractères.'),
      final: z.boolean(),
    })
    .nullable(),
  invoice: z
    .object({
      description: z.string().trim().min(1, 'Indiquez le libellé de la facture.').max(255, 'Libellé trop long.'),
      amount: z.number({ message: 'Indiquez le montant de la facture.' }).positive('Indiquez le montant de la facture.').max(100000, 'Montant trop élevé.'),
      vatRate: z.union([z.literal(0), z.literal(5.5), z.literal(10), z.literal(20)]),
      paidWith: z.enum(MANUAL_PAYMENT_METHODS).nullable(),
    })
    .nullable(),
  /** Forfait à décompter, à la place d'une facture. */
  packageId: z.string().min(1).max(200).nullable(),
  next: z
    .object({
      localDate: z.string().regex(DATE, 'Date du prochain rendez-vous invalide.'),
      localStartTime: z.string().regex(TIME, 'Heure du prochain rendez-vous invalide.'),
      /** Nombre de séances à prendre, une par semaine. */
      count: z.number({ message: 'Indiquez le nombre de séances.' }).int('Indiquez un nombre entier de séances.').min(1, 'Indiquez au moins une séance.').max(MAX_SERIES_SESSIONS, `Au plus ${MAX_SERIES_SESSIONS} séances à la fois.`),
    })
    .nullable(),
}).refine((data) => !(data.invoice && data.packageId), { message: 'Choisissez la facture ou le forfait, pas les deux.', path: ['packageId'] });
export type CloseSessionInput = z.infer<typeof closeSessionSchema>;

export function sessionState(input: { status: string; startsAt: Date; hasEncounter: boolean; mine: boolean }, now: Date): SessionState {
  if (input.status === 'no_show') return 'no_show';
  if (input.startsAt.getTime() > now.getTime()) return 'upcoming';
  // Une séance d'un confrère n'expose pas l'existence de son dossier.
  return input.hasEncounter || !input.mine ? 'done' : 'to_close';
}
