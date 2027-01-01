"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { grouped, readAmount } from "@/lib/amount";

const BOX = "rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-right font-mono text-[12.5px] text-ink outline-none focus:border-navy disabled:opacity-60";

/** An amount in rupees. Shows 1,23,45,678 and takes it as typed: 12345678, 1.23 cr or 45 L. */
export function AmountInput({ label, value, onChange, disabled, className, max = 1e12 }: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean; className?: string; max?: number }) {
  const [text, setText] = useState<string | null>(null), typed = text === null ? 0 : readAmount(text), bad = typed === null || typed < 0 || typed > max;
  return (
    <input inputMode="decimal" autoComplete="off" aria-label={label} aria-invalid={bad || undefined} title="In rupees. You can also type 45 L or 2.5 cr" placeholder="0" disabled={disabled}
      value={text ?? (value ? grouped(value) : "")}
      onFocus={(e) => { const box = e.currentTarget, whole = value ? String(value) : ""; setText(whole); requestAnimationFrame(() => box.value === whole && box.select()); /* never over what was typed meanwhile */ }}
      onChange={(e) => { setText(e.target.value); const v = readAmount(e.target.value); if (v !== null && v >= 0 && v <= max) onChange(v); }}
      onBlur={() => setText(null)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={cn(BOX, "w-[116px]", bad && "border-edred", className)} />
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
