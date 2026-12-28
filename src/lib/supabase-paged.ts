/**
 * Read every row of a Supabase select, one page at a time.
 *
 * Supabase caps one response at 1000 rows. A single `.select()` on `quizzes`
 * silently dropped the oldest rows once the table passed 1000, so a host's
 * older quizzes vanished from every list and dashboard.
 */
export async function readAllPages<T>(
  page: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message?: string } | null }>,
  pageSize = 1000
): Promise<{ data: T[]; error: { message?: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) return { data: rows, error };
    rows.push(...((data || []) as T[]));
    if (!data || data.length < pageSize) break;
  }
  return { data: rows, error: null };
}
