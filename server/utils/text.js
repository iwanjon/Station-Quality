/**
 * Text as MySQL's accent and case insensitive collation compares it: "Ána" equals "ana".
 */
export const normalizeText = (text) =>
  String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
