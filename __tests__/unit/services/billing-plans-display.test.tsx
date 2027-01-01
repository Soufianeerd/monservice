import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import BillingPlans from '@/components/settings/BillingPlans';
import { PLANS } from '@/lib/billing/plans';

const session = vi.hoisted(() => ({ user: null as { subscriptionTier: string } | null }));
vi.mock('@/components/auth/AuthContext', () => ({ useAuth: () => session }));
beforeEach(() => { session.user = null; });

it('affiche les prix et plafonds réellement appliqués par le serveur', () => {
  const { container } = render(<BillingPlans />);
  for (const id of ['starter', 'pro', 'business'] as const) {
    expect(screen.getByText(`${PLANS[id].price} €`)).toBeTruthy();
  }
  expect(screen.getByText(`${PLANS.starter.limits.quotesPerMonth} devis par mois`)).toBeTruthy();
  expect(container.textContent).not.toMatch(/199|API/);
});

it('propose de changer d’offre, pas de s’abonner de nouveau, à un client déjà abonné', () => {
  session.user = { subscriptionTier: 'pro' };
  render(<BillingPlans />);
  expect(screen.getByText('Plan actuel')).toBeTruthy();
  expect(screen.getAllByText('Changer d’offre')).toHaveLength(2);
  expect(screen.queryByText('S’abonner')).toBeNull();
});
