'use client';

import Link from 'next/link';
import { useMemo, useState, type ChangeEvent } from 'react';
import {
  decodeText, guessColumns, IMPORT_BATCH_SIZE, MAX_IMPORT_ROWS, parseDelimited, toCsv, type ImportColumn,
} from '@/lib/import/table';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const button = 'inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-medium disabled:opacity-50';
const secondary = `${button} border border-gray-300 bg-white text-gray-800 hover:bg-gray-50`;

export type ImportRow<T> = { line: number; ok: true; value: T; notes: string[] } | { line: number; ok: false; error: string };
export type ImportResult =
  | { ok: true; created: number; duplicates: number[]; overLimit?: { rows: number[]; reason: string } }
  | { ok: false; error: string };
type Mapping = Partial<Record<string, number>>;

/** Ce qui change d'une liste à l'autre. Tout le reste de l'écran est commun. */
export interface ListImportConfig<T> {
  fields: readonly ImportColumn[];
  missing: (mapping: Mapping) => string[];
  read: (rows: readonly string[][], mapping: Mapping) => ImportRow<T>[];
  send: (values: T[]) => Promise<ImportResult>;
  /** Valeur telle qu'elle sera enregistrée (Excel stocke une date comme un nombre). */
  example: (key: string, raw: string) => string;
  template: { fileName: string; rows: string[][] };
  listHref: string;
  text: {
    testId: string; list: string; title: string; one: string; many: string; addedOne: string; addedMany: string;
    view: string; headers: string; needed: string; rerun: string;
  };
}

type Rejected = { line: number; reason: string; cells: string[] };
type Outcome = { created: number; rejected: Rejected[]; interrupted: string | null };

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Reprise d'une liste existante : fichier Excel ou CSV, ou collage depuis un tableur. */
export default function ListImport<T>({ config }: { config: ListImportConfig<T> }) {
  const { text } = config;
  const [table, setTable] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [pasted, setPasted] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const missing = config.missing(mapping);
  const rows = useMemo(() => (table && missing.length === 0 ? config.read(table.slice(1), mapping) : []), [config, table, mapping, missing.length]);
  const ready = rows.filter((row) => row.ok);
  const refused = rows.filter((row) => !row.ok);
  const notes = ready.flatMap((row) => row.notes.map((note) => `Ligne ${row.line}, ${note}`));

  function load(next: string[][]) {
    if (next.length < 2) { setError(`Il faut une ligne de titres (${text.headers}…) puis au moins une ligne.`); return; }
    if (next.length - 1 > MAX_IMPORT_ROWS) { setError(`Fichier trop long : ${MAX_IMPORT_ROWS.toLocaleString('fr-FR')} lignes au plus. Partagez-le en plusieurs fichiers.`); return; }
    setError('');
    setTable(next);
    setMapping(guessColumns(config.fields, next[0]));
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setError('Fichier trop lourd (10 Mo au plus).'); return; }
    try {
      const bytes = await file.arrayBuffer();
      const signature = new Uint8Array(bytes.slice(0, 4));
      if (signature[0] === 0x50 && signature[1] === 0x4b) {
        const { readXlsx } = await import('@/lib/import/xlsx');
        load(await readXlsx(bytes));
      } else if (signature[0] === 0xd0 && signature[1] === 0xcf) {
        setError('Ancien format Excel (.xls). Ouvrez le fichier, puis enregistrez-le en « Classeur Excel (.xlsx) ».');
      } else load(parseDelimited(decodeText(bytes)));
    } catch {
      setError('Ce fichier n’a pas pu être lu. Vérifiez qu’il n’est pas protégé par un mot de passe, enregistrez-le en Excel (.xlsx) ou en CSV, puis réessayez.');
    }
  }

  async function runImport() {
    if (!table) return;
    const rejected: Rejected[] = refused.map((row) => ({ line: row.line, reason: row.ok ? '' : row.error, cells: table[row.line - 1] }));
    let created = 0;
    let interrupted: string | null = null;
    setError('');
    setProgress(0);
    for (let start = 0; start < ready.length; start += IMPORT_BATCH_SIZE) {
      const batch = ready.slice(start, start + IMPORT_BATCH_SIZE);
      const result = await config.send(batch.map((row) => row.value)).catch(() => ({ ok: false as const, error: 'Connexion interrompue.' }));
      if (!result.ok) { interrupted = result.error; break; }
      created += result.created;
      for (const index of result.duplicates) rejected.push({ line: batch[index].line, reason: 'Déjà dans votre liste', cells: table[batch[index].line - 1] });
      for (const index of result.overLimit?.rows ?? []) rejected.push({ line: batch[index].line, reason: result.overLimit!.reason, cells: table[batch[index].line - 1] });
      setProgress(Math.min(ready.length, start + batch.length));
    }
    setProgress(null);
    setOutcome({ created, rejected: rejected.sort((a, b) => a.line - b.line), interrupted });
  }

  const restart = () => { setTable(null); setOutcome(null); setPasted(''); setError(''); };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6" data-testid={text.testId}>
      <div className="border-b border-gray-200 pb-5">
        <Link href={config.listHref} className="text-sm text-gray-600 hover:underline">{text.list}</Link>
        <h1 className="mt-1 text-2xl font-bold text-gray-900">{text.title}</h1>
        <p className="mt-1 text-sm text-gray-600">Le fichier est lu sur votre appareil et n’est pas conservé. Seules les colonnes que vous choisissez sont enregistrées.</p>
      </div>

      {error && <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      {!table && !outcome && <>
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="font-semibold text-gray-900">Depuis un fichier</h2>
          <p className="mt-1 text-sm text-gray-600">Excel (.xlsx) ou CSV. La première ligne contient les titres ; {text.needed}.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <label className={`${button} cursor-pointer bg-indigo-600 text-white focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 hover:bg-indigo-700`}>
              Choisir un fichier
              <input type="file" data-testid="import-file" accept=".xlsx,.csv,.txt,.tsv,text/csv" onChange={(event) => void readFile(event)} className="sr-only" />
            </label>
            <button type="button" onClick={() => download(config.template.fileName, toCsv(config.template.rows))} className={secondary}>Télécharger un modèle</button>
          </div>
        </section>
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <label htmlFor="import-paste" className="font-semibold text-gray-900">Ou par copier-coller</label>
          <p className="mt-1 text-sm text-gray-600">Dans votre tableur, sélectionnez les cellules avec leurs titres, copiez, puis collez ici.</p>
          <textarea id="import-paste" value={pasted} onChange={(event) => setPasted(event.target.value)} rows={5} className="mt-3 block w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-base sm:text-sm" />
          <button type="button" disabled={!pasted.trim()} onClick={() => load(parseDelimited(pasted))} className={`${secondary} mt-3`}>Continuer</button>
        </section>
      </>}

      {table && !outcome && <>
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="font-semibold text-gray-900">Vérifiez les colonnes</h2>
          <div className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {config.fields.map((field) => {
              const column = mapping[field.key];
              const example = column === undefined ? '' : config.example(field.key, table.slice(1).map((row) => row[column]).find(Boolean) ?? '');
              return <div key={field.key}>
                <label htmlFor={`import-${field.key}`} className="block text-sm font-medium text-gray-900">{field.label}{field.required ? ' *' : ''}</label>
                <select id={`import-${field.key}`} value={column ?? ''} disabled={progress !== null}
                  onChange={(event) => setMapping((current) => ({ ...current, [field.key]: event.target.value === '' ? undefined : Number(event.target.value) }))}
                  className={`mt-1 block w-full rounded-md border bg-white px-3 py-2 text-base sm:text-sm ${field.required && column === undefined ? 'border-red-500' : 'border-gray-300'}`}>
                  <option value="">{field.required ? 'Choisir une colonne' : 'Ne pas importer'}</option>
                  {table[0].map((header, index) => <option key={index} value={index}>{header || `Colonne ${index + 1}`}</option>)}
                </select>
                {example && <p className="mt-1 truncate text-xs text-gray-600">Exemple : {example}</p>}
              </div>;
            })}
          </div>
        </section>

        <section className="rounded-xl border border-gray-200 bg-white p-5" aria-live="polite">
          {missing.length > 0
            ? <p className="text-sm text-red-700">Choisissez la colonne : {missing.join(', ')}.</p>
            : <>
              <p className="font-semibold text-gray-900" data-testid="import-summary">{ready.length} {ready.length > 1 ? text.many : text.one} à importer{refused.length > 0 && `, ${refused.length} ligne${refused.length > 1 ? 's' : ''} à corriger`}</p>
              {(refused.length > 0 || notes.length > 0) && <ul className="mt-3 max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-gray-700">
                {refused.slice(0, 50).map((row) => <li key={row.line}>Ligne {row.line} : {row.ok ? '' : row.error}</li>)}
                {notes.slice(0, 50).map((note) => <li key={note}>{note}</li>)}
              </ul>}
            </>}
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={restart} disabled={progress !== null} className={secondary}>Changer de fichier</button>
            <button type="button" data-testid="import-submit" onClick={() => void runImport()} disabled={progress !== null || ready.length === 0} className={`${button} bg-indigo-600 text-white hover:bg-indigo-700`}>
              {progress !== null ? `Import en cours : ${progress} sur ${ready.length}` : `Importer ${ready.length} ${ready.length > 1 ? text.many : text.one}`}
            </button>
          </div>
        </section>
      </>}

      {outcome && <section className="rounded-xl border border-gray-200 bg-white p-5" data-testid="import-outcome" role="status">
        <h2 className="text-lg font-semibold text-gray-900">{outcome.created} {outcome.created > 1 ? text.addedMany : text.addedOne}</h2>
        {outcome.interrupted && <p className="mt-2 text-sm text-red-700">{outcome.interrupted} L’import s’est arrêté avant la fin. Relancez le même fichier : {text.rerun}.</p>}
        {outcome.rejected.length > 0 && <>
          <p className="mt-3 text-sm text-gray-700">{outcome.rejected.length} ligne{outcome.rejected.length > 1 ? 's non importées' : ' non importée'} :</p>
          <ul className="mt-2 max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-gray-700">
            {outcome.rejected.slice(0, 100).map((row) => <li key={row.line}>Ligne {row.line} : {row.reason}</li>)}
          </ul>
        </>}
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href={config.listHref} className={`${button} bg-indigo-600 text-white hover:bg-indigo-700`}>{text.view}</Link>
          {outcome.rejected.length > 0 && table && <button type="button" onClick={() => download('lignes-a-corriger.csv', toCsv([[...table[0], 'Raison'], ...outcome.rejected.map((row) => [...table[0].map((_, index) => row.cells[index] ?? ''), row.reason])]))} className={secondary}>Télécharger ces lignes</button>}
          <button type="button" onClick={restart} className={secondary}>Importer un autre fichier</button>
        </div>
      </section>}
    </div>
  );
}
