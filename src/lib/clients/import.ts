import { z } from 'zod';
import { guessColumns, IMPORT_BATCH_SIZE, isBlank, parsePhone, type ImportColumn } from '@/lib/import/table';
import { normalizePersonName } from '@/lib/patients/identity';

const text = (max: number) => z.string().trim().max(max, `${max} caractères au plus`);

/** Un client repris d'une liste. Le nom affiché est la société, sinon la personne. */
export const clientImportSchema = z.object({
  name: text(200).min(1, 'Nom manquant'),
  email: z.union([z.email(), z.literal('')]),
  phone: text(50),
  address: text(300),
  zipCode: text(20),
  city: text(120),
  country: text(80),
  website: text(300),
  contactFirstName: text(120),
  contactLastName: text(120),
  notes: text(2000),
}).strict();
export type ClientImportInput = z.infer<typeof clientImportSchema>;
export const clientImportBatchSchema = z.array(clientImportSchema).min(1).max(IMPORT_BATCH_SIZE);

export type ClientImportField = 'company' | 'lastName' | 'firstName' | 'phone' | 'email' | 'address' | 'zipCode' | 'city' | 'country' | 'website' | 'notes';
export const CLIENT_IMPORT_FIELDS: readonly ImportColumn<ClientImportField>[] = [
  { key: 'company', label: 'Société', required: false, names: ['societe', 'raison sociale', 'entreprise', 'denomination', 'nom de la societe', 'nom societe', 'nom entreprise', 'company', 'company name'] },
  { key: 'lastName', label: 'Nom', required: false, names: ['nom', 'nom client', 'nom du client', 'nom de famille', 'nom complet', 'nom et prenom', 'nom prenom', 'client', 'last name', 'lastname', 'name'] },
  { key: 'firstName', label: 'Prénom', required: false, names: ['prenom', 'prenom client', 'prenom du client', 'first name', 'firstname'] },
  { key: 'phone', label: 'Téléphone', required: false, names: ['telephone', 'tel', 'telephone portable', 'telephone mobile', 'tel portable', 'tel mobile', 'portable', 'mobile', 'telephone fixe', 'fixe', 'numero de telephone', 'phone'] },
  { key: 'email', label: 'E-mail', required: false, names: ['email', 'e mail', 'mail', 'courriel', 'adresse email', 'adresse e mail', 'adresse mail'] },
  { key: 'address', label: 'Adresse', required: false, names: ['adresse', 'adresse postale', 'adresse de facturation', 'adresse 1', 'rue', 'address'] },
  { key: 'zipCode', label: 'Code postal', required: false, names: ['code postal', 'cp', 'postal code', 'zip'] },
  { key: 'city', label: 'Ville', required: false, names: ['ville', 'commune', 'localite', 'city'] },
  { key: 'country', label: 'Pays', required: false, names: ['pays', 'country'] },
  { key: 'website', label: 'Site web', required: false, names: ['site web', 'site internet', 'site', 'website'] },
  { key: 'notes', label: 'Notes', required: false, names: ['notes', 'note', 'commentaire', 'commentaires', 'remarque', 'remarques', 'observations'] },
];
export type ClientImportMapping = Partial<Record<ClientImportField, number>>;
export const guessClientMapping = (headers: readonly string[]): ClientImportMapping => guessColumns(CLIENT_IMPORT_FIELDS, headers);
export const missingClientFields = (mapping: ClientImportMapping) => (mapping.company === undefined && mapping.lastName === undefined ? ['Société ou Nom'] : []);

type Identity = { name: string; email?: string | null; phone?: string | null };
const phoneKey = (value?: string | null) => (value ?? '').replace(/^\s*(\+|00)33/, '0').replace(/\D/g, '');
const emailKey = (value?: string | null) => (value ?? '').trim().toLowerCase();

/**
 * Repère un client déjà connu : même nom, et même e-mail ou même téléphone.
 * Deux « Martin » aux coordonnées différentes restent deux clients ; si rien ne
 * permet de les distinguer, la ligne est signalée plutôt que créée en double.
 */
export function createClientIndex<T>() {
  const byName = new Map<string, Array<{ email: string; phone: string; tag: T }>>();
  return {
    add(client: Identity, tag: T) {
      const key = normalizePersonName(client.name);
      byName.set(key, [...(byName.get(key) ?? []), { email: emailKey(client.email), phone: phoneKey(client.phone), tag }]);
    },
    find(client: Identity): T | undefined {
      const email = emailKey(client.email), phone = phoneKey(client.phone);
      return byName.get(normalizePersonName(client.name))?.find((known) => {
        const sameEmail = email && known.email ? email === known.email : null;
        const samePhone = phone && known.phone ? phone === known.phone : null;
        return sameEmail || samePhone || (sameEmail === null && samePhone === null);
      })?.tag;
    },
  };
}

export type ImportedClientRow =
  | { line: number; ok: true; client: ClientImportInput; notes: string[] }
  | { line: number; ok: false; error: string };

/** Lignes prêtes à importer, ou refusées avec la raison. `rows` : sans la ligne de titres. */
export function readClients(rows: readonly (readonly string[])[], mapping: ClientImportMapping): ImportedClientRow[] {
  const seen = createClientIndex<number>();
  return rows.flatMap((row, index): ImportedClientRow[] => {
    if (isBlank(row)) return [];
    const line = index + 2; // Numéro visible dans le tableur, titres compris.
    const cell = (field: ClientImportField) => { const column = mapping[field]; return column === undefined ? '' : (row[column] ?? '').trim(); };
    const company = cell('company'), firstName = cell('firstName'), lastName = cell('lastName');
    if (!company && !lastName) return [{ line, ok: false, error: 'Nom ou société manquant' }];

    const notes: string[] = [];
    let email = cell('email');
    if (email && !clientImportSchema.shape.email.safeParse(email).success) { notes.push(`e-mail ignoré : ${email}`); email = ''; }
    // Excel retire le zéro de « 01000 » ; mais « 1000 » est aussi Bruxelles : on signale sans deviner.
    if (/^\d{4}$/.test(cell('zipCode')) && !cell('country')) notes.push(`code postal à vérifier : ${cell('zipCode')}`);

    const parsed = clientImportSchema.safeParse({
      name: company || [firstName, lastName].filter(Boolean).join(' '),
      email, phone: parsePhone(cell('phone')), address: cell('address'), zipCode: cell('zipCode'), city: cell('city'),
      country: cell('country'), website: cell('website'), notes: cell('notes'),
      contactFirstName: firstName, contactLastName: lastName,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return [{ line, ok: false, error: `${CLIENT_IMPORT_FIELDS.find((field) => field.key === issue?.path[0])?.label ?? 'Nom'} : ${issue?.message ?? 'valeur invalide'}` }];
    }
    const first = seen.find(parsed.data);
    if (first !== undefined) return [{ line, ok: false, error: `Déjà présent à la ligne ${first}` }];
    seen.add(parsed.data, line);
    return [{ line, ok: true, client: parsed.data, notes }];
  });
}
