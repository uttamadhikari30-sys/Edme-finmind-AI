"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, SlidersHorizontal, Sun } from "lucide-react";
import { CURRENCIES, setView, useCurrency, type Unit } from "@/lib/currency";
import { isDark, setAppearance, THEMES, useAppearance, type Mode } from "@/lib/ui/appearance";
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
const Title = ({ children }: { children: React.ReactNode }) => <div className="px-0.5 pb-1.5 pt-3.5 text-[12px] font-bold text-ink-subtle first:pt-0">{children}</div>;

/** A small picture of a theme, drawn in that theme's own colours: menu, heading band and bars. */
function Preview({ id, dark }: { id: string; dark: boolean }) {
  return (
    <span data-theme={id} data-mode={dark ? "dark" : undefined} aria-hidden className="flex h-[62px] w-full overflow-hidden rounded-lg border border-[var(--border)]" style={{ background: "var(--bg)" }}>
      <span className="w-[22%]" style={{ background: "linear-gradient(180deg,var(--deep-1),var(--deep-2))" }} />
      <span className="flex flex-1 flex-col gap-1 p-1.5">
        <span className="fm-engraved h-[22px] overflow-hidden rounded-[3px]" style={{ background: "linear-gradient(115deg,var(--deep-1),var(--deep-2) 55%,var(--deep-3))", "--engrave": "rgb(255 255 255 / .3)" } as React.CSSProperties} />
        <span className="flex flex-1 items-end gap-[3px] rounded-[3px] px-1 pb-[3px]" style={{ background: "rgb(var(--surface-rgb))" }}>
          {[45, 70, 55, 90].map((h, i) => <i key={i} className="flex-1 rounded-t-[1px]" style={{ height: `${h}%`, background: i === 3 ? "var(--target)" : i % 2 ? "var(--cost-a)" : "var(--cost-b)" }} />)}
        </span>
      </span>
    </span>
  );
}

/** How the app looks. With `money`, a second tab sets the unit and currency of every amount. */
export default function ThemeSwitcher({ money }: { money?: boolean }) {
  const look = useAppearance();
  const { mode, theme } = look;
  const cur = useCurrency();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"amounts" | "theme">(money ? "amounts" : "theme");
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
        aria-label={money ? `Display settings. Amounts in ${cur.code}, ${UNITS.find((u) => u.id === cur.unit)?.label}` : "Display settings"}
        className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-bg-alt px-2.5 text-[12.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy"
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden />
        {money ? <span className="whitespace-nowrap">{cur.symbol} {UNITS.find((u) => u.id === cur.unit)?.label}</span> : <span className="hidden md:inline">Theme</span>}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-[96] mt-2 max-h-[calc(100vh-80px)] w-[340px] overflow-y-auto rounded-xl border border-[var(--border)] bg-card p-3.5 shadow-card max-sm:fixed max-sm:left-3 max-sm:right-3 max-sm:top-[62px] max-sm:w-auto">
          {money && (
            <div role="tablist" aria-label="Display settings" className="-mx-3.5 -mt-1 mb-3.5 flex border-b border-[var(--border)] px-3.5">
              {([["amounts", "Amounts"], ["theme", "Theme"]] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("-mb-px flex-1 border-b-2 pb-2.5 pt-1 text-[13px] font-bold", tab === id ? "border-navy text-navy" : "border-transparent text-ink-subtle hover:text-navy")}>{label}</button>
              ))}
            </div>
          )}
          {tab === "amounts" ? (
            <>
              <Title>Show amounts in</Title>
              <div className="flex rounded-lg bg-bg-alt p-0.5">{UNITS.map((u) => <Choice key={u.id} on={cur.unit === u.id} onClick={() => setView({ unit: u.id })}>{u.label}</Choice>)}</div>
              <Title>Currency</Title>
              <div className="flex rounded-lg bg-bg-alt p-0.5">{Object.values(CURRENCIES).map((c) => <Choice key={c.code} on={cur.code === c.code} onClick={() => setView({ code: c.code })}>{c.code}</Choice>)}</div>
              {cur.code !== "INR" && <p className="px-0.5 pt-1.5 text-[12px] text-ink-subtle">Indicative, at a fixed rate of 1 {cur.code} = ₹{(1 / cur.rate).toFixed(1)}. The books are maintained in INR.</p>}
            </>
          ) : (
            <>
              <Title>Theme</Title>
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
                {THEMES.map((t) => (
                  <button key={t.id} type="button" aria-pressed={theme === t.id} onClick={() => setAppearance({ theme: t.id })} className="group text-left">
                    <span className={cn("block rounded-[10px] p-[3px]", theme === t.id ? "bg-navy" : "group-hover:bg-bg-alt")}><Preview id={t.id} dark={isDark(look)} /></span>
                    <span className={cn("mt-1 flex items-center gap-1 px-1 text-[12.5px] font-semibold", theme === t.id ? "text-navy" : "text-ink-muted")}>{t.label}{theme === t.id && <Check className="h-3.5 w-3.5" aria-hidden />}</span>
                  </button>
                ))}
              </div>
              <Title>Mode</Title>
              <div className="flex rounded-lg bg-bg-alt p-0.5">
                {MODES.map(({ id, label, Icon }) => (
                  <Choice key={id} on={mode === id} onClick={() => setAppearance({ mode: id })}>
                    <span className="flex items-center justify-center gap-1.5"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</span>
                  </Choice>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
