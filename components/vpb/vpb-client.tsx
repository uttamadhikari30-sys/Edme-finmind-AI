"use client";

import { useRef, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import ExportButtons from "@/components/ui/export-buttons";
import TierRulesEditor, { type Tier as DbTier } from "@/components/vpb/tier-rules-editor";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import Stat from "@/components/ui/stat";

type Vertical = {
  id: string;
  code: string;
  name: string;
  company_id?: string | null;
  headName: string;
  revenue: number;
  expense: number;
  revAOP: number;
  expAOP: number;
  fyRevAOP: number;
};

type Tab = "calculator" | "tier-rules" | "fy-projection";

const VPB_POOL_PCT = 4.2 / 100;

export default function VPBClient({
  verticals: allVerticals,
  companies = [],
  orgId,
  tiers,
  canEditTiers,
  months,
}: {
  verticals: Vertical[];
  companies?: FilterCompany[];
  orgId: string;
  tiers: DbTier[];
  canEditTiers: boolean;
  /** Months of the year that have ended. */
  months: number;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>("calculator");
  const [company, setCompany] = useState<string>("");

  const verticals = company ? allVerticals.filter((v) => v.company_id === company) : allVerticals;

  const activeTiers = (tiers ?? []).filter((t) => t.is_active).sort((a, b) => a.priority - b.priority);

  // Below the lowest tier nothing is earned. Above the highest, the highest applies.
  const NONE = { label: "Below threshold", min_pct: 0, max_pct: 0, vpb_pct: 0, tone: "red" } as unknown as DbTier;
  function tierFor(pct: number): DbTier {
    const top = [...activeTiers].sort((a, b) => Number(b.min_pct) - Number(a.min_pct));
    return top.find((t) => pct >= Number(t.min_pct)) ?? NONE;
  }

  const calc = verticals.map((v) => {
    const ebitda = v.revenue - v.expense;
    const ebitdaAOP = v.revAOP - v.expAOP;
    const revPct = v.revAOP > 0 ? (v.revenue / v.revAOP) * 100 : 0;
    const ebitdaPct = ebitdaAOP > 0 ? (ebitda / ebitdaAOP) * 100 : 0;
    const avgPct = (revPct + ebitdaPct) / 2;
    const tier = v.revAOP > 0 ? tierFor(avgPct) : NONE;
    const pool = v.revenue * VPB_POOL_PCT;
    const earned = pool * (Number(tier!.vpb_pct) / 100);
    const remaining = pool - earned;

    // Compute next tier gap
    const nextTier = [...activeTiers].sort((a, b) => Number(a.min_pct) - Number(b.min_pct)).find((t) => Number(t.min_pct) > avgPct);
    const gap = nextTier ? Number(nextTier.min_pct) - avgPct : 0;

    return {
      ...v,
      ebitda,
      ebitdaAOP,
      revPct,
      ebitdaPct,
      avgPct,
      tier,
      pool,
      earned,
      remaining,
      nextTier,
      gap,
    };
  });

  const totalEarned = calc.reduce((s, c) => s + c.earned, 0);
  const totalPool = calc.reduce((s, c) => s + c.pool, 0);
  const aboveAOP = calc.filter((c) => c.revPct >= 100).length;
  const needsAttention = calc.filter((c) => Number(c.tier!.vpb_pct) < 50).length;

  return (
    <div className="space-y-4">
      {companies.length > 0 && (
        <CompanyVerticalFilter
          companies={companies}
          verticals={allVerticals}
          company={company}
          onCompanyChange={setCompany}
          showVertical={false}
        />
      )}

      {/* 3 KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Stat
          label={`Earned to date`}
          value={formatCurrencyLakhs(totalEarned, currency)}
          sub={totalPool > 0 ? `${((totalEarned / totalPool) * 100).toFixed(0)}% of pool` : "—"}
          tone="green"
        />
        <Stat
          label="Above AOP"
          value={`${aboveAOP}/${verticals.length}`}
          sub="Verticals qualifying"
          tone="purple"
        />
        <Stat
          label="Requires Attention"
          value={`${needsAttention} Business Head${needsAttention === 1 ? "" : "s"}`}
          sub={`${needsAttention === 0 ? "All above threshold" : "0% VPB — below threshold"}`}
          tone="red"
        />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 p-1 rounded-xl bg-bg-alt border border-[var(--border)] overflow-x-auto">
        {([
          { id: "calculator", label: "Calculator" },
          { id: "tier-rules", label: "Tier rules" },
          { id: "fy-projection", label: "Full year projection" },
        ] as { id: Tab; label: string }[]).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 min-w-fit py-2.5 px-4 rounded-lg text-[12.5px] font-semibold whitespace-nowrap transition ${
              tab === t.id ? "bg-navy text-white shadow-soft" : "text-ink-muted hover:text-navy"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === "calculator" && (
        <Card>
          <CardHeader
            title="Business Heads, year to date"
            tag={{ label: `Pool = ${(VPB_POOL_PCT * 100).toFixed(1)}% of Revenue`, tone: "purple" }}
            right={<ExportButtons reportName="VPB Calculator" containerRef={tableRef} />}
          />
          <CardBody className="p-0">
            <div ref={tableRef} className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>Business Head</th>
                    <th className="r">Revenue Actual</th>
                    <th className="r">Revenue AOP</th>
                    <th className="r">Revenue %</th>
                    <th className="r">EBITDA</th>
                    <th className="r">EBITDA AOP</th>
                    <th className="r">EBITDA %</th>
                    <th className="r">Avg %</th>
                    <th>Tier</th>
                    <th className="r">VPB %</th>
                    <th className="r">Pool</th>
                    <th className="r">Earned</th>
                    <th className="r">Remaining</th>
                    <th>Next Tier</th>
                  </tr>
                </thead>
                <tbody>
                  {calc.map((c) => {
                    const initials = c.headName
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase();
                    return (
                      <tr key={c.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-navy text-white flex items-center justify-center text-[11px] font-bold flex-shrink-0">
                              {initials}
                            </div>
                            <div>
                              <div className="font-semibold text-navy text-[12px]">{c.headName}</div>
                              <div className="text-[11px] text-ink-subtle">{c.code}</div>
                            </div>
                          </div>
                        </td>
                        <td className="r font-mono font-bold text-navy">{formatCurrencyLakhs(c.revenue, currency)}</td>
                        <td className="r font-mono text-ink-subtle">
                          {c.revAOP > 0 ? formatCurrencyLakhs(c.revAOP, currency) : "—"}
                        </td>
                        <td className={`r font-mono font-bold ${c.revPct >= 100 ? "text-edgreen" : "text-edred"}`}>
                          {c.revAOP > 0 ? `${c.revPct.toFixed(1)}%` : "—"}
                        </td>
                        <td className={`r font-mono ${c.ebitda >= 0 ? "text-edgreen" : "text-edred"}`}>
                          {formatCurrencyLakhs(c.ebitda, currency)}
                        </td>
                        <td className="r font-mono text-ink-subtle">
                          {c.ebitdaAOP > 0 ? formatCurrencyLakhs(c.ebitdaAOP, currency) : "—"}
                        </td>
                        <td className={`r font-mono font-bold ${c.ebitdaPct >= 100 ? "text-edgreen" : "text-edred"}`}>
                          {c.ebitdaAOP > 0 ? `${c.ebitdaPct.toFixed(1)}%` : "—"}
                        </td>
                        <td className="r font-mono font-bold text-navy">
                          {c.revAOP > 0 ? `${c.avgPct.toFixed(1)}%` : "—"}
                        </td>
                        <td>
                          <span className={`pill ${c.tier!.tone === "purple" ? "pill-navy" : `pill-${c.tier!.tone}`}`}>
                            {c.tier!.label}
                          </span>
                        </td>
                        <td className={`r font-mono font-bold ${Number(c.tier!.vpb_pct) >= 75 ? "text-edpurple" : "text-ink-muted"}`}>
                          {c.revAOP > 0 ? `${Number(c.tier!.vpb_pct)}%` : "—"}
                        </td>
                        <td className="r font-mono">{formatCurrencyLakhs(c.pool, currency)}</td>
                        <td className="r font-mono font-bold text-gold">{formatCurrencyLakhs(c.earned, currency)}</td>
                        <td className="r font-mono text-ink-muted">{formatCurrencyLakhs(c.remaining, currency)}</td>
                        <td className="text-[11px] text-ink-muted">
                          {c.nextTier && c.revAOP > 0
                            ? `Requires an average of at least ${Number(c.nextTier.min_pct)}% for ${c.nextTier.label} — gap: ${c.gap.toFixed(1)}pp`
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-navy-50/60 border-t-2 border-navy/30 font-bold">
                    <td colSpan={10} className="text-right uppercase text-[11px] text-navy">Total to date</td>
                    <td className="r font-mono text-navy">{formatCurrencyLakhs(totalPool, currency)}</td>
                    <td className="r font-mono text-gold">{formatCurrencyLakhs(totalEarned, currency)}</td>
                    <td colSpan={2}></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {tab === "tier-rules" && (
        <TierRulesEditor orgId={orgId} tiers={tiers} canEdit={canEditTiers} />
      )}

      {tab === "fy-projection" && (
        <Card>
          <CardHeader title="Projection at the current run rate" tag={{ label: `${months} of 12 months`, tone: "navy" }} />
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr><th>Business Head</th><th className="r">Revenue, full year</th><th className="r">AOP, full year</th><th className="r">Projected achievement</th><th>Current tier</th><th className="r">Variable pay, full year</th></tr>
                </thead>
                <tbody>
                  {calc.map((c) => {
                    const fy = months ? (c.revenue / months) * 12 : 0;
                    return (
                      <tr key={c.id}>
                        <td className="font-semibold">{c.headName}</td>
                        <td className="r font-mono">{formatCurrencyLakhs(fy, currency)}</td>
                        <td className="r font-mono text-ink-subtle">{c.fyRevAOP > 0 ? formatCurrencyLakhs(c.fyRevAOP, currency) : "—"}</td>
                        <td className="r font-mono">{c.fyRevAOP > 0 ? `${((fy / c.fyRevAOP) * 100).toFixed(0)}%` : "—"}</td>
                        <td>{c.revAOP > 0 ? c.tier.label : "No AOP"}</td>
                        <td className="r font-mono font-bold text-gold">{formatCurrencyLakhs(months ? (c.earned / months) * 12 : 0, currency)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="px-5 py-3 text-[11px] text-ink-subtle">Average monthly figure to date × 12, at each head's current tier.</p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

