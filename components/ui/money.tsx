"use client";

import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";

/** An amount in rupees, shown in the currency and unit chosen in the header.
 *  Works on server pages too. The exact rupees travel along for the exports. */
export default function Money({ v, plus }: { v: number | string | null | undefined; plus?: boolean }) {
  const currency = useCurrency();
  const n = Number(v ?? 0), text = formatCurrencyLakhs(n, currency);
  return (
    <span data-inr={Number.isFinite(n) ? n : undefined} className="whitespace-nowrap">
      {plus && n > 0 && /[1-9]/.test(text) ? "+" : ""}
      {text}
    </span>
  );
}
