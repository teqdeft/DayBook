// The company's time zone for the update's "a new company day" ask (CONTRACT 31, U8). The shell's
// UpdateEngine sets it from the settings the shell already reads, so AutoRefresh (rendered by the
// pages) knows the company day without each page passing it. A plain module value, like the store.
let zone = null;

/** @param {unknown} value the company's `timezone` setting; anything else clears it */
export function setCompanyZone(value) {
  zone = typeof value === 'string' && value.length > 0 ? value : null;
}

/** @returns {string | null} the company's time zone, or null before the shell has set it */
export function companyZone() {
  return zone;
}
