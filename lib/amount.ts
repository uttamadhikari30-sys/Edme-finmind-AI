/** Amounts as people type them. "4,50,000", "₹ 45 L", "2.5 cr", "(500)". Empty is 0; null when it is not an amount. */
const UNIT: Record<string, number> = { "": 1, k: 1e3, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7 };
export function readAmount(text: string): number | null {
  const s = text.toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, "").replace(/^\((.+)\)$/, "-$1").replace("−", "-");
  if (s === "" || s === "-") return 0;
  const m = s.match(/^(-?(?:\d+\.?\d*|\.\d+))([a-z]*)$/), by = m && UNIT[m[2]];
  return m && by ? Math.round(Number(m[1]) * by * 100) / 100 : null;
}
/** 12345678 as 1,23,45,678. */
export const grouped = (n: number) => Math.round(n).toLocaleString("en-IN");
