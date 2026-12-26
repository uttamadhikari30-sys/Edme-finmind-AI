"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import IndiaChoropleth from "@/components/geo/india-choropleth";
import { distributeOpportunity, type SegEcon } from "@/lib/sales/geo";

/** Geography view of market opportunity — untapped & captured brokerage by state,
 *  click a state to drill into its opportunity and top target markets. Shared by
 *  the Market Opportunity page and the Go-to-Market Playbook. */
export default function OpportunityGeo({
  rows,
  scenarioLabel,
  sharePct,
}: {
  rows: SegEcon[];
  scenarioLabel: string;
  sharePct: string;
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

  const KPIS = [
    { label: "Addressable pool", value: cr0(totPool), tone: "text-navy", sub: "premium across target markets" },
    { label: "Untapped market", value: cr0(totUnt), tone: "text-edpurple", sub: "not yet targeted by insurers" },
    { label: `Captured brokerage · ${sharePct}`, value: cr(totRev), tone: "text-edgreen", sub: `${scenarioLabel} capture` },
    { label: "Operating profit", value: cr(totProfit), tone: "text-gold", sub: `${totRev > 0 ? ((totProfit / totRev) * 100).toFixed(0) : 0}% blended margin` },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {KPIS.map((k) => (
          <div key={k.label} className="rounded-xl border border-[var(--border)] p-3.5 bg-gradient-to-br from-card to-bg-alt/40">
            <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle truncate">{k.label}</div>
            <div className={`font-mono text-[24px] font-extrabold leading-tight ${k.tone}`}>{k.value}</div>
            <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">{k.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-3">
          <CardBody className="py-3 px-4">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-serif text-[15.5px] font-bold text-navy flex-1">Opportunity by state</h3>
              <span className="pill pill-navy">Captured brokerage · {sharePct}</span>
            </div>
            <IndiaChoropleth values={values} tooltip={tooltip} selected={sel} onSelect={setSel} scale="violet" legendLow="Low" legendHigh="High opportunity" />
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardBody className="py-3 px-4">
            <div className="flex items-baseline gap-2">
              <h3 className="font-serif text-[16px] font-bold text-navy flex-1">{sel || "Select a state"}</h3>
              {selO && <span className="text-[11px] text-ink-subtle">{totRev > 0 ? ((selO.revenue / totRev) * 100).toFixed(1) : "0"}% of opportunity</span>}
            </div>
            {selO && (
              <>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <Mini label="Opportunity" value={cr(selO.revenue)} tone="text-edpurple" />
                  <Mini label="Operating profit" value={cr(selO.profit)} tone="text-edgreen" />
                  <Mini label="Pool" value={cr0(selO.pool)} tone="text-navy" />
                  <Mini label="Untapped" value={cr0(selO.untapped)} tone="text-gold" />
                </div>
                <div className="text-[11px] uppercase tracking-[1.5px] text-ink-subtle font-bold mt-3 mb-1">Priority markets in this state</div>
                {selO.topMarkets.map((m) => (
                  <div key={m.name} className="py-1 border-b border-[var(--border)] last:border-0">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="text-ink-muted truncate">
                        {m.name}
                        {m.white && <span className="ml-1.5 text-[11px] font-bold uppercase tracking-wider px-1 py-0.5 rounded bg-gold/15 text-gold">White</span>}
                      </span>
                      <span className="font-mono text-navy font-semibold">{cr(m.revenue)}</span>
                    </div>
                    <div className="h-1 rounded-full bg-navy-50 mt-0.5 overflow-hidden">
                      <div className="h-full bg-edpurple" style={{ width: `${selO.topMarkets[0]?.revenue ? (m.revenue / selO.topMarkets[0].revenue) * 100 : 0}%` }} />
                    </div>
                  </div>
                ))}
              </>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>STATE</th>
                  <th className="r">OPPORTUNITY</th>
                  <th className="r">POOL</th>
                  <th className="r">UNTAPPED</th>
                  <th className="r">OPERATING PROFIT</th>
                  <th className="r">MARGIN</th>
                  <th className="r">% SHARE</th>
                </tr>
              </thead>
              <tbody>
                {states.map((s) => (
                  <tr key={s.state} className={`cursor-pointer hover:bg-navy-50/30 ${s.state === sel ? "bg-navy-50/40" : ""}`} onClick={() => setSel(s.state)}>
                    <td className="text-ink-muted font-semibold">{s.state}</td>
                    <td className="r font-mono text-edpurple font-bold">{cr(s.revenue)}</td>
                    <td className="r font-mono text-ink-muted">{cr0(s.pool)}</td>
                    <td className="r font-mono text-gold">{cr0(s.untapped)}</td>
                    <td className="r font-mono text-edgreen">{cr(s.profit)}</td>
                    <td className="r font-mono text-ink-subtle">{(s.margin * 100).toFixed(0)}%</td>
                    <td className="r font-mono text-ink-subtle">{totRev > 0 ? ((s.revenue / totRev) * 100).toFixed(1) : "0"}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-lg border border-[var(--border)] px-3 py-2">
      <div className="text-[11px] uppercase tracking-[1.2px] text-ink-subtle font-bold">{label}</div>
      <div className={`font-mono text-[15px] font-bold mt-0.5 ${tone}`}>{value}</div>
    </div>
  );
}
