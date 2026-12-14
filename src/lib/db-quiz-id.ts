import { createHash } from "crypto";

/**
 * The database keys quizzes and questions by uuid, while the file store uses
 * readable `pq-…` ids. scripts/past-questions/sync-supabase.mjs derives that
 * uuid from the id; this is the same derivation on the server, so a quiz read
 * from the file store can still be found (and written) in Supabase.
 */
export const DB_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function dbQuizId(id: string): string {
  const raw = String(id || "").trim();
  if (!raw || DB_UUID_RE.test(raw)) return raw;
  const hex = createHash("sha1").update(`ollin-past-questions:${raw}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
