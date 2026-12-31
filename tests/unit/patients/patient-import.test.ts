import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeText, guessMapping, missingFields, parseBirthDate, parseDelimited, parsePhone, parseSex, patientKey, readPatients, toCsv } from '@/lib/patients/import';
import { readXlsx } from '@/lib/patients/import-xlsx';

const today = new Date('2026-12-31T10:00:00Z');

describe('lecture du fichier', () => {
  it('reconnaît le séparateur, les guillemets et les retours à la ligne', () => {
    expect(parseDelimited('\uFEFFNom;Prénom\r\n"Du;rand";"Cl ""C"" aire"\r\n\r\n')).toEqual([['Nom', 'Prénom'], ['Du;rand', 'Cl "C" aire']]);
    expect(parseDelimited('Nom,Adresse\nDurand,"1 rue A\nBât. B"')).toEqual([['Nom', 'Adresse'], ['Durand', '1 rue A\nBât. B']]);
    expect(parseDelimited('Nom\tPrénom\nDurand\tClaire')).toEqual([['Nom', 'Prénom'], ['Durand', 'Claire']]);
  });
  it('garde les accents d’un CSV enregistré par Excel', () => {
    expect(decodeText(new Uint8Array([0x50, 0x72, 0xe9, 0x6e, 0x6f, 0x6d]).buffer)).toBe('Prénom');
    expect(decodeText(new Uint8Array(new TextEncoder().encode('Prénom')).buffer)).toBe('Prénom');
  });
  it('lit un vrai classeur Excel : dates, zéros, lignes vides', async () => {
    const file = readFileSync('tests/fixtures/patients.xlsx');
    const rows = await readXlsx(new Uint8Array(file).buffer);
    const mapping = guessMapping(rows[0]);
    expect(missingFields(mapping)).toEqual([]);
    const result = readPatients(rows.slice(1), mapping, today);
    expect(result).toHaveLength(3);
    expect(result[0]).toMatchObject({ ok: true, patient: { birthName: 'Lefèvre', firstBirthName: 'Élodie', birthDate: '1985-02-14', sex: 'female', phone: '0612345678', email: 'elodie@exemple.fr', postalCode: '01000' } });
    expect(result[1]).toMatchObject({ ok: true, patient: { birthName: "O'Brien", birthDate: '1972-03-05', sex: 'male', email: null } });
    expect(result[2]).toMatchObject({ line: 5, ok: false, error: 'Date de naissance manquante' });
  });
});

describe('valeurs', () => {
  it.each([['05/03/1985', '1985-03-05'], ['5.3.85', '1985-03-05'], ['1985-03-05', '1985-03-05'], ['1985-03-05T00:00:00', '1985-03-05'], ['31092', '1985-02-14'],
    ['31/02/1985', null], ['13/13/1985', null], ['05/03/12', null], ['bientôt', null]])('date %s', (raw, expected) => {
    expect(parseBirthDate(raw, today)).toBe(expected);
  });
  it('lit le sexe et rend son zéro au téléphone', () => {
    expect([parseSex('Mme'), parseSex('H'), parseSex('Féminin'), parseSex('?')]).toEqual(['female', 'male', 'female', 'unknown']);
    expect([parsePhone('612345678'), parsePhone('+33 6 12 34 56 78')]).toEqual(['0612345678', '+33 6 12 34 56 78']);
  });
});

describe('lignes', () => {
  const headers = ['NOM DE NAISSANCE', 'Prenom', 'Né(e) le', 'E-mail', 'Nom'];
  it('préfère le titre exact et signale les colonnes manquantes', () => {
    expect(guessMapping(headers)).toMatchObject({ birthName: 4, firstBirthName: 1, birthDate: 2, email: 3 });
    expect(missingFields(guessMapping(['Nom']))).toEqual(['Prénom', 'Date de naissance']);
  });
  it('refuse doublons et dates futures, garde la personne si l’e-mail est faux', () => {
    const mapping = { birthName: 0, firstBirthName: 1, birthDate: 2, email: 3 };
    const result = readPatients([['Durand', 'Hélène', '01/01/1980', 'faux'], ['DURAND', 'helene', '1980-01-01', ''], ['Futur', 'Jean', '01/01/2999', '']], mapping, today);
    expect(result[0]).toMatchObject({ line: 2, ok: true, patient: { email: null }, notes: ['e-mail ignoré : faux'] });
    expect(result[1]).toEqual({ line: 3, ok: false, error: 'Déjà présent à la ligne 2' });
    expect(result[2]).toMatchObject({ ok: false, error: 'La date de naissance ne peut pas être dans le futur' });
  });
  it('compare les personnes sans accents ni tirets', () => {
    expect(patientKey({ birthName: 'Le-Goff', firstBirthName: 'Zoé', birthDate: '2000-01-01' })).toBe(patientKey({ birthName: 'LE GOFF', firstBirthName: 'zoe', birthDate: '2000-01-01' }));
  });
  it('neutralise les formules du fichier rendu', () => {
    expect(toCsv([['=1+1', 'a;b']])).toBe('\uFEFF\'=1+1;"a;b"\r\n');
  });
});
