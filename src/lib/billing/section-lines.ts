/**
 * Lignes sans lot (ou rattachées à un lot absent du document). Elles comptent
 * dans le total : tout écran ou PDF qui regroupe par lot doit aussi les montrer.
 */
export function linesOutsideSections<L extends { sectionId?: string | null }>(
  sections: readonly { id: string }[],
  lines: readonly L[],
): L[] {
  const known = new Set(sections.map((section) => section.id));
  return lines.filter((line) => !line.sectionId || !known.has(line.sectionId));
}

export const UNASSIGNED_SECTION_ID = 'unassigned-lines';
export const UNASSIGNED_SECTION_TITLE = 'Hors lot';

/** Lots à afficher, dans l'ordre, suivis des lignes hors lot s'il y en a. */
export function groupLinesBySection<S extends { id: string }, L extends { sectionId?: string | null }>(
  sections: readonly S[],
  lines: readonly L[],
): { key: string; section: S | null; lines: L[] }[] {
  const groups: { key: string; section: S | null; lines: L[] }[] = sections.map((section) => ({
    key: section.id,
    section,
    lines: lines.filter((line) => line.sectionId === section.id),
  }));
  const outside = linesOutsideSections(sections, lines);
  if (outside.length > 0) groups.push({ key: UNASSIGNED_SECTION_ID, section: null, lines: outside });
  return groups;
}
