import { z } from 'zod';
import { MANUAL_PAYMENT_METHODS } from '@/lib/growth/payment';

export interface SessionPackageDTO {
  id: string;
  patientId: string;
  label: string;
  total: number;
  used: number;
  remaining: number;
  active: boolean;
  invoice: { id: string; number: string; paid: boolean } | null;
}

export const createSessionPackageSchema = z.object({
  patientId: z.string().min(1).max(200),
  label: z.string().trim().min(1, 'Donnez un nom au forfait.').max(120, 'Nom trop long (120 caractères au plus).'),
  total: z.number({ message: 'Indiquez le nombre de séances.' }).int('Indiquez un nombre entier de séances.').min(1, 'Indiquez au moins une séance.').max(200, 'Au plus 200 séances.'),
  alreadyUsed: z.number({ message: 'Indiquez les séances déjà faites.' }).int('Indiquez un nombre entier de séances.').min(0, 'Nombre de séances déjà faites invalide.'),
  invoice: z.object({
    amount: z.number({ message: 'Indiquez le prix du forfait.' }).positive('Indiquez le prix du forfait.').max(100000, 'Montant trop élevé.'),
    vatRate: z.union([z.literal(0), z.literal(5.5), z.literal(10), z.literal(20)]),
    paidWith: z.enum(MANUAL_PAYMENT_METHODS).nullable(),
  }).nullable(),
}).refine((data) => data.alreadyUsed < data.total, { message: 'Il doit rester au moins une séance.', path: ['alreadyUsed'] });
export type CreateSessionPackageInput = z.infer<typeof createSessionPackageSchema>;

export const remainingLabel = (remaining: number, total: number) =>
  remaining === 0 ? `terminé (${total} séances)` : `reste ${remaining} sur ${total}`;
