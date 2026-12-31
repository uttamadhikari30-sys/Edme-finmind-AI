"use client";

import { cn } from "@/lib/utils";

/** One choice out of a few. */
export default function Choice<T extends string>({ label, value, options, onChange, big }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; big?: boolean }) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex flex-wrap bg-card", big ? "rounded-xl border-2 border-[var(--border)] p-1" : "rounded-lg border border-[var(--border)] p-0.5")}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={cn("transition", big ? "px-5 py-2 rounded-lg text-[14px] font-bold" : "px-3 py-1.5 rounded-md text-[12px] font-semibold", value === o.id ? "bg-navy text-white" : "text-ink-subtle hover:text-navy")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
