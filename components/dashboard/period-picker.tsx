"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { spanLabel, type Span, type YearMonth } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

/** Year to date, a half, a quarter, one month, or any run of months. Each row of months
 *  is a quarter. A second month turns the first choice into a period. */
export default function PeriodPicker({ fy, months, span, onChange }: { fy: string; months: YearMonth[]; span: Span | null; onChange: (s: Span | null) => void }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const done = months.filter((m) => m.state === "done").length, n = months.length;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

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
      <button ref={button} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setOpen(!open); setStart(null); }} className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-card px-3 py-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">Period</span>
        <span className="whitespace-nowrap text-[12px] font-semibold text-navy">{span === null ? "Year to date" : q + spanLabel(months, span)}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 text-navy transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div role="dialog" aria-label="Select a period" className="absolute left-0 top-full z-50 mt-1.5 w-[336px] max-w-[calc(100vw-32px)] rounded-xl border border-[var(--border)] bg-card p-3.5 shadow-deep">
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
                        {m.state !== "done" && <span className="block text-[11px] font-medium text-ink-subtle">{m.state === "ahead" ? "AOP only" : m.state === "due" ? "Not posted" : "In progress"}</span>}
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
