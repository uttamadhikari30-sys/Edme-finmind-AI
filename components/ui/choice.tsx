"use client";

import { cn } from "@/lib/utils";

/** The look of a card that can be chosen out of a few. */
export const pickCard = (on: boolean) => cn("flex flex-col rounded-[10px] border p-4 text-left transition", on ? "border-navy bg-navy-50/50" : "border-[var(--border)] hover:border-navy");

/** One choice out of a few. */
export default function Choice<T extends string>({ label, value, options, onChange, big }: { label: string; value: T; options: { id: T; label: string; title?: string }[]; onChange: (v: T) => void; big?: boolean }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-lg border border-[var(--border)] bg-card p-0.5">
      {options.map((o) => (
        <button key={o.id} type="button" title={o.title} aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={cn("rounded-md font-semibold transition", big ? "px-5 py-2 text-[13.5px]" : "px-3 py-1.5 text-[12.5px]", value === o.id ? "bg-navy text-white" : "text-ink-subtle hover:text-navy")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
