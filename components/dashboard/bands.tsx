"use client";

import { inside, LOOKS, MEASURE, percent } from "@/components/dashboard/measure";
import type { Totals } from "@/lib/dashboard-year";

export type Running = { label: string; value: string };

/** Revenue, cost, EBITDA and its margin over some months, as they are. */
export const figures = (name: string, t: Totals, money: (v: number) => string): Running[] =>
  LOOKS.filter((l) => l !== "year").map((l) => { const m = MEASURE[l]; return { label: `${name} ${inside(m)}`, value: m.points ? percent(m.now(t)) : money(m.now(t)) }; });

/** The frame of a band: its name stays in its place, and the list runs through beside it. The list is there twice, so that it
 *  has no end; only the first can be reached by the keyboard and is read out. */
export function Run({ name, tip, period, label, deep, on, choose, seconds, children }: {
  name: string; /** What the name does when it is chosen. */ tip: string; period: string; label: string; /** On the ground of the greeting. */ deep?: boolean; /** The page shows these months. */ on?: boolean; choose: () => void;
  /** How long it takes to run through once. */ seconds: number; /** The list; `again` for the copy. */ children: (again: boolean) => React.ReactNode;
}) {
  return (
    <section aria-label={label} className={deep ? "fm-band deep" : "fm-band"}>
      <button type="button" onClick={choose} aria-pressed={on} title={tip} className="fm-band-name"><i aria-hidden /><b>{name}</b><span className="max-sm:sr-only">{period}</span></button>
      <div className="fm-band-view"><div className="fm-band-run" style={{ "--run": `${Math.round(seconds)}s` } as React.CSSProperties}>{[false, true].map((again) => <ul key={String(again)} aria-hidden={again || undefined}>{children(again)}</ul>)}</div></div>
    </section>
  );
}

/** The actual figures of some months. Its name sets the page to them. */
export default function Band({ name, title, period, items, on, choose }: { name: string; /** The name in full. */ title: string; period: string; items: Running[]; on: boolean; choose: () => void }) {
  return <Run name={name} tip={`Show the page for ${period}`} period={period} label={`${title}, ${period}`} deep on={on} choose={choose} seconds={items.length * 8}>{() => items.map((i) => <li key={i.label}><span>{i.label}</span><b>{i.value}</b></li>)}</Run>;
}
