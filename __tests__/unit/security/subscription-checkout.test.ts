import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/stripe/checkout/route';
import { requireProfessional } from '@/lib/auth/session';
import { userService } from '@/lib/services/user.service';
import { getStripe } from '@/lib/stripe';

vi.mock('@/lib/auth/session', () => ({ requireProfessional: vi.fn() }));
vi.mock('@/lib/services/user.service', () => ({ userService: { getUserProfile: vi.fn() } }));
vi.mock('@/lib/stripe', () => ({ isStripeConfigured: () => true, getStripe: vi.fn() }));

const list = vi.fn();
const createSession = vi.fn();
const createPortal = vi.fn();
const subscribe = (body: object = { tier: 'pro' }) =>
  POST(new Request('https://monservice.example/api/stripe/checkout', { method: 'POST', body: JSON.stringify(body) }));
const account = (stripeCustomerId: string | null) =>
  vi.mocked(userService.getUserProfile).mockResolvedValue({ id: 'pro-1', email: 'pro@example.invalid', stripeCustomerId } as never);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://monservice.example');
  vi.stubEnv('STRIPE_PRICE_PRO', 'price_pro');
  vi.mocked(requireProfessional).mockResolvedValue({ userId: 'pro-1', organizationId: 'org-1', profileType: 'professional' } as never);
  vi.mocked(getStripe).mockReturnValue({
    subscriptions: { list }, checkout: { sessions: { create: createSession } }, billingPortal: { sessions: { create: createPortal } },
  } as never);
  createSession.mockResolvedValue({ url: 'https://checkout.stripe.com/new' });
  createPortal.mockResolvedValue({ url: 'https://billing.stripe.com/manage' });
});

it.each(['active', 'trialing', 'past_due', 'unpaid', 'paused'])(
  'ouvre la gestion de l’offre, jamais un second paiement, si un abonnement est « %s »', async (status) => {
    account('cus_own');
    list.mockResolvedValue({ data: [{ status: 'canceled' }, { status }] });
    const response = await subscribe();
    expect(await response.json()).toEqual({ url: 'https://billing.stripe.com/manage' });
    expect(createPortal).toHaveBeenCalledWith({ customer: 'cus_own', return_url: 'https://monservice.example/parametres/facturation' });
    expect(createSession).not.toHaveBeenCalled();
  });

it.each(['canceled', 'incomplete_expired'])('permet de se réabonner après un abonnement « %s »', async (status) => {
  account('cus_own');
  list.mockResolvedValue({ data: [{ status }] });
  expect(await (await subscribe()).json()).toEqual({ url: 'https://checkout.stripe.com/new' });
  expect(createSession).toHaveBeenCalledWith(expect.objectContaining({ customer: 'cus_own' }));
});

it('ouvre le paiement d’un nouveau client', async () => {
  account(null);
  expect(await (await subscribe()).json()).toEqual({ url: 'https://checkout.stripe.com/new' });
  expect(list).not.toHaveBeenCalled();
});

it('n’ouvre aucun paiement si Stripe ne peut pas confirmer l’état de l’abonnement', async () => {
  account('cus_own');
  list.mockRejectedValue(new Error('Stripe indisponible'));
  expect((await subscribe()).status).toBeGreaterThanOrEqual(500);
  expect(createSession).not.toHaveBeenCalled();
});

it('refuse une offre inconnue', async () => {
  expect((await subscribe({ tier: 'free' })).status).toBe(400);
});
