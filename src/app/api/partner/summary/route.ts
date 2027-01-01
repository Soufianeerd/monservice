import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db/server';
import { verifyPartnerTicket } from '@/lib/partner/ticket';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store' };
const reply = (body: object, status: number) => NextResponse.json(body, { status, headers });

/** Code PostgreSQL de l'erreur ou de sa cause (Drizzle enveloppe l'original). */
function databaseCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  if ('code' in error && typeof error.code === 'string') return error.code;
  return 'cause' in error ? databaseCode(error.cause) : undefined;
}

/**
 * Totaux d'utilisation lus par Business OS, de serveur à serveur. Désactivé
 * (503) tant que PARTNER_SUMMARY_SECRET n'est pas défini. Ne renvoie que des
 * nombres : voir la migration 0027.
 */
export async function GET(request: Request) {
  const ticket = verifyPartnerTicket(request.headers.get('authorization'), process.env.PARTNER_SUMMARY_SECRET);
  if (!ticket.ok) {
    return ticket.reason === 'disabled'
      ? reply({ error: 'Connexion non configurée' }, 503)
      : reply({ error: 'Ticket refusé' }, 401);
  }
  try {
    const rows = await db.execute<{ summary: Record<string, number> }>(
      sql`select public.partner_usage_summary(${ticket.ticketHash}) as summary`,
    );
    return reply({ contract: 'monservice.summary.v1', ...rows[0].summary }, 200);
  } catch (error: unknown) {
    if (databaseCode(error) === '42501') return reply({ error: 'Ticket refusé' }, 401);
    console.error('[partner] totaux indisponibles', databaseCode(error) ?? 'unknown');
    return reply({ error: 'Totaux indisponibles' }, 500);
  }
}
