import 'server-only';
import type { PlanId } from '@/lib/billing/plans';

export type PaidTier = Exclude<PlanId, 'free'>;

const PAID_TIERS: readonly PaidTier[] = ['starter', 'pro', 'business'];

export function isPaidTier(value: unknown): value is PaidTier {
  return PAID_TIERS.some((tier) => tier === value);
}

/** Correspondance offre ↔ prix Stripe, lue côté serveur uniquement. */
export function priceForTier(tier: PaidTier): string | undefined {
  return {
    starter: process.env.STRIPE_PRICE_STARTER,
    pro: process.env.STRIPE_PRICE_PRO,
    business: process.env.STRIPE_PRICE_BUSINESS,
  }[tier];
}

/**
 * Offre correspondant à un abonnement Stripe.
 *
 * Le prix payé fait foi : un changement d'offre dans le portail Stripe modifie
 * le prix mais pas les métadonnées. Celles-ci, posées par notre serveur, ne
 * servent que pour un ancien tarif qui n'est plus configuré.
 */
export function tierForSubscription(priceId: string | undefined, metadataTier: string | undefined): PlanId {
  const paid = priceId ? PAID_TIERS.find((tier) => priceForTier(tier) === priceId) : undefined;
  return paid ?? (isPaidTier(metadataTier) ? metadataTier : 'free');
}
