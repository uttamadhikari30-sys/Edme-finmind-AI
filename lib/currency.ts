"use client";

import { useSyncExternalStore } from "react";

export type Currency = {
  code: string;
  symbol: string;
  rate: number;
  /** The unit chosen in the header. Comes with the currency from useCurrency(). */
  unit?: Unit;
};

export type Unit = "actual" | "lakhs" | "crores" | "millions";

export const CURRENCIES: Record<string, Currency> = {
  INR: { code: "INR", symbol: "₹",  rate: 1.0 },
  USD: { code: "USD", symbol: "$",  rate: 0.012 },
  AED: { code: "AED", symbol: "د.إ", rate: 0.044 },
  GBP: { code: "GBP", symbol: "£",  rate: 0.0095 },
  SGD: { code: "SGD", symbol: "S$", rate: 0.016 },
};

const UNIT_DIVISOR: Record<Unit, number> = {
  actual: 1,
  lakhs: 1e5,
  crores: 1e7,
  millions: 1e6,
};

const UNIT_SUFFIX: Record<Unit, string> = {
  actual: "",
  lakhs: "L",
  crores: "Cr",
  millions: "M",
};

const UNIT_DECIMALS: Record<Unit, number> = {
  actual: 0,
  lakhs: 2,
  crores: 2,
  millions: 1,
};

/** For the amount of a single expense: to the thousand rupees in every unit, so that a small bill does not read as nothing. */
const FINE_DECIMALS: Record<Unit, number> = { actual: 0, lakhs: 2, crores: 4, millions: 3 };

/* One choice of currency and unit for the whole app. Every screen starts from
 * the server's default and picks up the saved choice once it is running, so the
 * page the server sent and the page the browser builds always agree. */
type View = Currency & { unit: Unit };
const START: View = { ...CURRENCIES.INR!, unit: "lakhs" };
let view: View = START;
let loaded = false;
const listeners = new Set<() => void>();

function readSaved() {
  try {
    const cur = CURRENCIES[localStorage.getItem("fm_currency") ?? ""] ?? CURRENCIES.INR!;
    const u = localStorage.getItem("fm_unit") as Unit;
    view = { ...cur, unit: u in UNIT_DIVISOR ? u : "lakhs" };
  } catch {
    /* storage is blocked: keep the default */
  }
}
function subscribe(cb: () => void) {
  if (!loaded) {
    loaded = true;
    readSaved();
    // Another tab changed it.
    window.addEventListener("storage", (e) => {
      if (e.key === "fm_currency" || e.key === "fm_unit") { readSaved(); listeners.forEach((f) => f()); }
    });
  }
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

/** Change the currency or the unit everywhere, and remember it. */
export function setView(next: { code?: string; unit?: Unit }) {
  const cur = CURRENCIES[next.code ?? view.code] ?? CURRENCIES.INR!;
  view = { ...cur, unit: next.unit ?? view.unit };
  try {
    localStorage.setItem("fm_currency", view.code);
    localStorage.setItem("fm_unit", view.unit);
  } catch {}
  listeners.forEach((f) => f());
}

/** Hook: the chosen currency and unit. Re-renders when either changes. */
export function useCurrency(): View {
  return useSyncExternalStore(subscribe, () => view, () => START);
}

/** Hook: the chosen unit (Actual / Lakhs / Crores / Millions). */
export function useUnit(): Unit {
  return useCurrency().unit;
}

/** An amount in rupees, shown in the chosen currency and unit. `fine`: see FINE_DECIMALS. */
export function formatCurrencyLakhs(inrValue: number, currency: Currency = view, fine = false): string {
  if (inrValue == null || !Number.isFinite(inrValue)) return "—";
  const unit = currency.unit ?? view.unit;
  const n = compactLakhs(Math.abs(inrValue), currency, fine);
  // No minus sign on something that rounds to zero.
  const sign = inrValue < 0 && /[1-9]/.test(n) ? "-" : "";
  return `${sign}${currency.symbol}${n}${UNIT_SUFFIX[unit] ? " " + UNIT_SUFFIX[unit] : ""}`;
}

export function formatCurrency(inrValue: number, currency: Currency = CURRENCIES.INR!): string {
  if (inrValue == null || isNaN(inrValue)) return "—";
  const converted = inrValue * currency.rate;
  if (Math.abs(converted) >= 1e7) return `${currency.symbol}${(converted / 1e7).toFixed(2)} Cr`;
  if (Math.abs(converted) >= 1e5) return `${currency.symbol}${(converted / 1e5).toFixed(2)} L`;
  if (Math.abs(converted) >= 1e3) return `${currency.symbol}${(converted / 1e3).toFixed(1)} K`;
  return `${currency.symbol}${converted.toFixed(0)}`;
}

/** The unit of a table that shows numbers alone: "₹ Cr". */
export const unitOf = (c: Currency): string => `${c.symbol}${{ actual: "", lakhs: " Lakhs", crores: " Cr", millions: " M" }[c.unit ?? view.unit]}`;

/** How a sheet of expenses writes its amounts. `C`: the figures above it. `fine`: in a sentence. `num`: in a cell, without the unit. */
export const expenseAmounts = (c: Currency) => {
  const fine = (v: number) => formatCurrencyLakhs(v, c, true);
  return { fine, C: (v: number) => (v && Math.abs(v) < 1e6 ? fine(v) : formatCurrencyLakhs(v, c)), num: (v: number) => (v ? compactLakhs(v, c, true) : "0") };
};

/** What a field for an amount shows until something is typed in it: "12.50 L". Rupees in every currency, because rupees are typed. */
export function fieldAmount(inrValue: number, currency: Currency = view): string {
  const unit = currency.unit ?? view.unit, n = (inrValue / UNIT_DIVISOR[unit]).toLocaleString("en-IN", { minimumFractionDigits: unit === "actual" ? 0 : 2, maximumFractionDigits: FINE_DECIMALS[unit] });
  return `${currency.code === "INR" ? "" : "₹"}${n}${UNIT_SUFFIX[unit] && " "}${UNIT_SUFFIX[unit]}`;
}

/** Rupees in Lakhs whatever the header says: for presentations and files. */
export const LAKHS: Currency = { ...CURRENCIES.INR!, unit: "lakhs" };

/** The same number without symbol or suffix, for table cells. */
export function compactLakhs(inrValue: number, currency: Currency = view, fine = false): string {
  if (inrValue == null || !Number.isFinite(inrValue)) return "—";
  const unit = currency.unit ?? view.unit;
  const decimals = (fine ? FINE_DECIMALS : UNIT_DECIMALS)[unit];
  return ((inrValue * currency.rate) / UNIT_DIVISOR[unit]).toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
