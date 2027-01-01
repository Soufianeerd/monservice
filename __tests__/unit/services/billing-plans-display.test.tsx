import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import BillingPlans from '@/components/settings/BillingPlans';
import { PLANS } from '@/lib/billing/plans';

vi.mock('@/components/auth/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

it('affiche les prix et plafonds réellement appliqués par le serveur', () => {
  const { container } = render(<BillingPlans />);
  for (const id of ['starter', 'pro', 'business'] as const) {
    expect(screen.getByText(`${PLANS[id].price} €`)).toBeTruthy();
  }
  expect(screen.getByText(`${PLANS.starter.limits.quotesPerMonth} devis par mois`)).toBeTruthy();
  expect(container.textContent).not.toMatch(/199|API/);
});
