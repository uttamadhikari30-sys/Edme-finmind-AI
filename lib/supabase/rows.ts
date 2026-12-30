/** The rows of a read. One that failed stops the page (app/(app)/error.tsx), so that an
 *  error is never shown as a zero. */
export function rowsOf<T = any>(q: { data: T[] | null; error: any }): T[] {
  if (q.error) throw q.error;
  return q.data ?? [];
}
