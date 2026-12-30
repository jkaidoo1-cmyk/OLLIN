/**
 * Share-code matching helpers.
 *
 * Codes are compared without dashes and without case, so "cez772", "CEZ-772"
 * and " cez-772 " all name the same quiz. Stored codes often keep the dash
 * ("CEZ-772", "OLLIN-75B923"), so the database lookup tries the exact forms
 * before anything falls back to reading the whole table.
 */

/** Dashless uppercase form used for comparison. */
export function normalizeShareCode(code: string | null | undefined): string {
  return String(code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/**
 * Exact `share_code` values to try in one indexed lookup.
 * Includes the typed form, the uppercase form, the dashless form, and one dash
 * at every split point so a dashless input still hits a stored dashed row.
 */
export function shareCodeCandidates(code: string | null | undefined): string[] {
  const raw = String(code || "").trim();
  const norm = normalizeShareCode(raw);
  const set = new Set<string>();
  if (raw) {
    set.add(raw);
    set.add(raw.toUpperCase());
  }
  if (norm) {
    set.add(norm);
    for (let i = 1; i < norm.length; i++) {
      set.add(`${norm.slice(0, i)}-${norm.slice(i)}`);
    }
  }
  return [...set];
}

/** True when a stored share code equals the typed code in normalized form. */
export function shareCodeMatches(stored: string | null | undefined, code: string | null | undefined): boolean {
  const norm = normalizeShareCode(code);
  return !!norm && normalizeShareCode(stored) === norm;
}
