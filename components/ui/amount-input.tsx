"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { readAmount } from "@/lib/amount";
import { fieldAmount, useCurrency, type Unit } from "@/lib/currency";

const BOX = "rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-right font-mono text-[12.5px] text-ink outline-none focus:border-navy disabled:opacity-60";

export const IN_RUPEES = "In rupees. You can also type 45 L or 2.5 cr";
const SHORT: Record<Unit, string> = { actual: "", lakhs: "L", crores: "Cr", millions: "M" };
/** Under a field while an amount is typed: the same amount in the unit of the header. Someone who types 14 for 14 lakh sees it here. */
export function TypedAs({ value }: { /** In rupees. null: not an amount yet. */ value: number | null }) {
  const cur = useCurrency();
  if (cur.unit === "actual") return null;
  return (
    <span aria-hidden className="pointer-events-none absolute right-0 top-full z-20 mt-0.5 whitespace-nowrap rounded-md border border-[var(--border)] bg-card px-2 py-1 font-sans text-[12px] font-medium text-ink-muted">
      {!value ? "In rupees, or as 14 L or 2.5 Cr" : Math.abs(value) < 1000 ? `₹${value}. For ${cur.unit}, type ${value} ${SHORT[cur.unit]}` : `= ${fieldAmount(value, cur)}`}
    </span>
  );
}

/** An amount in rupees. It reads in the unit of the header, 1.23 Cr, and in full while it is edited: 1,23,45,678. Takes
 *  12345678, 1.23 cr and 45 L. */
export function AmountInput({ label, value, onChange, disabled, className, min = 0, max = 1e12 }: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean; className?: string; min?: number; max?: number }) {
  const cur = useCurrency(), [text, setText] = useState<string | null>(null), typed = text === null ? 0 : readAmount(text), bad = typed === null || typed < min || typed > max;
  return (
    <span className="relative inline-block">
      <input inputMode="decimal" autoComplete="off" aria-label={label} aria-invalid={bad || undefined} title={IN_RUPEES} placeholder="0" disabled={disabled}
        value={text ?? (value ? fieldAmount(value, cur) : "")}
        onFocus={(e) => { const box = e.currentTarget, whole = value ? value.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : ""; setText(whole); requestAnimationFrame(() => box.value === whole && box.select()); /* never over what was typed meanwhile */ }}
        onChange={(e) => { setText(e.target.value); const v = readAmount(e.target.value); if (v !== null && v >= min && v <= max) onChange(v); }}
        onBlur={() => setText(null)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className={cn(BOX, "w-[116px]", bad && "border-edred", className)} />
      {text !== null && <TypedAs value={typed} />}
    </span>
  );
}

/** A percentage, applied once it is complete. null shows "Varies". `blank` is what an emptied box means; left out, it keeps its value. */
export function PercentInput({ label, value, onChange, disabled, className, min = 0, max = 100, blank }: { label: string; value: number | null; onChange: (v: number) => void; disabled?: boolean; className?: string; min?: number; max?: number; blank?: number }) {
  const [text, setText] = useState<string | null>(null), typed = text === null || !text.trim() ? null : Number(text.replace("−", "-").replace("%", "")), bad = typed !== null && !(typed >= min && typed <= max) && !/^[-−]$/.test(text!.trim());
  const commit = () => { const v = text === "" ? blank ?? null : typed; if (v !== null && !bad && Number.isFinite(v) && v !== value) onChange(v); setText(null); };
  return (
    <input inputMode="decimal" autoComplete="off" aria-label={label} aria-invalid={bad || undefined} placeholder={value === null ? "Varies" : "0"} disabled={disabled}
      value={text ?? (value === null ? "" : String(value))} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={cn(BOX, "w-[62px]", bad && "border-edred", className)} />
  );
}
