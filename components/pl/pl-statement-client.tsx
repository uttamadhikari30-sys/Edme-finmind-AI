"use client";

import { useMemo, useRef, useState } from "react";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import { useCurrency } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, ALL_MONTHS, closedMonths, latestMonth, monthsLabel, standing, type Dataset, type CostOverride } from "@/lib/pl/head-data";
import { hasPrior, priorColumns, type HeadCol } from "@/lib/pl/head-render";
import { frozenNote } from "@/lib/pl/month-cost";
import { PLATFORM, scopeIds, scopeName } from "@/lib/scope";
import { useGroupings, useTeamName } from "@/components/shell/org-context";

type BU = { id: string; code: string; name: string; company_id?: string | null };
type Scope = "ftm" | "ytd" | "fy";

/**
 * MIS P&L — Edme's insurance-broker contribution-margin P&L Head, in one view:
 * Premium & yield, New / Renewal / Consultancy / Business Sourced revenue,
 * Front- & Mid-office direct cost (payroll + non-payroll), CM1 / CM2, allocated
 * Common Cost, Normalised & Revised EBITDA — Actual vs AOP with variance.
 * The figures are those of the ledger and the AOP; a vertical shows what was booked to it, and from the
 * department sheets what Finance has frozen for it.
 */
export default function PLStatementClient({
  bus,
  companies = [],
  lockedBuId = null,
  cost,
}: {
  bus: BU[];
  companies?: FilterCompany[];
  lockedBuId?: string | null;
  cost?: CostOverride;
}) {
  const currency = useCurrency();
  const ftm = latestMonth(cost), ytd = closedMonths(cost), fy = cost?.books?.fy ?? "", posted = !!cost?.books?.done;

  // Until the first month of the year is posted, only the full year has something to show.
  const [scope, setScope] = useState<Scope>(posted ? "ftm" : "fy");
  const [vertical, setVertical] = useState<string>(lockedBuId ?? "");
  const [company, setCompany] = useState<string>("");
  const tableRef = useRef<HTMLDivElement>(null);

  const groupings = useGroupings(), team = useTeamName(), effectiveVertical = lockedBuId ?? vertical, who = scopeName(bus, companies, company, effectiveVertical, groupings, team);

  const { columns, main, aop, insight } = useMemo(() => {
    const ids = scopeIds(bus, company, effectiveVertical, groupings), of = (ds: Dataset, idx: number[]) => computeHead(scopedValues(ds, idx, cost, ids));
    const idx = scope === "ftm" ? ftm : scope === "ytd" ? ytd : ALL_MONTHS;
    const aop = of("mis_aop", idx), py = of("mis_py", idx), le = of("mis_le", ALL_MONTHS), aopFY = of("mis_aop", ALL_MONTHS);
    // A part-year actual is never set against a full year: the full year compares the Latest Estimate.
    const main = scope === "fy" ? le : of("mis_actual", idx);
    const compare: HeadCol[] = [
      { type: "value", key: "aop", label: "AOP", vals: aop, mark: "aop" },
      { type: "varAmt", key: "var", label: "Variance", a: main, b: aop },
      { type: "varPct", key: "varpct", label: "Variance %", a: main, b: aop },
      ...(hasPrior(cost) ? priorColumns(main, py) : []),
    ];
    const columns: HeadCol[] = scope === "fy"
      ? [{ type: "value", key: "actual", label: `Actual ${monthsLabel(cost, ytd)}`, vals: of("mis_actual", ytd), mark: "act" }, { type: "value", key: "le", label: "Latest Estimate", vals: le }, ...compare]
      : [{ type: "value", key: "actual", label: "Actual", vals: main, mark: "act" }, ...compare, { type: "value", key: "le", label: "Latest Estimate (FY)", vals: le }, { type: "varPct", key: "leaop", label: "Estimate vs AOP %", a: le, b: aopFY }];
    const inCr = (ds: Dataset) => { const h = of(ds, ytd), cr = (x: number) => +(x / 1e7).toFixed(2); return { revenue: cr(h.REV_TOTAL), distribution_fees: cr(h.FEES), net_revenue: cr(h.NET_FEES), front_office: cr(h.FO_TOTAL), mid_office: cr(h.MO_TOTAL), common: cr(h.CC_TOTAL), ebitda: cr(h.EBITDA) }; };
    return { columns, main, aop, /** The year to date, for the insights below. */ insight: { actual_cr: inCr("mis_actual"), aop_cr: inCr("mis_aop") } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, company, effectiveVertical, cost]);

  const scopeLabel = scope === "ftm" ? `${monthsLabel(cost, ftm)} · For the Month (FTM)` : scope === "ytd" ? `YTD · ${monthsLabel(cost, ytd)}` : `Full Year · ${fy}`;
  const aboveAOP = main.REV_TOTAL >= aop.REV_TOTAL, state = posted && scope !== "fy" ? standing(cost, scope === "ftm" ? ftm : ytd) : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Choice<Scope> label="Period" value={scope} onChange={setScope} options={[{ id: "ftm", label: `FTM, ${monthsLabel(cost, ftm)}` }, { id: "ytd", label: `YTD, ${monthsLabel(cost, ytd)}` }, { id: "fy", label: `Full Year, ${fy}` }]} />
        {!lockedBuId && (
          <CompanyVerticalFilter
            companies={companies}
            verticals={bus}
            value={vertical}
            company={company}
            onChange={setVertical}
            onCompanyChange={setCompany}
          />
        )}

        <div className="flex-1" />
        <HeadExportBar
          title={`P&L Statement — ${who} — ${scopeLabel}`}
          exportKind="mis"
          exportScope={scope}
          company={company}
          vertical={effectiveVertical}
          containerRef={tableRef}
        />
      </div>

      <div ref={tableRef}>
        <Card>
          <CardHeader title={`${who}, ${scopeLabel}`} right={<>
            {!posted && <span className="text-[13px] text-ink-muted">No month of {fy} has been posted yet</span>}
            {posted && aop.REV_TOTAL > 0 && <span className={`text-[13px] font-medium ${aboveAOP ? "text-edgreen" : "text-edred"}`}>{aboveAOP ? "Revenue at or above AOP" : "Revenue below AOP"}</span>}
            {state && <span className={`pill ${state === "Final" ? "pill-green" : "pill-plain"}`} title={state === "Final" ? "These months are signed off and closed" : "These months are not closed yet, so the figures can still change"}>{state}</span>}
          </>} />
          <CardBody className="p-0">
            <PLHeadStatement columns={columns} currency={currency} />
          </CardBody>
        </Card>
      </div>

      <div className="px-1 text-[12.5px] text-ink-subtle">
        Numbers are in {currency.code}. Revenue, cost and AOP are from the ledger and the approved AOP, the same as the
        dashboard. New and Renewal follow the policy register; payroll, travel and other cost are split between the heads
        by the Expense Heads of the Rule Engine. {frozenNote(cost?.books)} A dash means nothing is recorded.
        {!lockedBuId && ` Select ${team ? "" : "a company or "}a vertical to view its P&L.`}
      </div>

      <AIInsightsCard page="pl" density="wide" context={{ org: PLATFORM, scope: who, period: monthsLabel(cost, ytd), ...insight, note: "Suggest which cost lines and accounts to investigate, and where cost differs most from the AOP." }} />
    </div>
  );
}
