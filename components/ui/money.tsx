"use client";

import { compactLakhs, formatCurrencyLakhs, useCurrency } from "@/lib/currency";

/** An amount in rupees, shown in the currency and unit chosen in the header.
 *  Works on server pages too. The exact rupees travel along for the exports. */
export default function Money({ v, plus, bare }: { v: number | string | null | undefined; plus?: boolean; /** The number alone: the heading names the unit (unitOf). */ bare?: boolean }) {
  const currency = useCurrency(), n = Number(v ?? 0), digits = compactLakhs(Math.abs(n), currency);
  const text = bare ? `${n < 0 && /[1-9]/.test(digits) ? "−" : ""}${digits}` : formatCurrencyLakhs(n, currency);
  return (
    <span data-inr={Number.isFinite(n) ? n : undefined} className="whitespace-nowrap">
      {plus && n > 0 && /[1-9]/.test(text) ? "+" : ""}
      {text}
    </span>
  );
}
