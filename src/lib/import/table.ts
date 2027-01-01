/**
 * Lecture d'une liste importée (patients, clients). Fonctions pures : le fichier
 * est lu dans le navigateur, seules les colonnes reconnues sont ensuite envoyées.
 */
export const MAX_IMPORT_ROWS = 5000;
export const IMPORT_BATCH_SIZE = 200;

export interface ImportColumn<K extends string = string> { key: K; label: string; required: boolean; names: readonly string[] }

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

export const isBlank = (row: readonly string[]) => row.every((cell) => cell === '');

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

export const normalizeHeader = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Associe les colonnes d'après leur titre ; l'utilisateur peut corriger. */
export function guessColumns<K extends string>(fields: readonly ImportColumn<K>[], headers: readonly string[]): Partial<Record<K, number>> {
  const mapping: Partial<Record<K, number>> = {};
  const normalized = headers.map(normalizeHeader);
  for (const field of fields) {
    // Ordre des synonymes = ordre de préférence.
    for (const name of field.names) {
      const index = normalized.indexOf(name);
      if (index >= 0) { mapping[field.key] = index; break; }
    }
  }
  return mapping;
}

/** Excel retire le zéro d'un numéro français saisi comme un nombre. */
export function parsePhone(raw: string): string {
  const value = raw.trim();
  return /^[1-9]\d{8}$/.test(value) ? `0${value}` : value;
}

function csvCell(value: string): string {
  // Neutralise les formules : le fichier sera rouvert dans un tableur.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`;
}
