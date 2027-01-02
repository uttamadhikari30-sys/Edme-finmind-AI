"use client";

import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import type { Line } from "@/components/dashboard/detail";
import LineName, { opensRow } from "@/components/dashboard/line-name";
import { few } from "@/components/dashboard/mixes";
import { unitOf, useCurrency } from "@/lib/currency";
import { share } from "@/lib/dashboard-year";
import { kindOf } from "@/lib/pl/kinds";
import { cn } from "@/lib/utils";

/** What becomes of the revenue: first the distribution fees, where there are any, which leaves the net revenue; then each
 *  cost in turn, the largest first, and the EBITDA that is left. */
export default function Waterfall({ costs, revenue, plan, period, open }: { costs: [string, number][]; revenue: number; /** The AOP: the months have not commenced. */ plan: boolean; period: string; /** Shows what is behind a line. */ open: (line: Line) => void }) {
  const cur = useCurrency(), cost = costs.reduce((t, [, v]) => t + v, 0), left = revenue - cost, low = Math.min(0, left), wide = Math.max(revenue, 1e-9) - low;
  const isFee = (name: string) => kindOf(name, "expense") === "fees", fees = costs.filter(([name, v]) => v > 0 && isFee(name)), net = revenue - fees.reduce((t, [, v]) => t + v, 0);
  const named = costs.filter(([name, v]) => v > 0 && !isFee(name)).sort((a, b) => b[1] - a[1]), heads = few(named, fees.length ? 4 : 6, "Other costs"), rest = named.length > heads.length ? named.slice(heads.length - 1).map(([name]) => name) : [];
  let at = revenue;
  const take = ([name, v]: [string, number], i: number, all: [string, number][]) => { const from = at - v, r = { name, v: -v, from, to: at, fill: "color-mix(in srgb, var(--teal) 62%, rgb(var(--surface-rgb)))", strong: false, line: { name, figure: "exp", heads: all === heads && rest.length && i === heads.length - 1 ? rest : [name] } as Line }; at = from; return r; };
  const rows = [
    { name: plan ? "AOP revenue" : "Revenue", v: revenue, from: 0, to: revenue, fill: "var(--actual)", strong: true, line: { name: "Revenue", figure: "rev" } as Line },
    ...(fees.length ? [...fees.map(take), { name: "Net revenue", v: net, from: Math.min(0, net), to: Math.max(0, net), fill: net < 0 ? "var(--red)" : "var(--actual)", strong: true, line: undefined }] : []),
    ...heads.map(take),
    { name: "EBITDA", v: left, from: Math.min(0, left), to: Math.max(0, left), fill: left < 0 ? "var(--red)" : "var(--green)", strong: true, line: { name: "EBITDA", figure: "ebitda" } as Line },
  ];
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title={plan ? "From AOP revenue to EBITDA" : "From revenue to EBITDA"} right={<span className="text-[12.5px] text-ink-subtle">{unitOf(cur)} and % of revenue · {period}</span>} />
      {!cost && !revenue ? <p className="px-5 py-4 text-[13.5px] text-ink-muted">No revenue or cost is recorded for this selection.</p> : (
        <table className="w-full flex-1 text-[13.5px] text-ink">
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} onClick={r.line && (() => open(r.line!))} className={cn("border-b border-[var(--border-2)] last:border-0", r.strong && "font-semibold", r.line && opensRow)}>
                <td className="w-[38%] max-w-0 py-1.5 pl-5 pr-3 leading-tight sm:w-[30%] xl:max-2xl:w-[38%]"><LineName name={r.name} open={r.line && (() => open(r.line!))} /></td>
                <td className="w-[28%] p-0 sm:w-[42%] xl:max-2xl:w-[32%]" aria-hidden><span className="relative block h-full min-h-[26px]"><i className="absolute top-1/2 h-4 -translate-y-1/2 rounded-[3px]" style={{ left: `${((r.from - low) / wide) * 100}%`, width: `max(2px, ${((r.to - r.from) / wide) * 100}%)`, background: r.fill }} /></span></td>
                <td className="whitespace-nowrap py-1.5 pl-3 text-right font-mono"><Money v={r.v} bare /></td>
                <td className={cn("whitespace-nowrap py-1.5 pl-3 pr-5 text-right font-mono", !r.strong && "text-ink-subtle")}>{revenue > 0 ? `${r.v < 0 && r.strong ? "−" : ""}${share(Math.abs(r.v), revenue).toFixed(1)}%` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
