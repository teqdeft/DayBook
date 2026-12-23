// Daybook's version labels (CONTRACT 31): 'M.mm', as APP_VERSION ('1.15'). Plain and client-safe:
// the server (What's new, its schemas), the update engine (U5) and the slides use the same rules.

/** 'M.mm' version labels ('1.15'). */
export const VERSION_PATTERN = /^\d{1,2}\.\d{2}$/;

/** @param {unknown} value @returns {boolean} */
export function isVersion(value) {
  return typeof value === 'string' && VERSION_PATTERN.test(value);
}

/** [major, minor] of a valid label. */
const partsOf = (label) => label.split('.').map(Number);

/**
 * Numeric by part ('1.10' > '1.09'); an invalid label sorts first (below every valid one), two
 * invalid labels compare equal.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {-1 | 0 | 1}
 */
export function compareVersions(a, b) {
  const goodA = isVersion(a);
  const goodB = isVersion(b);
  if (!goodA || !goodB) {
    if (goodA === goodB) return 0;
    return goodA ? 1 : -1;
  }
  const [majorA, minorA] = partsOf(a);
  const [majorB, minorB] = partsOf(b);
  const diff = majorA !== majorB ? majorA - majorB : minorA - minorB;
  return diff === 0 ? 0 : diff > 0 ? 1 : -1;
}
