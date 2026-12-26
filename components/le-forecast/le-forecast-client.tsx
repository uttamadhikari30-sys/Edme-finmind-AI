"use client";

import { useMemo } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs, compactLakhs } from "@/lib/currency";
import LERevenueChart from "@/components/le-forecast/le-revenue-chart";
import FYPLLeCard from "@/components/le-forecast/fy-pl-le-card";
import VerticalLEConfidence from "@/components/le-forecast/vertical-le-confidence";
import Stat from "@/components/ui/stat";
import { istDate } from "@/lib/dept-costs/timeline";

type Period = { id: string; period_label: string; start_date: string; end_date: string };
type Bucket = Record<string, Record<string, number>>;
type Vertical = {
  id: string;
  bhName: string;
  leRev: number;
  aop: number;
  buPeriods: Record<string, number>;
  /** The Business Head's own estimate, by month label. */
  le: Record<string, number>;
};

export default function LEForecastClient({
  periods,
  revenueByAccount,
  expenseByAccount,
  aopByAccount,
  verticals,
}: {
  periods: Period[];
  revenueByAccount: Bucket;
  expenseByAccount: Bucket;
  aopByAccount: Bucket;
  verticals: Vertical[];
}) {
  const currency = useCurrency();
  const today = istDate();

  const ytdPeriods = periods.filter((p) => p.end_date < today);
  const futurePeriods = periods.filter((p) => p.end_date >= today);
  const currentPeriod = periods.find((p) => p.start_date <= today && p.end_date >= today);

  // Helpers
  const periodRevenue = (pid: string) =>
    Object.values(revenueByAccount).reduce((s, byP) => s + (byP[pid] ?? 0), 0);
  const periodExpense = (pid: string) =>
    Object.values(expenseByAccount).reduce((s, byP) => s + (byP[pid] ?? 0), 0);
  const periodAOP = (pid: string) =>
    Object.entries(aopByAccount)
      .filter(([code]) => code.startsWith("4")) // revenue codes 4xxx
      .reduce((s, [, byP]) => s + (byP[pid] ?? 0), 0);

  // YTD totals
  const ytdActualRev = ytdPeriods.reduce((s, p) => s + periodRevenue(p.id), 0);
  const ytdActualExp = ytdPeriods.reduce((s, p) => s + periodExpense(p.id), 0);

  // Run-rate: 3-month moving average of actuals
  const last3 = ytdPeriods.slice(-3);
  const avgRev = last3.length
    ? last3.reduce((s, p) => s + periodRevenue(p.id), 0) / last3.length
    : 0;
  const avgExp = last3.length
    ? last3.reduce((s, p) => s + periodExpense(p.id), 0) / last3.length
    : 0;
  // Each vertical's month: what its head entered, otherwise its own 3-month average.
  // Revenue with no vertical keeps the company average.
  const buAvg = (v: Vertical) => (last3.length ? last3.reduce((s, p) => s + (v.buPeriods[p.id] ?? 0), 0) / last3.length : 0);
  const monthLE = (p: Period) => avgRev + verticals.reduce((s, v) => s + (v.le[p.period_label] !== undefined ? v.le[p.period_label] - buAvg(v) : 0), 0);
  const entered = futurePeriods.reduce((n, p) => n + verticals.filter((v) => v.le[p.period_label] !== undefined).length, 0);
  const futureRevLE = futurePeriods.reduce((s, p) => s + monthLE(p), 0);
  const futureExpLE = avgExp * futurePeriods.length;

  const fyRevenueLE = ytdActualRev + futureRevLE;
  const fyExpenseLE = ytdActualExp + futureExpLE;
  const fyEbitdaLE = fyRevenueLE - fyExpenseLE;

  // Per-account growth factor for LE
  const projectAccount = (byPeriod: Record<string, number>) => {
    if (!last3.length) return 0;
    const recent = last3.map((p) => byPeriod[p.id] ?? 0).filter((v) => v !== 0);
    return recent.length ? recent.reduce((s, v) => s + v, 0) / recent.length : 0;
  };

  const revenueAccounts = useMemo(
    () =>
      Object.entries(revenueByAccount)
        .map(([key, byPeriod]) => {
          const [code, name] = key.split("|");
          return { code, name, byPeriod };
        })
        .sort((a, b) => a.code!.localeCompare(b.code!)),
    [revenueByAccount]
  );

  // ─────────────────────────────────────────────────────────────────
  // Build chart data (Revenue vs AOP vs Prior Year)
  // ─────────────────────────────────────────────────────────────────
  const chartData = periods.map((p) => {
    const isFuture = p.end_date >= today;
    const actual = isFuture ? null : Math.round(periodRevenue(p.id) / 1e5);
    const le = isFuture ? Math.round(monthLE(p) / 1e5) : null;
    const aop = Math.round(periodAOP(p.id) / 1e5);
    return {
      month: p.period_label.split(" ")[0]!,
      actual,
      le,
      aop,
      isFuture,
    };
  });

  // ─────────────────────────────────────────────────────────────────
  // Build FY P&L LE vs AOP table data
  // ─────────────────────────────────────────────────────────────────
  const h1Periods = ytdPeriods.slice(0, Math.min(6, ytdPeriods.length));
  const h2Periods = [
    ...ytdPeriods.slice(Math.min(6, ytdPeriods.length)),
    ...futurePeriods,
  ];

  const sumOver = (table: Bucket, periodIds: string[]): number =>
    periodIds.reduce((s, pid) => {
      return s + Object.values(table).reduce((a, byP) => a + (byP[pid] ?? 0), 0);
    }, 0);

  const sumAccount = (byPeriod: Record<string, number>, periodIds: string[]): number =>
    periodIds.reduce((s, pid) => s + (byPeriod[pid] ?? 0), 0);

  const fyAOPRev = periods.reduce((s, p) => s + periodAOP(p.id), 0);
  // For expenses AOP, sum across expense codes
  const fyAOPExp = periods.reduce((s, p) => {
    return (
      s +
      Object.entries(aopByAccount)
        .filter(([code]) => code.startsWith("5"))
        .reduce((a, [, byP]) => a + (byP[p.id] ?? 0), 0)
    );
  }, 0);

  const totalH1Rev = sumOver(revenueByAccount, h1Periods.map((p) => p.id));
  const totalH2Rev_actual = sumOver(revenueByAccount, h2Periods.filter((p) => p.end_date < today).map((p) => p.id));
  const totalH2Rev_le = h2Periods.filter((p) => p.end_date >= today).reduce((s, p) => s + monthLE(p), 0);
  const totalH2Rev = totalH2Rev_actual + totalH2Rev_le;

  const totalH1Exp = sumOver(expenseByAccount, h1Periods.map((p) => p.id));
  const totalH2Exp_actual = sumOver(expenseByAccount, h2Periods.filter((p) => p.end_date < today).map((p) => p.id));
  const totalH2Exp_le = avgExp * h2Periods.filter((p) => p.end_date >= today).length;
  const totalH2Exp = totalH2Exp_actual + totalH2Exp_le;

  // Direct vs Overhead split (codes 5000-5099 + 5300 = direct)
  const isDirectCode = (code: string) => {
    const n = parseInt(code, 10);
    return (n >= 5000 && n <= 5099) || n === 5300;
  };

  // How much of the cost is direct, taken from the ledger so far.
  const costSoFar = ytdPeriods.reduce((s, p) => s + periodExpense(p.id), 0);
  const directSoFar = Object.entries(expenseByAccount).filter(([key]) => isDirectCode(key.split("|")[0]!)).reduce((s, [, byP]) => s + sumAccount(byP, ytdPeriods.map((p) => p.id)), 0);
  const directShare = costSoFar > 0 ? directSoFar / costSoFar : 0;

  const directH1 = Object.entries(expenseByAccount)
    .filter(([key]) => isDirectCode(key.split("|")[0]!))
    .reduce((s, [, byP]) => s + sumAccount(byP, h1Periods.map((p) => p.id)), 0);
  const directH2_actual = Object.entries(expenseByAccount)
    .filter(([key]) => isDirectCode(key.split("|")[0]!))
    .reduce(
      (s, [, byP]) => s + sumAccount(byP, h2Periods.filter((p) => p.end_date < today).map((p) => p.id)),
      0
    );
  const directH2_le = (avgExp * directShare) * h2Periods.filter((p) => p.end_date >= today).length;
  const directH2 = directH2_actual + directH2_le;

  const overheadH1 = totalH1Exp - directH1;
  const overheadH2 = totalH2Exp - directH2;

  const grossH1 = totalH1Rev - directH1;
  const grossH2 = totalH2Rev - directH2;
  const ebitdaH1 = grossH1 - overheadH1;
  const ebitdaH2 = grossH2 - overheadH2;
  const patH1 = ebitdaH1 > 0 ? ebitdaH1 * 0.75 : ebitdaH1;
  const patH2 = ebitdaH2 > 0 ? ebitdaH2 * 0.75 : ebitdaH2;

  const fyAOPDirect = Object.entries(aopByAccount).filter(([code]) => isDirectCode(code)).reduce((s, [, byP]) => s + sumAccount(byP, periods.map((p) => p.id)), 0);
  const fyAOPOverhead = fyAOPExp - fyAOPDirect;
  const fyAOPGross = fyAOPRev - fyAOPDirect;
  const fyAOPEbitda = fyAOPGross - fyAOPOverhead;
  const fyAOPpat = fyAOPEbitda > 0 ? fyAOPEbitda * 0.75 : fyAOPEbitda;

  const fyLines: any[] = [
    {
      label: "Total Revenue",
      h1Act: totalH1Rev,
      h2LE: totalH2Rev,
      aop: fyAOPRev,
      isTotal: true,
    },
    ...revenueAccounts.map((acc) => {
      const h1 = sumAccount(acc.byPeriod, h1Periods.map((p) => p.id));
      const h2_actual = sumAccount(
        acc.byPeriod,
        h2Periods.filter((p) => p.end_date < today).map((p) => p.id)
      );
      const h2_le = projectAccount(acc.byPeriod) * h2Periods.filter((p) => p.end_date >= today).length;
      const aop = (aopByAccount[acc.code!] ?? {});
      const aopFY = Object.values(aop).reduce((s, v) => s + v, 0);
      return {
        label: acc.name,
        h1Act: h1,
        h2LE: h2_actual + h2_le,
        aop: aopFY,
        isCost: false,
      };
    }),
    {
      label: "Direct Costs",
      h1Act: directH1,
      h2LE: directH2,
      aop: fyAOPDirect,
      isCost: true,
      isTotal: true,
    },
    {
      label: "Gross Profit",
      h1Act: grossH1,
      h2LE: grossH2,
      aop: fyAOPGross,
      isTotal: true,
    },
    {
      label: "Overheads",
      h1Act: overheadH1,
      h2LE: overheadH2,
      aop: fyAOPOverhead,
      isCost: true,
      isTotal: true,
    },
    {
      label: "EBITDA",
      h1Act: ebitdaH1,
      h2LE: ebitdaH2,
      aop: fyAOPEbitda,
      isTotal: true,
    },
    {
      label: "PAT",
      h1Act: patH1,
      h2LE: patH2,
      aop: fyAOPpat,
      isTotal: true,
    },
  ];

  // ─────────────────────────────────────────────────────────────────
  // Vertical LE Confidence rows
  // ─────────────────────────────────────────────────────────────────
  const verticalRows = verticals
    .map((v) => {
      // Compute LE Rev for this BU: actual YTD revenue + run-rate × remaining months
      const ytdActual = ytdPeriods.reduce((s, p) => s + (v.buPeriods[p.id] ?? 0), 0);
      const leRev = ytdActual + futurePeriods.reduce((t, p) => t + (v.le[p.period_label] ?? buAvg(v)), 0);
      return { bhName: v.bhName, leRev, aop: v.aop };
    })
    .filter((v) => v.leRev > 0 || v.aop > 0)
    .sort((a, b) => b.leRev - a.leRev);

  // ─────────────────────────────────────────────────────────────────
  // KPI tiles (existing top-of-page block)
  // ─────────────────────────────────────────────────────────────────
  const ytdAOPRev = ytdPeriods.reduce((s, p) => s + periodAOP(p.id), 0);
  const against = (v: number, aop: number) => {
    if (aop <= 0) return "No AOP to compare with";
    const d = ((v - aop) / aop) * 100;
    return <span className={`font-semibold ${d >= 0 ? "text-edgreen" : "text-edred"}`}>{d >= 0 ? "▲" : "▼"} {Math.abs(d).toFixed(1)}% vs AOP</span>;
  };
  const span = (ps: Period[]) => (ps.length ? `${ps[0].period_label} to ${ps.at(-1)!.period_label}` : "none");

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat big label="Full year revenue, estimate" value={formatCurrencyLakhs(fyRevenueLE, currency)} sub={against(fyRevenueLE, fyAOPRev)} />
        <Stat big label="Full year EBITDA, estimate" value={formatCurrencyLakhs(fyEbitdaLE, currency)} tone="green" sub={against(fyEbitdaLE, fyAOPEbitda)} />
        <Stat big label={`Actual, ${span(ytdPeriods)}`} value={formatCurrencyLakhs(ytdActualRev, currency)} tone="gold" sub={against(ytdActualRev, ytdAOPRev)} />
        <Stat big label={`Estimate, ${span(futurePeriods)}`} value={formatCurrencyLakhs(futureRevLE, currency)} tone="purple" sub={entered ? `${entered} vertical months entered by Business Heads, the rest is the 3-month average` : "Average of the last 3 months; no Business Head estimate has been entered"} />
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 px-2">
        <span className="text-[11px] uppercase tracking-[1.5px] font-bold text-ink-subtle">Legend:</span>
        <span className="flex items-center gap-1.5 text-[11.5px] text-ink-muted">
          <span className="w-2 h-2 rounded-full bg-navy" /> Actual
        </span>
        <span className="flex items-center gap-1.5 text-[11.5px] text-edgreen font-semibold">
          <span className="w-2 h-2 rounded-full bg-edgreen" /> Latest Estimate
        </span>
        <span className="flex items-center gap-1.5 text-[11.5px] text-edred font-semibold">
          <span className="w-3 h-px bg-edred border-t border-dashed border-edred" /> AOP
        </span>
      </div>

      {/* Monthly breakdown table */}
      <Card>
        <CardHeader
          title={`Revenue · ${periods[0]?.period_label ?? ""} → ${periods.at(-1)?.period_label ?? ""}`}
          tag={{ label: "Actual and Latest Estimate", tone: "green" }}
        />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th className="sticky left-0 bg-navy z-10" style={{ minWidth: 180 }}>METRIC</th>
                  {periods.map((p) => {
                    const isFuture = p.end_date >= today;
                    const isCurrent = p.id === currentPeriod?.id;
                    const short = p.period_label.split(" ")[0]?.toUpperCase() ?? "";
                    return (
                      <th
                        key={p.id}
                        className={
                          isCurrent
                            ? "r bg-navy-800 text-white"
                            : isFuture
                            ? "r bg-edgreen/15 text-white"
                            : "r"
                        }
                      >
                        {short}
                        {isCurrent && <span className="ml-1 text-[11px]">●</span>}
                        {isFuture && <span className="ml-1 text-[11px] font-normal opacity-70">Est.</span>}
                      </th>
                    );
                  })}
                  <th className="r bg-navy-800">FY TOTAL</th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-navy-50/40 font-bold">
                  <td className="sticky left-0 bg-navy-50 z-10 text-navy">TOTAL REVENUE</td>
                  {periods.map((p) => {
                    const isFuture = p.end_date >= today;
                    const value = isFuture ? monthLE(p) : periodRevenue(p.id);
                    return <Cell key={p.id} value={value} currency={currency} isLE={isFuture} bold />;
                  })}
                  <td className="r font-mono font-bold text-navy bg-navy-50">
                    {formatCurrencyLakhs(fyRevenueLE, currency)}
                  </td>
                </tr>
                {revenueAccounts.map((acc) => {
                  const fyTotal = periods.reduce((s, p) => {
                    const isFuture = p.end_date >= today;
                    return s + (isFuture ? projectAccount(acc.byPeriod) : (acc.byPeriod[p.id] ?? 0));
                  }, 0);
                  return (
                    <tr key={acc.code}>
                      <td className="sticky left-0 bg-card z-10 text-ink-muted">{acc.name}</td>
                      {periods.map((p) => {
                        const isFuture = p.end_date >= today;
                        const value = isFuture ? projectAccount(acc.byPeriod) : (acc.byPeriod[p.id] ?? 0);
                        return <Cell key={p.id} value={value} currency={currency} isLE={isFuture} />;
                      })}
                      <td className="r font-mono font-bold text-navy">
                        {formatCurrencyLakhs(fyTotal, currency)}
                      </td>
                    </tr>
                  );
                })}
                {revenueAccounts.length === 0 && (
                  <tr>
                    <td colSpan={periods.length + 2} className="text-center py-8 text-ink-subtle text-sm">
                      No revenue entries have been posted.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      {/* Chart: Revenue vs AOP vs Prior Year */}
      <LERevenueChart
        data={chartData}
        periodLabel={`${periods[0]?.period_label.split(" ")[0]} '${periods[0]?.period_label.split(" ")[1]?.slice(2)} – ${periods.at(-1)?.period_label.split(" ")[0]} '${periods.at(-1)?.period_label.split(" ")[1]?.slice(2)}`}
      />

      {/* Bottom row: FY P&L LE vs AOP + Vertical LE Confidence */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <FYPLLeCard
          lines={fyLines}
          fyLabel={`FY ${periods[0]?.period_label.split(" ")[1]?.slice(2)}-${(parseInt(periods.at(-1)?.period_label.split(" ")[1] ?? "26") % 100).toString().padStart(2, "0")}`}
        />
        <VerticalLEConfidence rows={verticalRows} />
      </div>
    </div>
  );
}

function Cell({
  value,
  currency,
  isLE,
  bold,
}: {
  value: number;
  currency: ReturnType<typeof useCurrency>;
  isLE: boolean;
  bold?: boolean;
}) {
  return (
    <td
      className={`r font-mono ${bold ? "font-bold" : ""} ${isLE ? "bg-edgreen/8 text-edgreen" : ""}`}
    >
      {compactLakhs(value, currency)}
      {isLE && <sup className="ml-0.5 text-[11px] font-normal opacity-70">Est.</sup>}
    </td>
  );
}

