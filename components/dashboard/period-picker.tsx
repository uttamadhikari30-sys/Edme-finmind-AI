"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { spanLabel, type Span, type YearMonth } from "@/lib/dashboard-year";
import { picker, useDrop } from "@/lib/ui/drop";
import { cn } from "@/lib/utils";

/** Year to date, a half, a quarter, one month, or any run of months. Each row of months
 *  is a quarter. A second month turns the first choice into a period. */
export default function PeriodPicker({ fy, months, span, onChange }: { fy: string; months: YearMonth[]; span: Span | null; onChange: (s: Span | null) => void }) {
  const { open, setOpen, box } = useDrop(), [start, setStart] = useState<number | null>(null);
  const done = months.filter((m) => m.state === "done").length, n = months.length;

  const is = (s: Span | null) => (s === null || span === null ? s === span : s[0] === span[0] && s[1] === span[1]);
  const set = (s: Span | null) => { onChange(s); setStart(null); setOpen(false); };
  const month = (i: number) => {
    if (start === null || start === i) { onChange([i, i]); setStart(i); return; }
    set([Math.min(start, i), Math.max(start, i)]);
  };
  const quick: { label: string; span: Span | null }[] = [
    ...(done ? [{ label: "Year to date", span: null }, { label: "Latest month", span: [done - 1, done - 1] as Span }] : []),
    ...(n === 12 ? [{ label: "First half", span: [0, 5] as Span }, { label: "Second half", span: [6, 11] as Span }] : []),
  ];
  const pill = (on: boolean) => cn("rounded-md border px-2.5 py-1.5 text-[12.5px] font-semibold", on ? "border-navy bg-navy text-white" : "border-[var(--border)] text-ink hover:border-navy hover:text-navy");
  const q = span && n === 12 && span[0] % 3 === 0 && span[1] === span[0] + 2 ? `Q${span[0] / 3 + 1}, ` : "";

  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} title={span === null ? "Year to date" : "Period"} onClick={() => { setOpen(!open); setStart(null); }} className={picker}>
        <span className="sr-only">Period: {span === null && "year to date, "}</span>{span === null ? spanLabel(months, [0, Math.max(0, done - 1)]) : q + spanLabel(months, span)}
        <ChevronDown className="h-4 w-4 text-ink-subtle" aria-hidden />
      </button>
      {open && (
        <div role="dialog" aria-label="Select a period" className="absolute left-0 top-full z-50 mt-1.5 w-[336px] max-w-[calc(100vw-32px)] rounded-[10px] border border-[var(--border)] bg-card p-3.5 shadow-deep">
          <div className="grid grid-cols-2 gap-1.5">
            {quick.map((k) => <button key={k.label} type="button" aria-pressed={is(k.span)} onClick={() => set(k.span)} className={pill(is(k.span))}>{k.label}</button>)}
          </div>
          <p className="mb-2 mt-3.5 text-[12.5px] text-ink-muted" aria-live="polite">{start === null ? `${fy}. Select a month or a quarter.` : `${months[start].label} selected. Select another month to define a period.`}</p>
          <div className="space-y-1.5">
            {Array.from({ length: Math.ceil(n / 3) }, (_, r) => {
              const s: Span = [r * 3, Math.min(n - 1, r * 3 + 2)];
              return (
                <div key={r} className="grid grid-cols-[44px_1fr_1fr_1fr] gap-1.5">
                  <button type="button" aria-label={`Quarter ${r + 1}, ${spanLabel(months, s)}`} aria-pressed={is(s)} onClick={() => set(s)} className={pill(is(s))}>Q{r + 1}</button>
                  {months.slice(s[0], s[1] + 1).map((m, k) => {
                    const i = s[0] + k, on = !!span && i >= span[0] && i <= span[1];
                    return (
                      <button key={m.label} type="button" aria-pressed={on} onClick={() => month(i)}
                        aria-label={`${m.label}${m.state === "ahead" ? ", AOP only" : m.state === "running" ? ", still running" : m.state === "due" ? ", not posted yet" : ""}`}
                        className={cn("rounded-md border px-1 py-1.5 text-center text-[12.5px] font-semibold leading-tight", on ? "border-navy bg-navy/[0.12] text-navy" : "border-transparent bg-bg-alt text-ink hover:border-navy", m.state === "ahead" && !on && "text-ink-subtle")}>
                        {m.label.split(" ")[0]}
                        {m.state !== "done" && <span className="block text-[12px] font-medium text-ink-subtle">{m.state === "ahead" ? "AOP only" : m.state === "due" ? "Not posted" : "In progress"}</span>}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
