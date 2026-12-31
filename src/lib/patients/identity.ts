/** Nom comparable : sans accents, casse, tirets ni apostrophes. */
export function normalizePersonName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
