// Tâche planifiée Netlify : chaque matin (7 h UTC, soit 8 h en hiver et 9 h en
// été à Paris), déclenche les relances de factures et de devis et les demandes
// d'avis activées par chaque organisation. La route vérifie CRON_SECRET et
// s'exécute sous le rôle restreint monservice_reminders ; un même rappel ne
// part jamais deux fois, même si la tâche est relancée.
//
// Netlify n'exécute les fonctions planifiées que sur le déploiement publié.

import { callCronRoute } from '../lib/call-cron-route';

export default async function dailyAutomations(): Promise<Response> {
  return callCronRoute('daily-automations', '/api/reminders/check');
}

export const config = {
  schedule: '0 7 * * *',
};
