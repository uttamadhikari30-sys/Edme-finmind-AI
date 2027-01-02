"use client";

import { useSyncExternalStore } from "react";

import { amountIn, CURRENCIES, FINE_DECIMALS, numberIn, UNIT_DIVISOR, UNIT_SUFFIX, unitName, type Currency, type Unit } from "@/lib/amounts";

export { CURRENCIES, type Currency, type Unit } from "@/lib/amounts";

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
export const formatCurrencyLakhs = (inrValue: number, currency: Currency = view, fine = false): string => amountIn(inrValue, currency, currency.unit ?? view.unit, fine);

export function formatCurrency(inrValue: number, currency: Currency = CURRENCIES.INR!): string {
  if (inrValue == null || isNaN(inrValue)) return "—";
  const converted = inrValue * currency.rate;
  if (Math.abs(converted) >= 1e7) return `${currency.symbol}${(converted / 1e7).toFixed(2)} Cr`;
  if (Math.abs(converted) >= 1e5) return `${currency.symbol}${(converted / 1e5).toFixed(2)} L`;
  if (Math.abs(converted) >= 1e3) return `${currency.symbol}${(converted / 1e3).toFixed(1)} K`;
  return `${currency.symbol}${converted.toFixed(0)}`;
}

/** The unit of a table that shows numbers alone: "₹ Cr". */
export const unitOf = (c: Currency): string => unitName(c, c.unit ?? view.unit);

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
export const compactLakhs = (inrValue: number, currency: Currency = view, fine = false): string => numberIn(inrValue, currency, currency.unit ?? view.unit, fine);
