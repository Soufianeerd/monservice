import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/stripe/webhook/route';
import { createSubscriptionCheckout } from '@/lib/stripe/billing';
import { getStripe } from '@/lib/stripe';
import { withWorkerDatabase } from '@/lib/db/worker-context';
import { userService } from '@/lib/services/user.service';
import { stripeEventService } from '@/lib/services/stripe-event.service';

vi.mock('@/lib/stripe', () => ({ isStripeConfigured: () => true, getStripe: vi.fn() }));
vi.mock('@/lib/db/worker-context', () => ({
  withWorkerDatabase: vi.fn((_authority: unknown, callback: () => unknown) => callback()),
}));
vi.mock('@/lib/services/invoice.service', () => ({ invoiceService: { markAsPaidFromStripeWebhook: vi.fn() } }));
vi.mock('@/lib/services/user.service', () => ({
  userService: { updateSubscriptionFromStripeWebhook: vi.fn(), setStripeCustomerId: vi.fn() },
}));
vi.mock('@/lib/services/stripe-event.service', () => ({
  stripeEventService: { markProcessedIfNew: vi.fn(), releaseOnFailure: vi.fn() },
}));

const constructEvent = vi.fn();
const createSession = vi.fn();
const update = vi.mocked(userService.updateSubscriptionFromStripeWebhook);

const metadata = { userId: 'pro-1', organizationId: 'org-1', tier: 'pro' };
const subscription = (over: object = {}) => ({
  id: 'sub_1', object: 'subscription', status: 'active', metadata,
  items: { data: [{ price: { id: 'price_pro' } }] }, ...over,
});

function deliver(type: string, object: object) {
  constructEvent.mockReturnValue({ id: 'evt_1', type, data: { object } });
  return POST(new Request('https://monservice.example/api/stripe/webhook', {
    method: 'POST', body: '{}', headers: { 'stripe-signature': 'signed' },
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_test');
  vi.stubEnv('STRIPE_PRICE_STARTER', 'price_starter');
  vi.stubEnv('STRIPE_PRICE_PRO', 'price_pro');
  vi.stubEnv('STRIPE_PRICE_BUSINESS', 'price_business');
  vi.mocked(getStripe).mockReturnValue({
    webhooks: { constructEvent }, checkout: { sessions: { create: createSession } },
  } as never);
  vi.mocked(stripeEventService.markProcessedIfNew).mockResolvedValue(false);
  createSession.mockResolvedValue({ url: 'https://checkout.stripe.com/session' });
});

it('pose l’identité du compte sur l’abonnement Stripe, pas seulement sur la session', async () => {
  await createSubscriptionCheckout(null, 'pro@example.invalid', 'price_pro', 'https://ok', 'https://ko', metadata);
  expect(createSession).toHaveBeenCalledWith(expect.objectContaining({ metadata, subscription_data: { metadata } }));
});

it('retire les droits payants à la résiliation', async () => {
  expect((await deliver('customer.subscription.deleted', subscription({ status: 'canceled' }))).status).toBe(200);
  expect(update).toHaveBeenCalledWith('pro-1', { subscriptionTier: 'free', subscriptionStatus: 'canceled' });
});

it('suit le prix réellement payé après un changement d’offre dans le portail Stripe', async () => {
  await deliver('customer.subscription.updated', subscription({ items: { data: [{ price: { id: 'price_starter' } }] } }));
  expect(update).toHaveBeenCalledWith('pro-1', { subscriptionTier: 'starter', subscriptionStatus: 'active' });
});

it('garde l’offre souscrite quand l’ancien tarif n’est plus configuré', async () => {
  await deliver('customer.subscription.updated', subscription({ items: { data: [{ price: { id: 'price_old' } }] } }));
  expect(update).toHaveBeenCalledWith('pro-1', { subscriptionTier: 'pro', subscriptionStatus: 'active' });
});

it('n’accorde aucun droit sans prix connu ni offre valide', async () => {
  await deliver('customer.subscription.updated', subscription({
    metadata: { userId: 'pro-1', tier: 'inconnue' }, items: { data: [{ price: { id: 'price_old' } }] },
  }));
  expect(update).toHaveBeenCalledWith('pro-1', { subscriptionTier: 'free', subscriptionStatus: 'active' });
});

it.each([
  ['format actuel', { parent: { subscription_details: { metadata } } }],
  ['ancien format', { subscription_details: { metadata } }],
])('suspend les droits après un échec de paiement (%s)', async (_label, details) => {
  await deliver('invoice.payment_failed', { id: 'in_1', object: 'invoice', metadata: {}, ...details });
  // Le rôle de base restreint n'écrit que sur le compte annoncé ici.
  expect(withWorkerDatabase).toHaveBeenCalledWith(
    { kind: 'stripe', eventId: 'evt_1', subjectId: 'pro-1' }, expect.any(Function),
  );
  expect(update).toHaveBeenCalledWith('pro-1', { subscriptionTier: 'free', subscriptionStatus: 'past_due' });
});

it('ne modifie rien si la signature est invalide', async () => {
  constructEvent.mockImplementation(() => { throw new Error('bad signature'); });
  const response = await POST(new Request('https://monservice.example/api/stripe/webhook', {
    method: 'POST', body: '{}', headers: { 'stripe-signature': 'forged' },
  }));
  expect(response.status).toBe(400);
  expect(update).not.toHaveBeenCalled();
});
