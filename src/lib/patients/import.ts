import { normalizePersonName } from './identity';
import type { PatientSexCode } from './types';
import { patientCreateSchema, type PatientCreateInput } from './validation';

/**
 * Import d'une liste de patients. Fonctions pures : le fichier est lu dans le
 * navigateur du praticien, seules les colonnes reconnues sont ensuite envoyées.
 */
export const MAX_IMPORT_ROWS = 5000;
export const IMPORT_BATCH_SIZE = 200;

export const IMPORT_FIELDS = [
  { key: 'birthName', label: 'Nom', required: true, names: ['nom', 'nom de naissance', 'nom de famille', 'nom patient', 'nom du patient', 'nom client', 'nom du client', 'last name', 'lastname', 'surname'] },
  { key: 'firstBirthName', label: 'Prénom', required: true, names: ['prenom', 'premier prenom', 'prenom de naissance', 'prenom patient', 'prenom du patient', 'prenom client', 'first name', 'firstname'] },
  { key: 'birthDate', label: 'Date de naissance', required: true, names: ['date de naissance', 'date naissance', 'naissance', 'ne le', 'nee le', 'ne e le', 'ddn', 'birth date', 'birthdate', 'date of birth'] },
  { key: 'usedName', label: 'Nom d’usage', required: false, names: ['nom d usage', 'nom usage', 'nom marital', 'nom d epouse', 'nom utilise'] },
  { key: 'sex', label: 'Sexe ou civilité', required: false, names: ['sexe', 'civilite', 'genre', 'titre', 'sex', 'gender'] },
  { key: 'phone', label: 'Téléphone', required: false, names: ['telephone', 'tel', 'telephone portable', 'telephone mobile', 'tel portable', 'tel mobile', 'portable', 'mobile', 'numero de telephone', 'phone'] },
  { key: 'email', label: 'E-mail', required: false, names: ['email', 'e mail', 'mail', 'courriel', 'adresse email', 'adresse e mail', 'adresse mail'] },
  { key: 'address', label: 'Adresse', required: false, names: ['adresse', 'adresse postale', 'rue', 'address'] },
  { key: 'postalCode', label: 'Code postal', required: false, names: ['code postal', 'cp', 'postal code', 'zip'] },
  { key: 'city', label: 'Ville', required: false, names: ['ville', 'commune', 'localite', 'city'] },
  { key: 'country', label: 'Pays', required: false, names: ['pays', 'country'] },
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number]['key'];
/** Numéro de colonne de chaque champ ; absent = non importé. */
export type ImportMapping = Partial<Record<ImportField, number>>;

export type ImportedRow =
  | { line: number; ok: true; patient: PatientCreateInput; notes: string[] }
  | { line: number; ok: false; error: string };

/** Lecture d'un texte séparé par « ; », « , » ou tabulation, guillemets compris. */
export function parseDelimited(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(input);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (input[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return cleanRows(rows);
}

const isBlank = (row: readonly string[]) => row.every((cell) => cell === '');

/**
 * Espaces retirés, lignes vides du début et de la fin supprimées. Celles du
 * milieu restent, pour que les numéros annoncés soient ceux du tableur.
 */
export function cleanRows(rows: string[][]): string[][] {
  const cleaned = Array.from(rows, (row) => (row ?? []).map((cell) => cell.replace(/\u00A0/g, ' ').trim()));
  const start = cleaned.findIndex((row) => !isBlank(row));
  if (start < 0) return [];
  let end = cleaned.length;
  while (isBlank(cleaned[end - 1])) end--;
  return cleaned.slice(start, end);
}

function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { ';': 0, '\t': 0, ',': 0 };
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === '\n' || char === '\r')) { if (Object.values(counts).some(Boolean)) break; }
    else if (!quoted && char in counts) counts[char]++;
  }
  return Object.entries(counts).reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0];
}

/** Excel français enregistre souvent en Windows-1252 : accents préservés. */
export function decodeText(bytes: ArrayBuffer): string {
  const head = new Uint8Array(bytes.slice(0, 2));
  if (head[0] === 0xff && head[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const normalizeHeader = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Associe les colonnes d'après leur titre ; le praticien peut corriger. */
export function guessMapping(headers: readonly string[]): ImportMapping {
  const mapping: ImportMapping = {};
  const normalized = headers.map(normalizeHeader);
  for (const field of IMPORT_FIELDS) {
    // Ordre des synonymes = ordre de préférence.
    for (const name of field.names) {
      const index = normalized.indexOf(name);
      if (index >= 0) { mapping[field.key] = index; break; }
    }
  }
  return mapping;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Date de naissance en AAAA-MM-JJ : 05/03/1985, 5.3.85, 1985-03-05 ou date Excel. */
export function parseBirthDate(raw: string, today: Date = new Date()): string | null {
  const value = raw.trim();
  let year: number, month: number, day: number;
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(value);
  if (match) [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?: .*)?$/.exec(value))) {
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (match[3].length === 2) {
      // « 85 » ne peut être que 1985 ; « 12 » serait 1912 ou 2012 : on ne devine pas.
      if (year <= today.getUTCFullYear() % 100) return null;
      year += 1900;
    }
  } else if (/^\d{4,5}(?:\.\d+)?$/.test(value)) {
    // Nombre de jours d'Excel (1 = 1er janvier 1900).
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86_400_000);
    [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
  } else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parseSex(raw: string): PatientSexCode {
  const value = normalizeHeader(raw);
  if (['f', 'femme', 'feminin', 'fille', 'mme', 'madame', 'mlle', 'mademoiselle', 'female', '2'].includes(value)) return 'female';
  if (['m', 'h', 'homme', 'masculin', 'garcon', 'mr', 'monsieur', 'male', '1'].includes(value)) return 'male';
  return 'unknown';
}

/** Excel retire le zéro d'un numéro français saisi comme un nombre. */
export function parsePhone(raw: string): string {
  const value = raw.trim();
  return /^[1-9]\d{8}$/.test(value) ? `0${value}` : value;
}

export const missingFields = (mapping: ImportMapping) => IMPORT_FIELDS.filter((field) => field.required && mapping[field.key] === undefined).map((field) => field.label);

/** Lignes prêtes à importer, ou refusées avec la raison. `rows` : sans la ligne de titres. */
export function readPatients(rows: readonly string[][], mapping: ImportMapping, today: Date = new Date()): ImportedRow[] {
  const seen = new Map<string, number>();
  return rows.flatMap((row, index): ImportedRow[] => (isBlank(row) ? [] : [readRow(row, index)]));

  function readRow(row: readonly string[], index: number): ImportedRow {
    const line = index + 2; // Numéro visible dans le tableur, titres compris.
    const cell = (field: ImportField) => { const column = mapping[field]; return column === undefined ? '' : (row[column] ?? '').trim(); };
    const refuse = (error: string): ImportedRow => ({ line, ok: false, error });
    if (!cell('birthName')) return refuse('Nom manquant');
    if (!cell('firstBirthName')) return refuse('Prénom manquant');
    if (!cell('birthDate')) return refuse('Date de naissance manquante');
    const birthDate = parseBirthDate(cell('birthDate'), today);
    if (!birthDate) return refuse(`Date de naissance illisible : ${cell('birthDate')} (attendu : JJ/MM/AAAA)`);

    const notes: string[] = [];
    let email = cell('email');
    if (email && !patientCreateSchema.shape.email.safeParse(email).success) { notes.push(`e-mail ignoré : ${email}`); email = ''; }
    const parsed = patientCreateSchema.safeParse({
      birthName: cell('birthName'), firstBirthName: cell('firstBirthName'), usedName: cell('usedName'), birthDate,
      sex: parseSex(cell('sex')), phone: parsePhone(cell('phone')), email, address: cell('address'), postalCode: cell('postalCode'), city: cell('city'), country: cell('country'),
    });
    if (!parsed.success) return refuse(parsed.error.issues[0]?.message ?? 'Ligne invalide');
    const key = patientKey(parsed.data);
    const first = seen.get(key);
    if (first !== undefined) return refuse(`Déjà présent à la ligne ${first}`);
    seen.set(key, line);
    return { line, ok: true, patient: parsed.data, notes };
  }
}

/** Même personne : mêmes nom, prénom (sans accents ni casse) et date de naissance. */
export function patientKey(patient: { birthName: string; firstBirthName: string; birthDate: string }): string {
  return [normalizePersonName(patient.birthName), normalizePersonName(patient.firstBirthName), patient.birthDate].join('|');
}

function csvCell(value: string): string {
  // Neutralise les formules : le fichier sera rouvert dans un tableur.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`;
}
