/** Amounts as people type them. "4,50,000", "₹ 45 L", "2.5 cr", "1.2 M", "(500)". Empty is 0; null when it is not an amount. */
const UNIT: Record<string, number> = { "": 1, k: 1e3, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7, m: 1e6, mn: 1e6, million: 1e6, millions: 1e6 };
export function readAmount(text: string): number | null {
  const s = text.toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, "").replace(/^\((.+)\)$/, "-$1").replace("−", "-");
  if (s === "" || s === "-") return 0;
  const m = s.match(/^(-?(?:\d+\.?\d*|\.\d+))([a-z]*)$/), by = m && UNIT[m[2]];
  return m && by ? Math.round(Number(m[1]) * by * 100) / 100 : null;
}
/** What a cell of a cost sheet takes from the text typed in it: the digits with one decimal point, or an amount with its
 *  unit, such as 35 L or 2.5 cr. An empty cell stays empty, which is not 0. null when it is not an amount (yet). */
export function readCell(text: string): string | null {
  if (/[a-z]/i.test(text)) { const v = /\d/.test(text) ? readAmount(text) : null; return v !== null && v >= 0 && v < 1e13 ? String(v) : null; }
  const v = text.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
  return v.length <= 15 ? v : null;
}
/** 12345678 as 1,23,45,678. */
export const grouped = (n: number) => Math.round(n).toLocaleString("en-IN");
