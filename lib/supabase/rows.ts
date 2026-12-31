/** The rows of a read. One that failed stops the page (app/(app)/error.tsx), so that an
 *  error is never shown as a zero. */
export function rowsOf<T = any>(q: { data: T[] | null; error: any }): T[] {
  if (q.error) throw q.error;
  return q.data ?? [];
}

/** One vertical or several. Left out: all that the reader may see. An empty list is none, never all. */
export type Only = string | string[];
/** Limits a read to these verticals. */
export function ofUnits<Q extends { eq(c: string, v: string): any; in(c: string, v: string[]): any }>(q: Q, only?: Only | null): Q {
  return !only ? q : typeof only === "string" ? q.eq("business_unit_id", only) : q.in("business_unit_id", only);
}
export const isOf = (only: Only | null | undefined, unit: string | null) => !only || (unit !== null && [only].flat().includes(unit));
