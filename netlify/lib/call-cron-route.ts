/** Appelle une route planifiée du site publié, protégée par CRON_SECRET. */
export async function callCronRoute(name: string, path: string): Promise<Response> {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error(`[${name}] URL ou CRON_SECRET manquant : aucune exécution`);
    return new Response('not configured', { status: 500 });
  }
  const response = await fetch(new URL(path, base), { headers: { 'x-cron-secret': secret } });
  const body = await response.text();
  console.info(`[${name}]`, response.status, body.slice(0, 200));
  return new Response(null, { status: response.ok ? 204 : 502 });
}
