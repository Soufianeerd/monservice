import { describe, expect, it } from 'vitest';
import { clientImportBatchSchema, createClientIndex, guessClientMapping, missingClientFields, readClients } from '@/lib/clients/import';
import { clientSchema } from '@/lib/validation/schemas';

const HEADERS = ['Raison sociale', 'Nom', 'Prénom', 'Tél', 'Mail', 'Adresse', 'CP', 'Ville', 'Remarques'];
const read = (...rows: string[][]) => readClients(rows, guessClientMapping(HEADERS));

describe('import de clients (général et BTP)', () => {
  it('reconnaît les colonnes et demande seulement une société ou un nom', () => {
    expect(guessClientMapping(HEADERS)).toEqual({ company: 0, lastName: 1, firstName: 2, phone: 3, email: 4, address: 5, zipCode: 6, city: 7, notes: 8 });
    expect(missingClientFields(guessClientMapping(['Téléphone', 'Ville']))).toEqual(['Société ou Nom']);
    expect(missingClientFields({ lastName: 0 })).toEqual([]);
  });

  it('garde la société comme nom et la personne comme contact ; un particulier porte son nom', () => {
    const rows = read(['Bati SARL', 'Durand', 'Claire', '612345678', 'c@exemple.fr', '1 rue A', '57000', 'Metz', 'VIP'], ['', 'Petit', 'Paul']);
    expect(rows[0]).toMatchObject({ ok: true, line: 2, client: { name: 'Bati SARL', contactFirstName: 'Claire', contactLastName: 'Durand', phone: '0612345678', zipCode: '57000', notes: 'VIP' } });
    expect(rows[1]).toMatchObject({ ok: true, line: 3, client: { name: 'Paul Petit', email: '', phone: '' } });
    expect(clientImportBatchSchema.safeParse(rows.flatMap((row) => (row.ok ? [row.client] : []))).success).toBe(true);
  });

  it('explique les lignes refusées et signale ce qui a été ignoré, sans rien deviner', () => {
    expect(read(['', '', 'Paul'])).toEqual([{ line: 2, ok: false, error: 'Nom ou société manquant' }]);
    expect(read(['', 'Petit', '', '', 'pas-un-mail', '', '1000'])[0]).toMatchObject({ ok: true, client: { email: '', zipCode: '1000' }, notes: ['e-mail ignoré : pas-un-mail', 'code postal à vérifier : 1000'] });
    expect(read(['', 'x'.repeat(201)])[0]).toMatchObject({ ok: false });
  });

  it('ne confond pas deux homonymes, mais écarte la même personne', () => {
    const rows = read(['', 'Martin', '', '0600000001'], ['', 'Martin', '', '0600000002'], ['', 'MARTIN', '', '+33 6 00 00 00 01'], ['', 'Martin']);
    expect(rows.map((row) => (row.ok ? 'ok' : row.error))).toEqual(['ok', 'ok', 'Déjà présent à la ligne 2', 'Déjà présent à la ligne 2']);
  });

  it('relancer la même liste ne recrée personne', () => {
    const index = createClientIndex<true>();
    const list = [{ name: 'Élan & Fils', email: 'a@b.fr', phone: null }, { name: 'Zoé', email: null, phone: null }];
    list.forEach((client) => index.add(client, true));
    expect(list.every((client) => index.find({ ...client, name: client.name.toUpperCase() }))).toBe(true);
    expect(index.find({ name: 'Autre', email: 'a@b.fr' })).toBeUndefined();
  });

  it('la saisie manuelle accepte un client sans e-mail et conserve code postal et contact', () => {
    const parsed = clientSchema.parse({ type: 'company', name: 'Paul Petit', email: '', zipCode: '54000', contactLastName: 'Petit', organizationId: 'o' });
    expect(parsed).toMatchObject({ name: 'Paul Petit', zipCode: '54000', contactLastName: 'Petit' });
    expect(clientSchema.safeParse({ name: 'X', email: 'faux', organizationId: 'o' }).success).toBe(false);
  });
});
