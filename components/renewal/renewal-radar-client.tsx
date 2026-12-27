"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { istDate } from "@/lib/dept-costs/timeline";

export type PolicyRow = {
  id: string;
  policy_no: string;
  insurer: string;
  client: string;
  vertical: string;
  product: string;
  expiry_date: string | null;
  premium: number;
  brokerage_pct: number;
  brokerage_amt: number;
  status: string;
  renewal_status: string; // open | renewed | lost
  renewal_probability: number; // 0-100
};

const TODAY = new Date(istDate() + "T00:00:00Z");

function daysTo(dateStr: string | null): number {
  if (!dateStr) return 99999;
  const d = new Date(dateStr + "T00:00:00Z");
  return Math.round((d.getTime() - TODAY.getTime()) / 86400000);
}

function riskTier(prob: number): { label: string; cls: string } {
  if (prob < 55) return { label: "High", cls: "bg-edred/15 text-edred border-edred/30" };
  if (prob < 75) return { label: "Medium", cls: "bg-gold/15 text-gold border-gold/40" };
  return { label: "Low", cls: "bg-edgreen/15 text-edgreen border-edgreen/30" };
}

export default function RenewalRadarClient({ policies, isBH, sample }: { policies: PolicyRow[]; isBH: boolean; sample: boolean }) {
  const currency = useCurrency();
  const [horizon, setHorizon] = useState<number>(90);

  const open = useMemo(() => policies.filter((p) => p.renewal_status === "open"), [policies]);
  const closed = useMemo(() => policies.filter((p) => p.renewal_status === "renewed" || p.renewal_status === "lost"), [policies]);

  const atRisk = (p: PolicyRow) => p.brokerage_amt * (1 - p.renewal_probability / 100);

  // KPIs
  const upForRenewal = open.filter((p) => {
    const d = daysTo(p.expiry_date);
    return d >= -30 && d <= horizon;
  });
  const bookValue = upForRenewal.reduce((s, p) => s + p.brokerage_amt, 0);
  const revenueAtRisk = upForRenewal.reduce((s, p) => s + atRisk(p), 0);
  const highRiskCount = upForRenewal.filter((p) => p.renewal_probability < 55).length;
  const renewedCount = closed.filter((p) => p.renewal_status === "renewed").length;
  const retention = closed.length > 0 ? (renewedCount / closed.length) * 100 : 0;

  // Horizon buckets
  const buckets = [
    { label: "0–30 days", lo: -30, hi: 30 },
    { label: "31–60 days", lo: 31, hi: 60 },
    { label: "61–90 days", lo: 61, hi: 90 },
    { label: "91–180 days", lo: 91, hi: 180 },
  ].map((b) => {
    const inB = open.filter((p) => {
      const d = daysTo(p.expiry_date);
      return d >= b.lo && d <= b.hi;
    });
    return {
      ...b,
      count: inB.length,
      brokerage: inB.reduce((s, p) => s + p.brokerage_amt, 0),
      risk: inB.reduce((s, p) => s + atRisk(p), 0),
    };
  });
  const maxBucket = Math.max(1, ...buckets.map((b) => b.brokerage));

  // Per-vertical at-risk (hidden for BH — single vertical)
  const byVertical = useMemo(() => {
    const m = new Map<string, { brokerage: number; risk: number; count: number }>();
    upForRenewal.forEach((p) => {
      const cur = m.get(p.vertical) ?? { brokerage: 0, risk: 0, count: 0 };
      cur.brokerage += p.brokerage_amt;
      cur.risk += atRisk(p);
      cur.count += 1;
      m.set(p.vertical, cur);
    });
    return [...m.entries()].map(([k, v]) => ({ vertical: k, ...v })).sort((a, b) => b.risk - a.risk);
  }, [upForRenewal]);
  const maxVertRisk = Math.max(1, ...byVertical.map((v) => v.risk));

  // Table — up for renewal, highest at-risk first
  const tableRows = [...upForRenewal].sort((a, b) => atRisk(b) - atRisk(a));

  return (
    <div className="space-y-4">
      {/* Horizon toggle */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[12px] text-ink-subtle font-medium">Renewal horizon:</span>
        {[30, 60, 90, 180].map((h) => (
          <button
            key={h}
            onClick={() => setHorizon(h)}
            className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-semibold border-2 transition ${
              horizon === h ? "border-navy bg-navy text-white" : "border-[var(--border)] bg-card text-ink-muted hover:border-navy/40"
            }`}
          >
            {h} days
          </button>
        ))}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label={`Renewals due (${horizon}d)`} value={formatCurrencyLakhs(bookValue, currency)} sub={`${upForRenewal.length} policies`} tone="navy" />
        <Kpi label="Revenue at risk" value={formatCurrencyLakhs(revenueAtRisk, currency)} sub={`${bookValue > 0 ? ((revenueAtRisk / bookValue) * 100).toFixed(0) : 0}% of renewals due`} tone="red" />
        <Kpi label="High-risk policies" value={String(highRiskCount)} sub="renewal probability below 55%" tone="gold" />
        <Kpi label="Retention rate" value={`${retention.toFixed(0)}%`} sub={`${renewedCount}/${closed.length} decided renewals`} tone="green" />
      </div>

      {/* Horizon buckets */}
      <Card>
        <CardBody>
          <h3 className="font-serif text-[15px] font-bold text-navy mb-3">Upcoming renewals: brokerage and revenue at risk</h3>
          <div className="space-y-2.5">
            {buckets.map((b) => (
              <div key={b.label} className="flex items-center gap-3">
                <div className="w-24 text-[12px] font-semibold text-ink-muted shrink-0">{b.label}</div>
                <div className="flex-1 h-7 bg-navy-50 rounded-md overflow-hidden relative">
                  <div className="h-full bg-navy/80" style={{ width: `${(b.brokerage / maxBucket) * 100}%` }} />
                  <div className="absolute inset-0 h-full bg-edred/70" style={{ width: `${(b.risk / maxBucket) * 100}%` }} title="At risk" />
                </div>
                <div className="w-28 text-right text-[12px] font-mono text-navy shrink-0">{formatCurrencyLakhs(b.brokerage, currency)}</div>
                <div className="w-24 text-right text-[12px] font-mono text-edred shrink-0">{formatCurrencyLakhs(b.risk, currency)}</div>
                <div className="w-10 text-right text-[11px] text-ink-subtle shrink-0">{b.count}</div>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4 mt-3 text-[11px] text-ink-subtle">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-navy/80 inline-block" /> Brokerage due for renewal</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-edred/70 inline-block" /> Revenue at risk</span>
            <span className="ml-auto">Columns on the right: brokerage, revenue at risk and number of policies</span>
          </div>
        </CardBody>
      </Card>

      {/* Per-vertical at-risk */}
      {!isBH && byVertical.length > 1 && (
        <Card>
          <CardBody>
            <h3 className="font-serif text-[15px] font-bold text-navy mb-3">Revenue at risk by vertical ({horizon}d)</h3>
            <div className="space-y-2">
              {byVertical.slice(0, 10).map((v) => (
                <div key={v.vertical} className="flex items-center gap-3">
                  <div className="w-40 text-[12px] text-ink-muted truncate shrink-0" title={v.vertical}>{v.vertical}</div>
                  <div className="flex-1 h-5 bg-navy-50 rounded overflow-hidden">
                    <div className="h-full bg-edred/70" style={{ width: `${(v.risk / maxVertRisk) * 100}%` }} />
                  </div>
                  <div className="w-24 text-right text-[12px] font-mono text-edred shrink-0">{formatCurrencyLakhs(v.risk, currency)}</div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Policy table */}
      <Card>
        <CardBody className="p-0">
          <div className="px-5 py-3 border-b border-[var(--border)] flex items-center gap-2">
            <h3 className="font-serif text-[15px] font-bold text-navy">Policies due for renewal, by revenue at risk</h3>
            <span className="text-[11px] text-ink-subtle ml-auto">{tableRows.length} policies within {horizon} days</span>
          </div>
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>RISK</th>
                  <th>CLIENT</th>
                  <th>INSURER</th>
                  {!isBH && <th>VERTICAL</th>}
                  <th>PRODUCT</th>
                  <th className="r">EXPIRY</th>
                  <th className="r">BROKERAGE</th>
                  <th className="r">RENEWAL PROBABILITY</th>
                  <th className="r">AT RISK</th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map((p) => {
                  const t = riskTier(p.renewal_probability);
                  const d = daysTo(p.expiry_date);
                  return (
                    <tr key={p.id}>
                      <td>
                        <span className={`pill border ${t.cls}`} style={{ fontWeight: 700 }}>{t.label}</span>
                      </td>
                      <td className="text-ink-muted max-w-[180px] truncate" title={p.client}>{p.client}</td>
                      <td className="text-ink-subtle text-[11.5px]">{p.insurer}</td>
                      {!isBH && <td className="text-ink-subtle text-[11px] max-w-[140px] truncate" title={p.vertical}>{p.vertical}</td>}
                      <td className="text-ink-subtle text-[11.5px]">{p.product}</td>
                      <td className="r text-[11.5px] whitespace-nowrap">
                        <span className="text-ink-muted">{p.expiry_date}</span>
                        <span className={`ml-1 ${d < 0 ? "text-edred" : d <= 30 ? "text-gold" : "text-ink-subtle"}`}>
                          ({d < 0 ? `${-d}d ago` : `${d}d`})
                        </span>
                      </td>
                      <td className="r font-mono text-navy">{formatCurrencyLakhs(p.brokerage_amt, currency)}</td>
                      <td className="r font-mono text-ink-muted">{p.renewal_probability.toFixed(0)}%</td>
                      <td className="r font-mono font-bold text-edred">{formatCurrencyLakhs(atRisk(p), currency)}</td>
                    </tr>
                  );
                })}
                {tableRows.length === 0 && (
                  <tr><td colSpan={isBH ? 8 : 9} className="text-center text-ink-subtle py-6">No policies are due for renewal in this period.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <div className="text-[11px] text-ink-subtle italic px-2">
        Revenue at risk = brokerage × (1 − renewal probability). Renewal probability is a per-policy score; High &lt; 55%, Medium 55–74%, Low ≥ 75%.
        Figures are in {currency.code}.{sample && " Sample policies are shown until the policy list is imported."}
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: "navy" | "red" | "gold" | "green" }) {
  const bar = { navy: "bg-navy", red: "bg-edred", gold: "bg-gold", green: "bg-edgreen" }[tone];
  const txt = { navy: "text-navy", red: "text-edred", gold: "text-gold", green: "text-edgreen" }[tone];
  return (
    <Card>
      <CardBody className="py-4">
        <div className="flex items-center gap-2 mb-1">
          <span className={`w-1.5 h-4 rounded ${bar}`} />
          <span className="text-[11px] uppercase tracking-wider text-ink-subtle font-semibold">{label}</span>
        </div>
        <div className={`text-[24px] font-bold ${txt} font-mono leading-tight`}>{value}</div>
        <div className="text-[11px] text-ink-subtle mt-0.5">{sub}</div>
      </CardBody>
    </Card>
  );
}
