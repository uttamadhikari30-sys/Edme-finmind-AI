"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { inside, LOOKS, MEASURE, percent } from "@/components/dashboard/measure";
import type { Totals } from "@/lib/dashboard-year";

export type Running = { label: string; value: string; /** Figures that belong to it. */ more?: [string, string][] };
/** How long the list waits for a mouse that has come to rest on it. */
const REST = 6000;

/** Revenue, cost, EBITDA and its margin over some months, as they are. */
export const figures = (name: string, t: Totals, money: (v: number) => string): Running[] =>
  LOOKS.filter((l) => l !== "year").map((l) => { const m = MEASURE[l]; return { label: `${name} ${inside(m)}`, value: m.points ? percent(m.now(t)) : money(m.now(t)) }; });

/** The frame of a band: its name stays in its place, and the list runs through beside it. The list is there twice, so that it
 *  has no end; only the first can be reached by the keyboard and is read out. It waits while the mouse moves over it or the
 *  keyboard is on a line, and always goes on after a click: what was chosen opens elsewhere, and the list is still running
 *  when the reader comes back. */
export function Run({ name, tip, period, parts, label, deep, on, choose, seconds, children }: {
  name: string; /** What the name does when it is chosen. */ tip: string; period: string; /** The parts of the list. One is chosen by its name, and the list runs on from its first line, which has it as `data-part`. */ parts?: string[]; label: string; /** On the ground of the greeting. */ deep?: boolean; /** The page shows these months. */ on?: boolean; choose: () => void;
  /** How long it takes to run through once. */ seconds: number; /** The list; `again` for the copy. */ children: (again: boolean) => React.ReactNode;
}) {
  const [held, setHeld] = useState(false), rest = useRef<ReturnType<typeof setTimeout>>(), list = useRef<HTMLDivElement>(null);
  const run = useCallback(() => { clearTimeout(rest.current); setHeld(false); }, []);
  const hold = () => { clearTimeout(rest.current); rest.current = setTimeout(run, REST); setHeld(true); };
  const jump = (part: string) => {
    const all = list.current, line = all?.querySelector(`[data-part="${part}"]`);
    if (!all || !line) return;
    const left = line.getBoundingClientRect().left - all.getBoundingClientRect().left - 34, motion = all.getAnimations()[0], whole = motion?.effect?.getComputedTiming().duration;
    if (typeof whole === "number") motion.currentTime = ((left / (all.offsetWidth / 2) + 1) % 1) * whole;
    else all.parentElement!.scrollTo({ left }); // without motion the list is moved by hand
  };
  useEffect(() => {
    document.addEventListener("visibilitychange", run);
    return () => { document.removeEventListener("visibilitychange", run); clearTimeout(rest.current); };
  }, [run]);
  return (
    <section aria-label={label} className={deep ? "fm-band deep" : "fm-band"} data-held={held || undefined} onPointerMove={(e) => { if (e.pointerType === "mouse") hold(); }} onPointerLeave={run}
      onClick={(e) => { if (e.detail) { (document.activeElement as HTMLElement | null)?.blur(); run(); } }}>
      <button type="button" onClick={choose} aria-pressed={on} title={tip} className="fm-band-name"><i aria-hidden /><b>{name}</b><span className="max-sm:sr-only">{period}</span></button>
      {!!parts?.length && <div className="fm-band-parts">{parts.map((p) => <button key={p} type="button" onClick={() => jump(p)} title={`Go to ${p}`}>{p}</button>)}</div>}
      <div className="fm-band-view"><div ref={list} className="fm-band-run" style={{ "--run": `${Math.round(seconds)}s` } as React.CSSProperties}>{[false, true].map((again) => <ul key={String(again)} aria-hidden={again || undefined}>{children(again)}</ul>)}</div></div>
    </section>
  );
}

/** The actual figures of some months. Its name sets the page to them. */
export default function Band({ name, title, period, items, on, choose }: { name: string; /** The name in full. */ title: string; period: string; items: Running[]; on: boolean; choose: () => void }) {
  return <Run name={name} tip={`Show the page for ${period}`} period={period} label={`${title}, ${period}`} deep on={on} choose={choose} seconds={items.reduce((t, i) => t + 8 + (i.more?.length ?? 0) * 4, 0)}>{() => items.map((i) => <li key={i.label}><span>{i.label}</span><b>{i.value}</b>{i.more?.map(([name, value]) => <span key={name}>{name} <b>{value}</b></span>)}</li>)}</Run>;
}
