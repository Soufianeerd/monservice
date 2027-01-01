// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createSeriesAction: vi.fn(), createAction: vi.fn(), push: vi.fn(), calendar: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock('@fullcalendar/react', () => ({ default: (props: unknown) => { mocks.calendar(props); return null; } }));
vi.mock('@/app/actions/task.actions', () => ({ createSeriesAction: mocks.createSeriesAction, createAction: mocks.createAction, updateAction: vi.fn() }));
vi.mock('@/app/actions/calendar.actions', () => ({ getEventsAction: vi.fn() }));
vi.mock('@/app/actions/deal.actions', () => ({}));
vi.mock('@/app/actions/invoice.actions', () => ({}));
vi.mock('@/components/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u', organizationId: 'o' } }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('react-hot-toast', () => ({ toast: Object.assign(vi.fn(), { success: mocks.success, error: mocks.error }) }));

import CalendarView from '@/components/crm/CalendarView';

const events: never[] = [];
const range = { start: '2026-10-01T00:00:00.000Z', end: '2027-02-01T00:00:00.000Z' };
beforeEach(() => Object.values(mocks).forEach((mock) => mock.mockReset()));

function fill() {
  render(<CalendarView initialEvents={events} initialRange={range} />);
  fireEvent.click(screen.getByRole('button', { name: '+ Nouveau rendez-vous' }));
  fireEvent.change(screen.getByLabelText('Objet *'), { target: { value: 'Cours de piano' } });
  fireEvent.change(screen.getByLabelText('Date *'), { target: { value: '2027-01-20' } });
  fireEvent.change(screen.getByLabelText('Répéter'), { target: { value: 'w1' } });
  fireEvent.change(screen.getByLabelText('Nombre de fois'), { target: { value: '3' } });
}

it('enregistre toute la série et l’affiche aussitôt', async () => {
  mocks.createSeriesAction.mockImplementation(async ({ title, starts }: { title: string; starts: string[] }) => ({ ok: true, tasks: starts.map((dueDate, i) => ({ id: `t${i}`, title, dueDate })) }));
  fill();
  expect(screen.getByText(/au mercredi 3 février 2027/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
  await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('3 rendez-vous ajoutés'));
  expect(mocks.createSeriesAction.mock.calls[0][0].starts).toHaveLength(3);
  expect(mocks.createAction).not.toHaveBeenCalled();
  expect(screen.queryByText(/Aucun événement/)).toBeNull();
  expect((mocks.calendar.mock.lastCall![0] as { events: unknown[] }).events).toHaveLength(3);
});

it('garde la saisie et affiche la raison quand l’enregistrement échoue', async () => {
  mocks.createSeriesAction.mockResolvedValue({ ok: false, error: 'Échec' });
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('Échec'));
  expect((screen.getByLabelText('Objet *') as HTMLInputElement).value).toBe('Cours de piano');
});
