"use client";

import { useEffect, useState } from "react";
import Amount, { Arrow } from "@/components/dashboard/amount";
import type { Look } from "@/components/dashboard/measure";

/** What a hundred rupees earned become: the largest costs, the rest of the cost and the EBITDA. */
export type Hundred = { title: string; parts: { name: string; /** Of a hundred; below zero for a loss. */ v: number; kept?: boolean; /** Shows what is behind it. */ open?: () => void }[] };
/** The latest month by itself, each figure with its change on the month before. */
export type Latest = { name: string; before?: string; figures: { look: Look; name: string; value: string; change?: { text: string; up: boolean; /** undefined: neither good nor bad. */ good?: boolean } }[]; choose: (l: Look) => void };

/** The costs in lighter and lighter tones of the ground, so that what is kept stands out. */
const TONE = [100, 72, 50, 34].map((p) => `color-mix(in srgb, var(--on-deep) ${p}%, transparent)`);

/** The greeting on the ground of the sign-in page, where every hundred rupees went, and the latest month in actual figures. A
 *  vertical or a company that is chosen stands in the place of the greeting. The greeting depends on the clock, so it is filled
 *  in once the page is running. */
export default function Hero({ person, chosen, badge, hundred, symbol, latest, children }: {
  person: string; chosen: string; /** How firm the figures are. */ badge?: string; hundred?: Hundred; symbol: string; latest?: Latest; /** What has to be known about the period, if anything. */ children?: React.ReactNode;
}) {
  const [part, setPart] = useState("");
  useEffect(() => { const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(); setPart(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"); }, []);
  const day = part && new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const fill = (i: number, kept?: boolean) => (kept ? "var(--lit)" : TONE[Math.min(i, TONE.length - 1)]);
  return (
    <header className="fm-hero flex flex-wrap items-center gap-x-10 gap-y-5 px-5 py-5 max-sm:gap-y-3.5 max-sm:px-4 max-sm:py-4 sm:px-8 sm:py-6">
      <div className="min-w-[min(100%,420px)] flex-1">
        <p className="flex min-h-[24px] flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-white/75">{badge && <span className="rounded-full border border-white/25 px-2.5 py-0.5 text-[12.5px] font-semibold text-white">{badge}</span>}{day}</p>
        <h1 className="mt-1.5 min-h-[38px] font-serif text-[29px] font-semibold leading-[1.15] text-white sm:min-h-[44px] sm:text-[38px]">{chosen || (part && <>{part}, <span className="text-[color:var(--lit)]">{person}</span></>)}</h1>
        {hundred ? (
          <div className="mt-4 max-w-[860px]">
            <p className="text-[13.5px] text-white/80">{hundred.title}</p>
            <div aria-hidden className="mt-2 flex h-3 gap-[2px] overflow-hidden rounded-full">{hundred.parts.map((p, i) => p.v > 0 && <i key={p.name} className="block h-full" title={`${p.name} ${symbol}${p.v.toFixed(1)}`} style={{ flex: `${p.v} 1 0`, background: fill(i, p.kept) }} />)}</div>
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-white/80">
              {hundred.parts.map((p, i) => <li key={p.name}><button type="button" onClick={p.open} title={`Show the detail of ${p.name}`} className="flex items-center gap-1.5 whitespace-nowrap hover:text-white hover:underline">{p.v > 0 && <i aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: fill(i, p.kept) }} />}{p.name}<b className={p.kept ? "font-semibold text-[color:var(--lit)]" : "font-semibold text-white"}>{p.v < 0 && "−"}{symbol}{Math.abs(p.v).toFixed(1)}</b></button></li>)}
            </ul>
          </div>
        ) : <i aria-hidden className="mt-2.5 block h-[3px] w-20 rounded-full" style={{ background: "linear-gradient(90deg, var(--target), var(--lit))" }} />}
        {children && <p className="mt-2.5 max-w-[860px] text-[13.5px] leading-relaxed text-white/80">{children}</p>}
      </div>
      {latest && (
        <section aria-label={`${latest.name}, actual`} className="w-full sm:w-auto">
          <p className="mb-2 text-[13px] text-white/75">{latest.name}, actual{latest.before && `, with the change on ${latest.before}`}</p>
          <div className="grid grid-cols-2 gap-3 max-sm:gap-2 min-[1700px]:grid-cols-4">
            {latest.figures.map((f) => (
              <button key={f.name} type="button" onClick={() => latest.choose(f.look)} title={`Show ${latest.name}`} className="flex min-w-0 flex-col rounded-[10px] border border-white/15 bg-white/[0.07] px-4 py-3 text-left max-sm:px-3 max-sm:py-2 hover:border-white/40 hover:bg-white/[0.11] sm:min-w-[150px]">
                <span className="text-[13px] text-white/75">{f.name}</span>
                <span className="mt-1.5 whitespace-nowrap font-mono text-[20px] font-semibold leading-none text-white sm:text-[22px] min-[1850px]:text-[25px]"><Amount text={f.value} /></span>
                <span className="mt-auto flex items-baseline gap-1 pt-2 text-[12.5px] font-semibold leading-tight" style={{ color: f.change?.good === undefined ? "rgb(255 255 255 / 0.72)" : f.change.good ? "var(--lit-up)" : "var(--lit-down)" }}>{f.change ? <>{/[1-9]/.test(f.change.text) && <Arrow up={f.change.up} />}{f.change.text}<span className="sr-only"> {f.change.up ? "above" : "below"} {latest.before}</span></> : " "}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </header>
  );
}
