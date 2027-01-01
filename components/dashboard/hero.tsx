"use client";

import { useEffect, useState } from "react";
import Amount from "@/components/dashboard/amount";
import { share } from "@/lib/dashboard-year";

/** The greeting on the ground of the sign-in page, the finding in two sentences, and beside them how far the year has
 *  come. A vertical or a company that is chosen stands in the place of the greeting. The greeting depends on the clock,
 *  so it is filled in once the page is running. */
export default function Hero({ person, chosen, fy, note, aop, earned, open, money, children }: {
  person: string; chosen: string; fy: string; /** What the figures are, where that has to be said. */ note?: string; /** Of the full year. */ aop: number; /** In the months that have ended. */ earned: number; /** The last month of the year, while there are months to come. */ open?: string; money: (v: number) => string; children: React.ReactNode;
}) {
  const [part, setPart] = useState("");
  useEffect(() => { const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(); setPart(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"); }, []);
  const day = part && new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }), left = aop - earned, got = share(earned, aop);
  const tiles = [
    { name: "Full-year AOP", value: money(aop), under: fy, edge: "var(--target)" },
    { name: "Achieved to date", value: `${got.toFixed(1)}%`, under: <i className="block h-1 w-full min-w-[96px] overflow-hidden rounded-full bg-white/15"><i className="block h-full rounded-full bg-[var(--lit)]" style={{ width: `${Math.min(100, Math.max(0, got))}%` }} /></i>, edge: "var(--lit)" },
    { name: left <= 0 ? "Above the AOP" : open ? "To be earned" : "Below the AOP", value: money(Math.abs(left)), under: open ? (left > 0 ? `By the end of ${open}` : "AOP achieved") : "Full year", edge: "var(--on-deep)" },
  ];
  return (
    <header className="fm-hero flex flex-wrap items-center gap-x-10 gap-y-5 px-5 py-5 sm:px-8 sm:py-6">
      <div className="min-w-[min(100%,420px)] flex-1">
        <p className="flex min-h-[24px] flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-white/75">{note && <span className="rounded-full border border-white/25 px-2.5 py-0.5 text-[12.5px] font-semibold text-white">{note}</span>}{day}</p>
        <h1 className="mt-1.5 min-h-[38px] font-serif text-[29px] font-semibold leading-[1.15] text-white sm:min-h-[44px] sm:text-[38px]">{chosen || (part && <>{part}, <span className="text-[color:var(--lit)]">{person}</span></>)}</h1>
        <i aria-hidden className="mt-2.5 block h-[3px] w-20 rounded-full" style={{ background: "linear-gradient(90deg, var(--target), var(--lit))" }} />
        <p className="mt-3 max-w-[860px] text-[15px] leading-relaxed text-white/80">{children}</p>
      </div>
      {aop > 0 && (
        <dl className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:grid-cols-3">
          {tiles.map((t) => (
            <div key={t.name} className="flex min-w-[150px] flex-col rounded-[10px] border border-white/15 bg-white/[0.07] px-4 py-3 max-sm:first:col-span-2 max-sm:min-w-0" style={{ borderLeft: `3px solid ${t.edge}` }}>
              <dt className="text-[13px] text-white/75">{t.name}</dt>
              <dd className="mt-1.5 whitespace-nowrap font-mono text-[22px] font-semibold leading-none text-white min-[1850px]:text-[26px]"><Amount text={t.value} /></dd>
              <dd className="mt-auto pt-2.5 text-[12.5px] leading-tight text-white/65">{t.under}</dd>
            </div>
          ))}
        </dl>
      )}
    </header>
  );
}
