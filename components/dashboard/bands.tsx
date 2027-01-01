"use client";

import { Arrow } from "@/components/dashboard/amount";
import { inside, MEASURE, percent, type Look } from "@/components/dashboard/measure";
import type { Totals } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

export type Running = { label: string; value: string; gap?: { /** Its size. */ text: string; /** What it is measured from, for those who do not see the colour. */ from: string; up: boolean; good: boolean } };

/** The figures of some months, each with its variance to the AOP. */
export function figures(name: string, t: Totals, money: (v: number) => string): Running[] {
  const of = (look: Look): Running => {
    const m = MEASURE[look], now = m.now(t), aop = m.plan(t), gap = now - aop, size = m.points ? `${Math.abs(gap).toFixed(1)} points` : aop ? `${Math.abs((gap / aop) * 100).toFixed(1)}%` : "";
    return { label: `${name} ${inside(m)}`, value: m.points ? percent(now) : money(now), ...(t.planRev > 0 && /[1-9]/.test(size) && { gap: { text: size, from: "AOP", up: gap > 0, good: m.lower ? gap < 0 : gap > 0 } }) };
  };
  return [of("rev"), ...(t.planRev > 0 ? [{ label: `${name} AOP revenue`, value: money(t.planRev) }] : []), of("exp"), of("ebitda"), of("margin")];
}

/** Figures that run through a band: the year to date in one, the latest month in the other. The name of the band
 *  stays in its place and sets the page to those months. The list is there twice, so that it has no end. */
export default function Band({ name, title, period, items, deep, on, choose }: { name: string; /** The name in full. */ title: string; period: string; items: Running[]; /** On the ground of the greeting. */ deep?: boolean; /** The page shows these months. */ on: boolean; choose: () => void }) {
  return (
    <section aria-label={`${title}, ${period}`} className={cn("fm-band", deep && "deep")}>
      <button type="button" onClick={choose} aria-pressed={on} title={`Show the page for ${period}`} className="fm-band-name"><i aria-hidden /><b>{name}</b><span className="max-sm:sr-only">{period}</span></button>
      <div className="fm-band-view">
        <div className="fm-band-run">
          {[false, true].map((again) => (
            <ul key={String(again)} aria-hidden={again || undefined}>
              {items.map((i) => (
                <li key={i.label}>
                  <span>{i.label}</span><b>{i.value}</b>
                  {i.gap && <em className={i.gap.good ? "good" : "bad"}><Arrow up={i.gap.up} />{i.gap.text}<span className="sr-only"> {i.gap.up ? "above" : "below"} {i.gap.from}</span></em>}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
