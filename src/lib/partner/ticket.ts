import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Ticket signé présenté par Business OS (même format que pour Sales OS) :
 * `base64url(json).base64url(hmac-sha256)`. Durée de vie d'une minute, usage
 * unique (consommé en base par public.partner_usage_summary).
 */
export const PARTNER_AUDIENCE = 'monservice-summary';
const ISSUER = 'business-os';
const MAX_LIFETIME_SECONDS = 60;
const CLOCK_SKEW_SECONDS = 30;
const MAX_TICKET_LENGTH = 2048;

export type TicketCheck =
  | { ok: true; ticketHash: string }
  | { ok: false; reason: 'disabled' | 'invalid' };

const invalid: TicketCheck = { ok: false, reason: 'invalid' };

export function verifyPartnerTicket(
  authorization: string | null,
  secret: string | undefined,
  now = Math.floor(Date.now() / 1000),
): TicketCheck {
  if (!secret || Buffer.byteLength(secret) < 32) return { ok: false, reason: 'disabled' };
  if (!authorization?.startsWith('Bearer ') || authorization.length > MAX_TICKET_LENGTH) return invalid;
  const parts = authorization.slice('Bearer '.length).split('.');
  if (parts.length !== 2) return invalid;
  const [encoded, signature] = parts;
  const expected = Buffer.from(createHmac('sha256', secret).update(encoded).digest('base64url'));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return invalid;

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return invalid;
  }
  if (typeof payload !== 'object' || payload === null) return invalid;
  const { iss, aud, jti, iat, exp } = payload as Record<string, unknown>;
  if (iss !== ISSUER || aud !== PARTNER_AUDIENCE) return invalid;
  if (typeof jti !== 'string' || jti.length < 16 || jti.length > 100) return invalid;
  if (typeof iat !== 'number' || typeof exp !== 'number' || !Number.isInteger(iat) || !Number.isInteger(exp)) return invalid;
  if (exp <= iat || exp - iat > MAX_LIFETIME_SECONDS) return invalid;
  if (iat > now + CLOCK_SKEW_SECONDS || exp <= now) return invalid;
  return { ok: true, ticketHash: createHash('sha256').update(jti).digest('hex') };
}
