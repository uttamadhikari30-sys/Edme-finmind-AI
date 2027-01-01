"use client";

import { useEffect, useRef, useState } from "react";
import { Banknote, Check, Monitor, Moon, Palette, Sun } from "lucide-react";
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

/** A small picture of a theme, drawn in that theme's own colours: the menu, and monthly bars with the line of the AOP. */
function Preview({ id, dark }: { id: string; dark: boolean }) {
  return (
    <span data-theme={id} data-mode={dark ? "dark" : undefined} aria-hidden className="flex h-[62px] w-full overflow-hidden rounded-lg border border-[var(--border)]" style={{ background: "var(--bg)" }}>
      <span className="w-[20%]" style={{ background: "color-mix(in oklab, var(--deep-1) 60%, var(--deep-2))" }} />
      <span className="m-1.5 flex flex-1 flex-col overflow-hidden rounded-[3px] border border-[var(--border)]" style={{ background: "rgb(var(--surface-rgb))" }}>
        <span className="flex gap-2 border-b border-[var(--border)] px-1.5 py-[5px]">{[0, 1, 2].map((i) => <i key={i} className="h-[3px] flex-1 rounded-full" style={{ background: i ? "rgb(var(--text-3-rgb) / 0.35)" : "var(--actual)" }} />)}</span>
        <span className="flex flex-1 items-end gap-1 px-1.5">
          {[50, 62, 56, 72, 66, 82].map((h, i) => <span key={i} className="relative flex-1 rounded-t-[1px]" style={{ height: `${h}%`, background: "var(--actual)" }}><i className="absolute -inset-x-px -top-[3px] h-[1.5px]" style={{ background: "var(--aop)" }} /></span>)}
        </span>
      </span>
    </span>
  );
}

/** A button in the top bar with a panel under it. */
function Panel({ name, label, icon, children }: { /** Read out in place of the label. */ name: string; label: React.ReactNode; icon: React.ReactNode; children: React.ReactNode }) {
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
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={name} className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-bg-alt px-2.5 text-[12.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy">
        {icon}{label}
      </button>
      {open && <div className="absolute right-0 top-full z-[96] mt-2 max-h-[calc(100vh-80px)] w-[340px] overflow-y-auto rounded-xl border border-[var(--border)] bg-card p-3.5 shadow-card max-sm:fixed max-sm:left-3 max-sm:right-3 max-sm:top-[62px] max-sm:w-auto">{children}</div>}
    </div>
  );
}

/** How the app looks: one of the themes, light or dark. */
export default function ThemeSwitcher() {
  const look = useAppearance();
  const { mode, theme } = look;
  return (
    <Panel name="Theme" icon={<Palette className="h-4 w-4" aria-hidden />} label={<span className="hidden md:inline">Theme</span>}>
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
    </Panel>
  );
}

/** The unit and currency of every amount. */
export function AmountsSwitcher() {
  const cur = useCurrency(), unit = UNITS.find((u) => u.id === cur.unit)?.label;
  return (
    <Panel name={`Amounts in ${cur.code}, ${unit}`} icon={<Banknote className="h-4 w-4 max-sm:hidden" aria-hidden />} label={<span className="whitespace-nowrap">{cur.symbol}<span className="max-sm:hidden"> {unit}</span></span>}>
      <Title>Show amounts in</Title>
      <div className="flex rounded-lg bg-bg-alt p-0.5">{UNITS.map((u) => <Choice key={u.id} on={cur.unit === u.id} onClick={() => setView({ unit: u.id })}>{u.label}</Choice>)}</div>
      <Title>Currency</Title>
      <div className="flex rounded-lg bg-bg-alt p-0.5">{Object.values(CURRENCIES).map((c) => <Choice key={c.code} on={cur.code === c.code} onClick={() => setView({ code: c.code })}>{c.code}</Choice>)}</div>
      {cur.code !== "INR" && <p className="px-0.5 pt-1.5 text-[12px] text-ink-subtle">Indicative, at a fixed rate of 1 {cur.code} = ₹{(1 / cur.rate).toFixed(1)}. The books are maintained in INR.</p>}
    </Panel>
  );
}
