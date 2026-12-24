"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, fyMonthIndex, type Dataset, type CostOverride } from "@/lib/pl/head-data";
import type { HeadCol } from "@/lib/pl/head-render";
import { istDate } from "@/lib/dept-costs/timeline";

type Period = { id: string; period_label: string; start_date: string; end_date: string; status: string };
type BU = { id: string; code: string; name: string; company_id?: string | null };
type Scope = "ftm" | "ytd" | "fy";

/**
 * MIS P&L — Edme's insurance-broker contribution-margin P&L Head, in one view:
 * Premium & yield, New / Renewal / Consultancy / Business Sourced revenue,
 * Front- & Mid-office direct cost (payroll + non-payroll), CM1 / CM2, allocated
 * Common Cost, Normalised & Revised EBITDA — Actual vs AOP with variance.
 * A vertical can be selected to see its slice (share of the company figures).
 */
export default function PLStatementClient({
  periods,
  bus,
  companies = [],
  buShares = {},
  lockedBuId = null,
  cost,
}: {
  periods: Period[];
  accounts?: unknown;
  bus: BU[];
  companies?: FilterCompany[];
  actualByAccount?: unknown;
  budgetByAccount?: unknown;
  canSeeHead?: boolean;
  buShares?: Record<string, number>;
  lockedBuId?: string | null;
  cost?: CostOverride;
}) {
  const currency = useCurrency();
  const today = istDate();
  const currentPeriod = periods.find((p) => p.start_date <= today && p.end_date >= today);
  const ytdPeriods = periods.filter((p) => p.end_date <= today);

  const [scope, setScope] = useState<Scope>("ftm");
  const [vertical, setVertical] = useState<string>(lockedBuId ?? "");
  const [company, setCompany] = useState<string>("");
  const tableRef = useRef<HTMLDivElement>(null);

  const effectiveVertical = lockedBuId ?? vertical;
  const share = effectiveVertical ? buShares[effectiveVertical] ?? 0 : 1;
  const verticalName = effectiveVertical ? bus.find((b) => b.id === effectiveVertical)?.name ?? "" : "";

  const allMonths = useMemo(() => Array.from({ length: 12 }, (_, i) => i), []);
  const headMonthIdxs = useMemo(() => {
    const cur = fyMonthIndex(new Date());
    if (scope === "ftm") return [cur];
    if (scope === "ytd") return cur > 0 ? Array.from({ length: cur }, (_, i) => i) : [0];
    return allMonths;
  }, [scope, allMonths]);

  const scaled = (ds: Dataset, idxs: number[]) => computeHead(scopedValues(ds, idxs, cost, share, effectiveVertical ? [effectiveVertical] : undefined));

  const columns = useMemo<HeadCol[]>(() => {
    const headActual = scaled("mis_actual", headMonthIdxs);
    const headAop = scaled("mis_aop", headMonthIdxs);
    const headPY = scaled("mis_py", headMonthIdxs);
    const headLE = scaled("mis_le", allMonths); // LE is always the full-year estimate
    const headAopFY = scaled("mis_aop", allMonths); // full-year AOP for LE vs AOP
    return [
      { type: "value", key: "actual", label: "Actual", vals: headActual },
      { type: "value", key: "aop", label: "AOP", vals: headAop },
      { type: "varAmt", key: "var", label: "Var ₹", a: headActual, b: headAop },
      { type: "varPct", key: "varpct", label: "Var %", a: headActual, b: headAop },
      { type: "value", key: "py", label: "Prior Year", vals: headPY },
      { type: "varPct", key: "yoy", label: "YoY %", a: headActual, b: headPY },
      { type: "value", key: "le", label: "LE (FY)", vals: headLE },
      { type: "varPct", key: "leaop", label: "LE vs AOP %", a: headLE, b: headAopFY },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headMonthIdxs, allMonths, share]);

  const headActual = columns[0].type === "value" ? columns[0].vals : {};
  const headAop = columns[1].type === "value" ? columns[1].vals : {};

  const scopeLabel =
    scope === "ftm"
      ? `${currentPeriod?.period_label ?? "—"} · For the Month (FTM)`
      : scope === "ytd"
      ? `YTD · ${ytdPeriods[0]?.period_label} → ${ytdPeriods.at(-1)?.period_label}`
      : `Full Year · ${periods[0]?.period_label} → ${periods.at(-1)?.period_label}`;

  const aboveAOP = headActual.REV_TOTAL >= headAop.REV_TOTAL;

  return (
    <div className="space-y-4">
      {/* Period scope toggle + Vertical selector + Export */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex gap-2">
          {(
            [
              { id: "ftm", label: "FTM", sub: currentPeriod?.period_label ?? "—" },
              {
                id: "ytd",
                label: "YTD",
                sub: `${ytdPeriods[0]?.period_label.split(" ")[0] ?? "Apr"}–${
                  ytdPeriods.at(-1)?.period_label.split(" ")[0] ?? "Nov"
                } ${ytdPeriods.at(-1)?.period_label.split(" ")[1] ?? ""}`,
              },
              {
                id: "fy",
                label: "Full Year",
                sub: `FY ${periods[0]?.period_label.split(" ")[1]?.slice(2) ?? ""}-${(
                  parseInt(periods.at(-1)?.period_label.split(" ")[1] ?? "27") % 100
                )
                  .toString()
                  .padStart(2, "0")}`,
              },
            ] as { id: Scope; label: string; sub: string }[]
          ).map((s) => (
            <button
              key={s.id}
              onClick={() => setScope(s.id)}
              className={`px-5 py-3 rounded-xl border-2 transition text-left ${
                scope === s.id ? "border-navy bg-card shadow-soft" : "border-[var(--border)] bg-card hover:border-navy/40"
              }`}
            >
              <div className={`text-[14px] font-bold ${scope === s.id ? "text-navy" : "text-ink"}`}>{s.label}</div>
              <div className="text-[11px] text-ink-subtle font-mono mt-0.5">{s.sub}</div>
            </button>
          ))}
        </div>

        <div className="flex-1" />

        {!lockedBuId && (
          <CompanyVerticalFilter
            companies={companies}
            verticals={bus}
            value={vertical}
            company={company}
            onChange={setVertical}
            onCompanyChange={setCompany}
            consolidatedLabel="Consolidated"
            compact
          />
        )}

        <HeadExportBar
          title={`P&L Statement — ${scopeLabel}`}
          exportKind="mis"
          exportScope={scope}
          containerRef={tableRef}
        />
      </div>

      {/* Header strip */}
      <Card>
        <CardBody className="py-3 px-5 flex items-center gap-3 flex-wrap">
          <h3 className="font-serif text-[16px] font-bold text-navy">{scopeLabel}</h3>
          <div className="flex-1" />
          <span className={`pill ${aboveAOP ? "pill-green" : "pill-red"}`}>{aboveAOP ? "✓ Above AOP" : "Below AOP"}</span>
          <span className="text-[11px] text-ink-subtle">
            {verticalName ? `${verticalName} · ` : "Company · "}
            {currentPeriod?.period_label ?? ""}
          </span>
        </CardBody>
      </Card>

      {/* Statement */}
      <div ref={tableRef}>
        <Card>
          <CardBody className="p-0">
            <PLHeadStatement columns={columns} currency={currency} />
          </CardBody>
        </Card>
      </div>

      <div className="text-[11px] text-ink-subtle italic px-2">
        Numbers are in {currency.code}. The P&amp;L follows Edme&apos;s contribution-margin head structure — Premium &amp;
        yield, New / Renewal / Consultancy revenue, Front- &amp; Mid-office direct cost split into payroll and non-payroll,
        CM1 / CM2, allocated Common Cost and Normalised &amp; Revised EBITDA.
        {!lockedBuId && " Select a vertical to see its slice of the company P&L."}
      </div>
    </div>
  );
}
