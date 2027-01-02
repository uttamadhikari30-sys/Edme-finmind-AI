/** How an amount is written: pure, so that the server writes it as the pages do. What the user has chosen in the header
 *  is kept in lib/currency.ts. */
export type Unit = "actual" | "lakhs" | "crores" | "millions";
export type Currency = {
  code: string;
  symbol: string;
  rate: number;
  /** The unit chosen in the header. Comes with the currency from useCurrency(). */
  unit?: Unit;
};

export const CURRENCIES: Record<string, Currency> = {
  INR: { code: "INR", symbol: "₹",  rate: 1.0 },
  USD: { code: "USD", symbol: "$",  rate: 0.012 },
  AED: { code: "AED", symbol: "د.إ", rate: 0.044 },
  GBP: { code: "GBP", symbol: "£",  rate: 0.0095 },
  SGD: { code: "SGD", symbol: "S$", rate: 0.016 },
};

export const UNIT_DIVISOR: Record<Unit, number> = { actual: 1, lakhs: 1e5, crores: 1e7, millions: 1e6 };
export const UNIT_SUFFIX: Record<Unit, string> = { actual: "", lakhs: "L", crores: "Cr", millions: "M" };
const UNIT_DECIMALS: Record<Unit, number> = { actual: 0, lakhs: 2, crores: 2, millions: 1 };
/** For the amount of a single expense: to the thousand rupees in every unit, so that a small bill does not read as nothing. */
export const FINE_DECIMALS: Record<Unit, number> = { actual: 0, lakhs: 2, crores: 4, millions: 3 };

/** An amount in rupees as a number alone: "1.25". */
export function numberIn(inrValue: number, currency: Currency, unit: Unit, fine = false): string {
  if (inrValue == null || !Number.isFinite(inrValue)) return "—";
  const decimals = (fine ? FINE_DECIMALS : UNIT_DECIMALS)[unit];
  return ((inrValue * currency.rate) / UNIT_DIVISOR[unit]).toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
/** The same with its symbol and unit: "₹1.25 Cr". */
export function amountIn(inrValue: number, currency: Currency, unit: Unit, fine = false): string {
  if (inrValue == null || !Number.isFinite(inrValue)) return "—";
  const n = numberIn(Math.abs(inrValue), currency, unit, fine);
  // No minus sign on something that rounds to zero.
  const sign = inrValue < 0 && /[1-9]/.test(n) ? "-" : "";
  return `${sign}${currency.symbol}${n}${UNIT_SUFFIX[unit] ? " " + UNIT_SUFFIX[unit] : ""}`;
}
/** The unit of a table that shows numbers alone: "₹ Cr". */
export const unitName = (currency: Currency, unit: Unit): string => `${currency.symbol}${{ actual: "", lakhs: " Lakhs", crores: " Cr", millions: " M" }[unit]}`;
