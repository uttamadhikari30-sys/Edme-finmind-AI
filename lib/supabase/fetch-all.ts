/* ============================================================================
 * Supabase returns at most 1000 rows per request by default. Reports that
 * aggregate journal lines or budget lines exceed that once there is a full
 * year of data, which silently under-counts every total. fetchAll pages
 * through a query with .range() until every row is retrieved.
 *
 * Pass a builder that applies .range(from, to) to your query. Add a stable
 * .order(...) on the query so paging does not skip or repeat rows.
 * ========================================================================== */
export async function fetchAll<T = any>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>,
  pageSize = 1000
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build(from, from + pageSize - 1);
    if (error) throw error;
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return rows;
}
