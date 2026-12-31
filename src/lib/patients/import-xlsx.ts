import { cleanRows, MAX_IMPORT_ROWS } from './import';

/** Texte d'un élément, sans les annotations phonétiques. */
function textOf(element: Element): string {
  return Array.from(element.getElementsByTagNameNS('*', 't')).filter((node) => node.parentElement?.localName !== 'rPh').map((node) => node.textContent ?? '').join('');
}

/** « BC12 » → 54 (colonnes comptées à partir de 0). */
function columnIndex(reference: string): number {
  return [...reference.replace(/\d+$/, '')].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

/**
 * Première feuille d'un classeur .xlsx, valeurs affichables seulement. Les
 * formules ne sont jamais évaluées : seul leur dernier résultat est lu.
 */
export async function readXlsx(bytes: ArrayBuffer): Promise<string[][]> {
  const { default: JSZip } = await import('jszip');
  const archive = await JSZip.loadAsync(bytes);
  const xml = async (path: string) => {
    const content = await archive.file(path)?.async('string');
    return content === undefined ? null : new DOMParser().parseFromString(content, 'application/xml');
  };
  const workbook = await xml('xl/workbook.xml');
  const relations = await xml('xl/_rels/workbook.xml.rels');
  const sheet = workbook?.getElementsByTagNameNS('*', 'sheet')[0];
  if (!workbook || !sheet) throw new Error('Classeur illisible');
  const relationId = sheet.getAttribute('r:id') ?? sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const target = Array.from(relations?.getElementsByTagNameNS('*', 'Relationship') ?? []).find((item) => item.getAttribute('Id') === relationId)?.getAttribute('Target');
  const content = await xml(target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml');
  if (!content) throw new Error('Feuille introuvable');

  const strings = await xml('xl/sharedStrings.xml');
  const shared = Array.from(strings?.getElementsByTagNameNS('*', 'si') ?? []).map(textOf);
  // Anciens classeurs Mac : dates comptées depuis 1904, ramenées à 1900.
  const mode1904 = workbook.getElementsByTagNameNS('*', 'workbookPr')[0]?.getAttribute('date1904');
  const dateStyles = mode1904 === '1' || mode1904 === 'true' ? readDateStyles(await xml('xl/styles.xml')) : new Set<number>();

  const rows: string[][] = [];
  for (const row of Array.from(content.getElementsByTagNameNS('*', 'row'))) {
    const cells: string[] = [];
    let next = 0;
    for (const cell of Array.from(row.getElementsByTagNameNS('*', 'c'))) {
      const reference = cell.getAttribute('r');
      const column = reference ? columnIndex(reference) : next;
      next = column + 1;
      if (column < 0 || column > 500) continue;
      const type = cell.getAttribute('t');
      const value = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
      while (cells.length < column) cells.push('');
      if (type === 's') cells[column] = shared[Number(value)] ?? '';
      else if (type === 'inlineStr') cells[column] = textOf(cell);
      else if (type === 'e') cells[column] = '';
      else if (!type && dateStyles.has(Number(cell.getAttribute('s') ?? '0')) && value) cells[column] = String(Number(value) + 1462);
      else cells[column] = value;
    }
    if (!cells.some(Boolean)) continue;
    // Excel n'écrit pas les lignes vides : la position vient du numéro de ligne.
    const position = Number(row.getAttribute('r') ?? rows.length + 1) - 1;
    if (position > MAX_IMPORT_ROWS * 2) throw new Error('Feuille trop longue');
    while (rows.length < position) rows.push([]);
    rows[position] = cells;
  }
  return cleanRows(rows);
}

/** Styles de cellule dont le format est une date (formats natifs et personnalisés). */
function readDateStyles(styles: Document | null): Set<number> {
  const custom = new Map(Array.from(styles?.getElementsByTagNameNS('*', 'numFmt') ?? []).map((item) => [item.getAttribute('numFmtId'), item.getAttribute('formatCode') ?? '']));
  const formats = Array.from(styles?.getElementsByTagNameNS('*', 'cellXfs')[0]?.getElementsByTagNameNS('*', 'xf') ?? []);
  return new Set(formats.flatMap((format, index) => {
    const id = Number(format.getAttribute('numFmtId') ?? '0');
    const code = custom.get(String(id));
    return (id >= 14 && id <= 22) || (code && /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]/g, ''))) ? [index] : [];
  }));
}
