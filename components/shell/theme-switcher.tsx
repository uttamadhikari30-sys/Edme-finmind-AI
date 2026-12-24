"use client";

import { useEffect, useRef, useState } from "react";
import { Monitor, Moon, SlidersHorizontal, Sun } from "lucide-react";
import { CURRENCIES, setView, useCurrency, type Unit } from "@/lib/currency";
import { setAppearance, THEMES, useAppearance, type Mode } from "@/lib/ui/appearance";
import { cn } from "@/lib/utils";

const MODES: { id: Mode; label: string; Icon: typeof Sun }[] = [
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
  { id: "system", label: "System", Icon: Monitor },
];
const UNITS: { id: Unit; label: string }[] = [
  { id: "actual", label: "Full" },
  { id: "lakhs", label: "Lakhs" },
  { id: "crores", label: "Crores" },
  { id: "millions", label: "Millions" },
];

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("flex-1 rounded-md px-1.5 py-1.5 text-[12px] font-semibold", on ? "bg-navy text-white" : "text-ink-muted hover:text-navy")}>
      {children}
    </button>
  );
}
const Title = ({ children }: { children: React.ReactNode }) => <div className="px-0.5 pb-1.5 pt-3 text-[12px] font-bold text-ink-subtle first:pt-0">{children}</div>;

/** How the app looks. With `money`, also the unit and currency of every amount. */
export default function ThemeSwitcher({ money }: { money?: boolean }) {
  const { theme, mode } = useAppearance();
  const cur = useCurrency();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={money ? `Display. Amounts in ${cur.code}, ${UNITS.find((u) => u.id === cur.unit)?.label}` : "Appearance"}
        className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-bg-alt px-2.5 text-[12.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy"
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden />
        {money ? <span className="whitespace-nowrap">{cur.symbol} {UNITS.find((u) => u.id === cur.unit)?.label}</span> : <span className="hidden md:inline">Appearance</span>}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-[96] mt-2 w-[284px] rounded-xl border border-[var(--border)] bg-card p-3.5 shadow-card max-sm:fixed max-sm:left-3 max-sm:right-3 max-sm:top-[62px] max-sm:w-auto">
          {money && (
            <>
              <Title>Show amounts in</Title>
              <div className="flex rounded-lg bg-bg-alt p-0.5">{UNITS.map((u) => <Choice key={u.id} on={cur.unit === u.id} onClick={() => setView({ unit: u.id })}>{u.label}</Choice>)}</div>
              <Title>Currency</Title>
              <div className="flex rounded-lg bg-bg-alt p-0.5">{Object.values(CURRENCIES).map((c) => <Choice key={c.code} on={cur.code === c.code} onClick={() => setView({ code: c.code })}>{c.code}</Choice>)}</div>
              {cur.code !== "INR" && <p className="px-0.5 pt-1.5 text-[12px] text-ink-subtle">Approximate, at a fixed rate of 1 {cur.code} = ₹{(1 / cur.rate).toFixed(1)}. Books are in INR.</p>}
            </>
          )}
          <Title>Mode</Title>
          <div className="flex rounded-lg bg-bg-alt p-0.5">
            {MODES.map(({ id, label, Icon }) => (
              <Choice key={id} on={mode === id} onClick={() => setAppearance({ mode: id })}>
                <span className="flex items-center justify-center gap-1.5"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</span>
              </Choice>
            ))}
          </div>
          <Title>Accent</Title>
          <div className="flex gap-2 px-0.5 pb-0.5">
            {THEMES.map((t) => (
              <button key={t.id} type="button" title={t.label} aria-label={t.label} aria-pressed={theme === t.id} onClick={() => setAppearance({ theme: t.id })}
                className={cn("h-8 flex-1 rounded-lg border-2", theme === t.id ? "border-ink" : "border-transparent")} style={{ background: t.swatch }} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
