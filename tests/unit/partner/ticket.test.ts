import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyPartnerTicket } from '@/lib/partner/ticket';

const secret = 'unit-test-secret-that-is-long-enough-123';
const now = 1_800_000_000;
const base = { iss: 'business-os', aud: 'monservice-summary', sub: 'owner', workspace: 'monservice', jti: 'a1b2c3d4-0000-4000-8000-000000000000', iat: now, exp: now + 60 };
const sign = (payload: object, key = secret) => {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `Bearer ${encoded}.${createHmac('sha256', key).update(encoded).digest('base64url')}`;
};

describe('ticket Business OS', () => {
  it('accepte un ticket valide et rend une empreinte stable', () => {
    const first = verifyPartnerTicket(sign(base), secret, now);
    expect(first).toEqual({ ok: true, ticketHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(verifyPartnerTicket(sign(base), secret, now + 5)).toEqual(first);
  });

  it('reste désactivé sans secret assez long', () => {
    for (const value of [undefined, '', 'court']) {
      expect(verifyPartnerTicket(sign(base), value, now)).toEqual({ ok: false, reason: 'disabled' });
    }
  });

  it.each([
    ['absent', null],
    ['sans Bearer', sign(base).slice(7)],
    ['autre clé', sign(base, 'another-secret-that-is-long-enough-1234')],
    ['ticket destiné à Sales OS', sign({ ...base, aud: 'sales-os-summary' })],
    ['autre émetteur', sign({ ...base, iss: 'someone' })],
    ['expiré', sign({ ...base, iat: now - 120, exp: now - 60 })],
    ['durée trop longue', sign({ ...base, exp: now + 3600 })],
    ['émis dans le futur', sign({ ...base, iat: now + 300, exp: now + 330 })],
    ['sans identifiant', sign({ ...base, jti: undefined })],
    ['contenu modifié', sign(base).replace(/\./, 'x.')],
    ['charge non JSON', `Bearer bm9u.${createHmac('sha256', secret).update('bm9u').digest('base64url')}`],
  ])('refuse : %s', (_label, header) => {
    expect(verifyPartnerTicket(header, secret, now)).toEqual({ ok: false, reason: 'invalid' });
  });
});
