"use client";

import { useState } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Money from "@/components/ui/money";
import { compactLakhs, unitOf, useCurrency } from "@/lib/currency";
import type { Cause } from "@/lib/dashboard-decisions";
import { share, type Totals } from "@/lib/dashboard-year";
import { MEASURE, withSign, type Look } from "@/components/dashboard/measure";
import type { Row } from "@/components/dashboard/verticals";
import { cn } from "@/lib/utils";

export type Account = { name: string; now: number; plan: number };
/** What a variance is broken down by. The verticals have their own table. */
type View = "product" | "client" | "account" | "effect";
const VIEW: Record<View, string> = { product: "Product", client: "Client", account: "Cost head", effect: "Revenue and cost" };
const VIEWS: Record<Look, View[]> = { rev: ["client", "product"], year: ["client", "product"], exp: ["account"], ebitda: ["effect", "account"], margin: ["account"] };

type Line = { name: string; v: number; /** The rest together. It has no bar, as it would dwarf the others. */ many?: boolean };

/** What the variance of the chosen figure consists of, the largest part first. */
export default function Variance({ look, now, compared, period, other, accounts, lost, most = 8 }: { look: Look; now: Totals; /** There are months to compare with the AOP. */ compared: boolean; period: string; /** The period is not the one the page shows. */ other?: boolean; accounts: Account[]; /** Renewals that did not come through. */ lost: (by: "client" | "product") => Cause[]; /** Lines before the rest is added up. */ most?: number }) {
  const cur = useCurrency(), [view, setView] = useState<Partial<Record<Look, View>>>({}), m = MEASURE[look], views = VIEWS[look], by = views.find((v) => v === view[look]) ?? views[0];
  const whole = m.now(now) - m.plan(now), least = m.points ? 0.05 : 100, text = (v: number) => (m.points ? withSign(v, Math.abs(v).toFixed(1)) : <Money v={v} plus bare />), good = (v: number) => (look === "exp" ? v < 0 : v > 0);
  const order = (rows: Line[]) => rows.filter((r) => Math.abs(r.v) >= least).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const renewals = by === "client" || by === "product";
  // For EBITDA a cost below its AOP is a gain; for cost itself it is a minus.
  let rows: Line[] = renewals ? order(lost(by).map((c) => ({ name: c.name, v: -(c.lost + c.late) })))
    : by === "effect" ? [{ name: "Revenue", v: now.rev - now.planRev }, { name: "Cost", v: now.planExp - now.exp }]
    : order([...(look === "ebitda" ? [{ name: "Revenue", v: now.rev - now.planRev }] : []), ...accounts.map((a) => ({ name: a.name, v: m.points ? share(a.plan, now.planRev) - share(a.now, now.rev) : look === "ebitda" ? a.plan - a.now : a.now - a.plan }))]);
  const over = rows.slice(most); rows = over.length > 1 ? [...rows.slice(0, most), { name: `${over.length} others`, v: over.reduce((t, r) => t + r.v, 0), many: true }] : rows;
  const rest = renewals ? 0 : whole - rows.reduce((t, r) => t + r.v, 0);
  if (Math.abs(rest) >= least) rows = [...rows, { name: "Other", v: rest }];
  const named = rows.filter((r) => !r.many), high = Math.max(0, ...named.map((r) => r.v)), low = Math.max(0, ...named.map((r) => -r.v)), all = high + low || 1, zero = (low / all) * 100;
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title={renewals ? "Renewals lost or unresolved" : look === "exp" ? "Cost variance by head" : `${m.name} variance`} right={<><span className="text-[12.5px] text-ink-subtle">{m.points ? "Points of margin" : unitOf(cur)}{other && ` · ${period}`}</span>{compared && views.length > 1 && <Choice label="Analyse by" value={by} onChange={(v) => setView({ ...view, [look]: v })} options={views.map((v) => ({ id: v, label: VIEW[v] }))} />}</>} />
      <div className="flex flex-1 flex-col px-5 pb-3.5 pt-1.5">
        {!compared ? <p className="pt-2 text-[13.5px] text-ink-muted">No variance can be calculated for this period yet.</p> : !rows.length ? <p className="pt-2 text-[13.5px] text-ink-muted">{renewals ? "No renewal of this period was lost or left open." : "In line with the AOP."}</p> : (
          <table className="w-full text-[13.5px] text-ink">
            <tbody>
              {rows.map((r, i) => {
                const w = (Math.abs(r.v) / all) * 100;
                return (
                  <tr key={r.name + i} className="border-b border-[var(--border-2)]">
                    <td className="w-full max-w-0 py-[5px] pr-3 max-sm:leading-tight sm:truncate" title={r.name}>{r.name}</td>
                    <td className="p-0" aria-hidden><span className="relative block h-[30px] w-[110px]">
                      {!r.many && <i className="absolute top-1/2 h-[6px] -translate-y-1/2 opacity-80" style={{ left: `${r.v >= 0 ? zero : zero - w}%`, width: `max(2px, ${w}%)`, background: good(r.v) ? "var(--green)" : "var(--red)" }} />}
                      <i className="absolute inset-y-0 w-px" style={{ left: `calc(${zero}% - 0.5px)`, background: "var(--border)" }} />
                    </span></td>
                    <td className="whitespace-nowrap py-[5px] pl-3 text-right font-mono">{text(r.v)}</td>
                  </tr>
                );
              })}
            </tbody>
            {!renewals && <tfoot><tr className="border-t border-[var(--text-3)] font-semibold"><td className="py-2" colSpan={2}>Total variance to AOP</td><td className="whitespace-nowrap py-2 pl-3 text-right font-mono">{text(whole)}</td></tr></tfoot>}
          </table>
        )}
        {compared && renewals && <p className="mt-auto pt-2.5 text-[12.5px] leading-snug text-ink-subtle">Renewals due in {period} that were lost, or expired with no result recorded. The AOP is set by vertical, so these are likely causes of a shortfall and do not add up to it.</p>}
      </div>
    </Card>
  );
}

const count = (n: number) => ["", "one", "two", "three", "four", "five"][n] ?? String(n);

/** The best and the weakest verticals by their share of the AOP. Choosing one sets the page to it. */
export function Fives({ ranked, still, period, pick, open, fy }: { /** With an AOP, the best first. */ ranked: Row[]; /** What a vertical still has to earn a month to finish on its AOP. */ still: (id: string) => number; period: string; pick: (id: string) => void; /** The year has months to come. */ open: boolean; fy: string }) {
  const five = Math.min(5, Math.ceil(ranked.length / 2)), low = ranked.slice(five).slice(-5).reverse();
  return (
    <>
      <Five title={`Top ${count(five)} verticals`} rows={ranked.slice(0, five)} last="Variance" of={(r) => <Money v={r.rev - r.planRev} plus bare />} period={period} pick={pick} />
      <Five title={`Bottom ${count(low.length)}: improvement required`} rows={low} last="Required a month" of={(r) => (still(r.id) > 0 ? <Money v={still(r.id)} bare /> : "AOP met")} period={period} pick={pick} foot={open ? `Required a month: the average monthly revenue needed over the remaining months to achieve the ${fy} AOP.` : undefined} />
    </>
  );
}

function Five({ title, rows, last, of, period, pick, foot }: { title: string; rows: Row[]; last: string; of: (r: Row) => React.ReactNode; period: string; pick: (id: string) => void; foot?: string }) {
  const cur = useCurrency(), long = rows.some((r) => compactLakhs(r.planRev, cur).length > 10), pace = (r: Row) => share(r.rev, r.planRev);
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title={title} right={<span className="text-[12.5px] text-ink-subtle">{unitOf(cur)} · {period}</span>} />
      <div className="overflow-x-auto">
        <table className={cn("fm-table", long && "whitespace-nowrap")}>
          <thead><tr><th className="!pl-5">Vertical</th><th className="r">Actual</th><th className="r">AOP</th><th className="r">% of AOP</th><th className="r !pr-5">{last}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} onClick={() => pick(r.id)} className="cursor-pointer">
                <td className="!pl-5"><button type="button" className="text-left text-[13.5px] text-ink">{r.name}</button></td>
                <td className="r"><Money v={r.rev} bare /></td>
                <td className="r text-ink-muted"><Money v={r.planRev} bare /></td>
                <td className={cn("r font-semibold", pace(r) >= 100 ? "text-edgreen" : "text-edred")}>{pace(r).toFixed(1)}</td>
                <td className="r !pr-5">{of(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foot && <p className="mt-auto px-5 py-2.5 text-[12.5px] leading-snug text-ink-subtle">{foot}</p>}
    </Card>
  );
}
