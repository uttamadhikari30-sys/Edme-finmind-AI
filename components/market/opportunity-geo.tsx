"use client";

import { useMemo, useState } from "react";
import Stat, { Figure, Stats } from "@/components/ui/stat";
import IndiaMap from "@/components/geo/india-map";
import { HEAD, Untapped } from "@/components/market/parts";
import { distributeOpportunity, type SegEcon } from "@/lib/sales/geo";

/** Geography view of market opportunity — untapped & captured brokerage by state,
 *  click a state to drill into its opportunity and top target markets. Shared by
 *  the Market Opportunity page and the Go-to-Market Playbook. */
export default function OpportunityGeo({
  rows,
  scenarioLabel,
  sharePct,
  totals = true,
}: {
  rows: SegEcon[];
  scenarioLabel: string;
  sharePct: string;
  /** false where the page shows the figures of all markets itself. */
  totals?: boolean;
}) {
  const states = useMemo(() => distributeOpportunity(rows), [rows]);
  const [sel, setSel] = useState<string>(states[0]?.state ?? "");

  const cr = (v: number) => `₹${v.toFixed(1)} Cr`;
  const cr0 = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")} Cr`;

  const totRev = states.reduce((a, s) => a + s.revenue, 0);
  const totPool = states.reduce((a, s) => a + s.pool, 0);
  const totUnt = states.reduce((a, s) => a + s.untapped, 0);
  const totProfit = states.reduce((a, s) => a + s.profit, 0);
  const values = Object.fromEntries(states.map((s) => [s.state, s.revenue]));
  const selO = states.find((s) => s.state === sel);

  const tooltip = (name: string) => {
    const o = states.find((s) => s.state === name);
    if (!o || o.revenue <= 0) return null;
    return {
      title: name,
      rows: [
        { label: "Opportunity", value: cr(o.revenue), tone: "text-white" },
        { label: "Pool", value: cr0(o.pool) },
        { label: "Untapped", value: cr0(o.untapped) },
        { label: "Operating profit", value: cr(o.profit), tone: "text-edgreen" },
        { label: "Share", value: `${totRev > 0 ? ((o.revenue / totRev) * 100).toFixed(1) : "0"}%` },
      ],
    };
  };

  const share = (v: number) => `${totRev > 0 ? ((v / totRev) * 100).toFixed(1) : "0"}%`;

  return (
    <div className="space-y-5">
      {totals && (
        <Stats>
          <Stat big label="Addressable pool" value={cr0(totPool)} sub="premium across target markets" />
          <Stat big label="Untapped market" value={cr0(totUnt)} sub="not yet targeted by insurers" />
          <Stat big label="Captured brokerage" value={cr(totRev)} sub={`${scenarioLabel} capture, ${sharePct}`} />
          <Stat big label="Operating profit" value={cr(totProfit)} sub={`${totRev > 0 ? ((totProfit / totRev) * 100).toFixed(0) : 0}% blended margin`} />
        </Stats>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <div className="mb-1 flex items-center gap-2">
            <h4 className={`${HEAD} flex-1`}>Opportunity by state</h4>
            <span className="pill pill-navy">Captured brokerage · {sharePct}</span>
          </div>
          <IndiaMap label="India opportunity map" width={620} values={values} tip={tooltip} selected={sel} onSelect={setSel} hint="Each state colour-coded · point to a state for details" none="Untapped market" />
        </div>

        <div className="lg:col-span-2 lg:border-l lg:border-[var(--border-2)] lg:pl-6">
          <div className="flex items-baseline gap-2">
            <h4 className="flex-1 font-serif text-[17px] font-semibold text-ink">{sel || "Select a state"}</h4>
            {selO && <span className="text-[12.5px] text-ink-subtle">{share(selO.revenue)} of opportunity</span>}
          </div>
          {selO && (
            <>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-[var(--border-2)] py-3">
                <Figure label="Opportunity" value={cr(selO.revenue)} />
                <Figure label="Operating profit" value={cr(selO.profit)} />
                <Figure label="Pool" value={cr0(selO.pool)} />
                <Figure label="Untapped" value={cr0(selO.untapped)} />
              </div>
              <h4 className={`${HEAD} mb-1 mt-4`}>Priority markets in this state</h4>
              {selO.topMarkets.map((m) => (
                <div key={m.name} className="py-2">
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="truncate text-ink-muted">{m.name} {m.white && <Untapped />}</span>
                    <span className="font-mono font-semibold text-ink">{cr(m.revenue)}</span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-bg-alt">
                    <div className="h-full" style={{ width: `${selO.topMarkets[0]?.revenue ? (m.revenue / selO.topMarkets[0].revenue) * 100 : 0}%`, background: "var(--actual)" }} />
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-[10px] border border-[var(--border)]">
        <table className="fm-table">
          <thead>
            <tr>
              <th>State</th>
              <th className="r">Opportunity</th>
              <th className="r">Pool</th>
              <th className="r">Untapped</th>
              <th className="r">Operating profit</th>
              <th className="r">Margin</th>
              <th className="r">% share</th>
            </tr>
          </thead>
          <tbody>
            {states.map((s) => (
              <tr key={s.state} className={`cursor-pointer ${s.state === sel ? "bg-navy-50/40" : ""}`} onClick={() => setSel(s.state)}>
                <td className="font-semibold">{s.state}</td>
                <td className="r font-semibold">{cr(s.revenue)}</td>
                <td className="r">{cr0(s.pool)}</td>
                <td className="r">{cr0(s.untapped)}</td>
                <td className="r">{cr(s.profit)}</td>
                <td className="r text-ink-muted">{(s.margin * 100).toFixed(0)}%</td>
                <td className="r text-ink-muted">{share(s.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
