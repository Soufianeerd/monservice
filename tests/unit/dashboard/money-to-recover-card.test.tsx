import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import MoneyToRecoverCard from '@/components/dashboard/MoneyToRecoverCard';

vi.mock('server-only', () => ({}));

const none = { count: 0, amount: 0, items: [] };

describe('MoneyToRecoverCard', () => {
  it('additionne chantiers et factures en retard, sans les devis', () => {
    render(<MoneyToRecoverCard data={{
      toInvoice: { count: 4, amount: 1000, items: [{ id: 'q1', label: 'Chaudière', clientName: 'Durand', amount: 400 }] },
      overdueInvoices: { count: 1, amount: 240, items: [{ id: 'f1', label: 'FAC-1', clientName: null, amount: 240 }] },
      silentQuotes: { count: 1, amount: 9000, items: [{ id: 'q2', label: 'DEV-2', clientName: 'Petit', amount: 9000 }] },
      maintenanceOverdue: 2,
    }} />);
    expect(screen.getByTestId('money-to-recover-total').textContent?.replace(/\s/g, '')).toBe('1240,00€');
    expect(screen.getByRole('link', { name: /Chaudière\s*Durand/ })).toHaveAttribute('href', '/facturation/devis/q1');
    expect(screen.getByRole('link', { name: /FAC-1/ })).toHaveAttribute('href', '/facturation/factures/f1');
    expect(within(screen.getByTestId('recover-to-invoice')).getByRole('link', { name: 'Voir tous les devis' })).toBeInTheDocument();
    expect(within(screen.getByTestId('recover-overdue')).queryByRole('link', { name: /Voir toutes/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /2 équipements ont dépassé/ })).toHaveAttribute('href', '/operations/equipements');
  });

  it('le dit clairement quand rien n’attend', () => {
    render(<MoneyToRecoverCard data={{ toInvoice: none, overdueInvoices: none, silentQuotes: none, maintenanceOverdue: 0 }} />);
    expect(screen.getByText(/Rien en attente/)).toBeInTheDocument();
    expect(screen.queryByTestId('money-to-recover-total')).not.toBeInTheDocument();
  });
});
