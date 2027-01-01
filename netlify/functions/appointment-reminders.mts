// Tâche planifiée Netlify : chaque heure, envoie par e-mail les rappels de
// rendez-vous (la veille et environ 2 h avant). Les fenêtres de
// `reminderWindow` couvrent un passage par heure ; un rappel réservé en base
// ne part jamais deux fois.
//
// Netlify n'exécute les fonctions planifiées que sur le déploiement publié.
import { callCronRoute } from '../lib/call-cron-route';

export default async function appointmentReminders(): Promise<Response> {
  return callCronRoute('appointment-reminders', '/api/reminders/appointments/check');
}

export const config = {
  schedule: '0 * * * *',
};
