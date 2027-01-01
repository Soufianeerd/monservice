import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import appointmentReminders, { config as hourly } from '../../../netlify/functions/appointment-reminders.mjs';
import dailyAutomations, { config as daily } from '../../../netlify/functions/daily-automations.mjs';

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock.mockReset().mockResolvedValue(new Response('{}')));
  vi.stubEnv('URL', 'https://monservice.example');
  vi.stubEnv('CRON_SECRET', 'cron-test');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([
  ['rappels de rendez-vous', appointmentReminders, hourly, '0 * * * *', '/api/reminders/appointments/check'],
  ['relances quotidiennes', dailyAutomations, daily, '0 7 * * *', '/api/reminders/check'],
])('%s : la tâche planifiée appelle sa route avec le secret', async (_name, run, config, schedule, path) => {
  expect(config.schedule).toBe(schedule);
  expect((await run()).status).toBe(204);
  expect(String(fetchMock.mock.calls[0][0])).toBe(`https://monservice.example${path}`);
  expect(fetchMock.mock.calls[0][1].headers).toEqual({ 'x-cron-secret': 'cron-test' });
});

it('ne fait rien sans secret et signale une route en échec', async () => {
  fetchMock.mockResolvedValue(new Response('', { status: 500 }));
  expect((await appointmentReminders()).status).toBe(502);
  vi.stubEnv('CRON_SECRET', '');
  fetchMock.mockClear();
  expect((await appointmentReminders()).status).toBe(500);
  expect(fetchMock).not.toHaveBeenCalled();
});
