"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { sameWay, withChoice, withDriver, withoutDriver, withPct, type Figures } from "@/lib/allocation/effect";
import { BOOKED, CLAIM_BANDS, DEFAULT_BAND_WEIGHTS, DRIVERS, driverLabel, hasRule, RECOMMENDED, wayName, type Category, type Driver, type Way } from "@/lib/allocation/model";
import { cn } from "@/lib/utils";

const GROUPS: Driver["group"][] = ["Value", "People", "Volume", "Workplace", "Neutral"];
export const ORDERED = GROUPS.flatMap((g) => DRIVERS.filter((d) => d.group === g));
const MIX = "recommended";
const box = "rounded-md border border-[var(--border)] bg-card py-2 text-[13px] font-semibold text-ink outline-none focus:border-navy disabled:opacity-70", link = "text-[12.5px] font-semibold text-navy hover:underline";

/** What a cost is shared by: one driver or several, each with its part of the cost. The parts always make 100%: what one gives
 *  up, the last one takes. */
export default function DriverList({ label, category, way, figures, disabled, onChange, children }: {
  /** The cost, for a screen reader. */ label: string; category: Category; way: Way; figures: Figures; disabled?: boolean; onChange: (w: Way) => void; /** Beside "Add driver". */ children?: React.ReactNode;
}) {
  const from = useRef(way), [weigh, setWeigh] = useState(false), rule = hasRule(way), many = way.length > 1, claims = way.findIndex((s) => s.driver === "claims_count");
  const names = (l: string[]) => l.map(driverLabel).join(", ").replace(/, ([^,]*)$/, " and $1"), used = way.filter((s) => s.pct > 0 && s.driver !== BOOKED).map((s) => s.driver);
  const missing = used.filter((d) => !figures[d]), earlier = used.filter((d) => figures[d]?.earlier);
  return (
    <div className="space-y-2">
      {way.map((s, i) => (
        <div key={i} className="flex items-center gap-2">
          <select aria-label={`${label}: ${many ? `driver ${i + 1}` : "shared by"}`} title={DRIVERS.find((d) => d.id === s.driver)?.hint} disabled={disabled} value={s.driver} onChange={(e) => onChange(e.target.value === MIX ? RECOMMENDED[category] : withChoice(way, i, e.target.value))} className={cn(box, "min-w-0 flex-1 truncate px-2.5")}>
            {i === 0 && <optgroup label="The whole cost"><option value={MIX} disabled={sameWay(way, RECOMMENDED[category])}>Recommended mix: {wayName(RECOMMENDED[category])}</option><option value={BOOKED}>No rule</option></optgroup>}
            {GROUPS.map((g) => <optgroup key={g} label={g}>{DRIVERS.filter((d) => d.group === g && !way.some((x, n) => n !== i && x.driver === d.id)).map((d) => <option key={d.id} value={d.id} title={d.hint}>{d.label}{figures[d.id] ? "" : " (no volumes yet)"}</option>)}</optgroup>)}
          </select>
          {many && <Percent label={`${label}: % by ${driverLabel(s.driver)}`} value={+s.pct.toFixed(2)} disabled={disabled} onStart={() => { from.current = way; }} onChange={(v) => onChange(withPct(from.current, i, v))} />}
          {many && !disabled && <button type="button" aria-label={`${label}: remove ${driverLabel(s.driver)}`} title="Remove" onClick={() => onChange(withoutDriver(way, i))} className="-mx-1 rounded p-1 text-ink-subtle hover:text-edred"><X size={15} aria-hidden /></button>}
        </div>
      ))}
      {!rule && <p className="text-[12.5px] leading-snug text-ink-subtle">As booked to each vertical, and by revenue where it is booked to none.</p>}
      {missing.length > 0 && <p className="text-[12.5px] font-medium leading-snug text-gold">{names(missing)} {missing.length > 1 ? "have" : "has"} no volumes yet, so {missing.length > 1 ? "their parts go" : many ? "its part goes" : "the cost goes"} by Actual Revenue.</p>}
      {earlier.length > 0 && <p className="text-[12.5px] leading-snug text-ink-subtle">{names(earlier)}: the volumes of the year before.</p>}
      {!disabled && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {rule && way.length < DRIVERS.length && <button type="button" onClick={() => onChange(withDriver(way, figures))} className={link}>Add driver</button>}
          {claims >= 0 && <button type="button" aria-expanded={weigh} onClick={() => setWeigh(!weigh)} className={link}>Weight by claim size</button>}
          {children}
        </div>
      )}
      {claims >= 0 && weigh && !disabled && (
        <div className="grid grid-cols-5 gap-1.5">
          {CLAIM_BANDS.map((band, n) => (
            <label key={band} className="flex flex-col justify-between gap-1 text-[12px] leading-tight text-ink-subtle">{band}
              <input inputMode="decimal" autoComplete="off" aria-label={`${label}: weight of one claim ${band}`} value={way[claims].band_weights[n]} onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => { const v = Math.min(1000, Number(e.target.value.replace(/[^0-9.]/g, "")) || 0); onChange(way.map((s, i) => (i === claims ? { ...s, band_weights: s.band_weights.map((w, k) => (k === n ? v : w)) } : s))); }} className={cn(box, "w-full min-w-0 px-1.5 py-1.5 text-right font-mono")} />
            </label>
          ))}
          {way[claims].band_weights.join() !== DEFAULT_BAND_WEIGHTS.join() && <button type="button" className={cn(link, "col-span-5 justify-self-start")} onClick={() => onChange(way.map((s, i) => (i === claims ? { ...s, band_weights: DEFAULT_BAND_WEIGHTS } : s)))}>Standard weights</button>}
        </div>
      )}
    </div>
  );
}

/** A driver's part of the cost. It counts while it is typed, and the arrow keys move it by 5. */
function Percent({ label, value, disabled, onStart, onChange }: { label: string; value: number; disabled?: boolean; onStart: () => void; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null), read = (t: string) => (t.trim() ? Number(t.replace(",", ".").replace("%", "")) : NaN), v = text === null ? value : read(text), bad = !(v >= 0 && v <= 100) && !!text?.trim();
  const put = (t: string) => { setText(t); const n = read(t); if (n >= 0 && n <= 100) onChange(n); };
  return (
    <span className="relative inline-flex w-[76px] shrink-0 items-center">
      <input inputMode="decimal" autoComplete="off" aria-label={label} aria-invalid={bad || undefined} disabled={disabled} value={text ?? String(value)}
        onFocus={(e) => { const at = e.currentTarget; onStart(); setText(String(value)); requestAnimationFrame(() => at.select()); }} onBlur={() => setText(null)} onChange={(e) => put(e.target.value)}
        onKeyDown={(e) => { const by = ({ ArrowUp: 5, ArrowDown: -5 } as Record<string, number>)[e.key]; if (by) { e.preventDefault(); put(String(Math.min(100, Math.max(0, value + by)))); } else if (e.key === "Enter") e.currentTarget.blur(); }}
        className={cn(box, "w-full pl-1.5 pr-6 text-right font-mono", bad && "border-edred")} />
      <span aria-hidden className="pointer-events-none absolute right-2 text-[12.5px] text-ink-subtle">%</span>
    </span>
  );
}
