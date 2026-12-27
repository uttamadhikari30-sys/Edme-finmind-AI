"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, planIsEstimate, PLAN_GROWTH, ALL_MONTHS, type CostOverride } from "@/lib/pl/head-data";
import { aopColumns } from "@/lib/pl/head-render";
import { beforeAndAfter, type PaperImpact } from "@/lib/pl/paper";
import { firstView, NO_PAPER, PlViewSelect } from "@/components/aop/pl-view";

type BU = { id: string; code: string; name: string; company_id?: string | null };

/**
 * The AOP management ("created") P&L — FY2027-28 operating plan in Edme's
 * contribution-margin head structure, against this year's Latest Estimate & AOP. A
 * platform (company) and a vertical can be selected to see that slice; the
 * export follows the selection.
 */
export default function AopHeadPLClient({
  planFy,
  basisFy,
  bus,
  companies = [],
  cost,
  impact = {},
}: {
  planFy: string;
  basisFy: string;
  bus: BU[];
  companies?: FilterCompany[];
  cost?: CostOverride;
  /** What the consultation paper does to each vertical, from AOP Builder. */
  impact?: PaperImpact;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);
  const [vertical, setVertical] = useState<string>("");
  const [company, setCompany] = useState<string>("");

  const verticalName = vertical ? bus.find((b) => b.id === vertical)?.name ?? "" : "";
  const scopeLabel = verticalName || "Edme Platform";

  const scaled = (ds: "mis_le" | "mis_aop") =>
    computeHead(scopedValues(ds, ALL_MONTHS, cost, vertical ? [vertical] : undefined));

  const total = Object.entries(impact).reduce((t, [id, d]) => t + (!vertical || id === vertical ? d.fresh + d.renewal : 0), 0);
  const [view, setView] = useState(firstView(total));

  const { plan, basis, columns } = useMemo(() => {
    const sides = beforeAndAfter(scopedValues("aop_plan", ALL_MONTHS, cost, vertical ? [vertical] : undefined), impact, cost?.books, vertical ? [vertical] : undefined);
    const before = computeHead(sides.before), after = computeHead(sides.after), plan = view === "paper" ? after : before;
    const basis = scaled("mis_le");
    const basisAop = scaled("mis_aop");
    const columns = aopColumns({ before, after, basis, basisAop }, view === "paper", planFy, basisFy);
    return { plan, basis, columns };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vertical, planFy, basisFy, cost, impact, view]);

  const kpis = [
    { label: "Plan Revenue", value: plan.REV_TOTAL, delta: growth(plan.REV_TOTAL, basis.REV_TOTAL) },
    { label: "Normalised EBITDA", value: plan.EBITDA, delta: growth(plan.EBITDA, basis.EBITDA) },
    { label: "EBITDA Margin", pct: plan.EBITDA_PCT, pp: plan.EBITDA_PCT - basis.EBITDA_PCT },
    { label: "Net Revenue", value: plan.NET_REV, delta: growth(plan.NET_REV, basis.NET_REV) },
  ];

  return (
    <div className="space-y-4">
      {/* Platform / vertical selector + export */}
      <div className="flex items-center gap-3 flex-wrap">
        <CompanyVerticalFilter
          companies={companies}
          verticals={bus}
          value={vertical}
          company={company}
          onChange={setVertical}
          onCompanyChange={setCompany}
          consolidatedLabel="Edme Platform"
          compact
        />
        <PlViewSelect value={view} onChange={setView} />
        <div className="flex-1" />
        <HeadExportBar
          title={`AOP P&L (Management) — ${planFy}`}
          exportKind="aop"
          exportView={view}
          containerRef={tableRef}
        />
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <Card key={k.label}>
            <CardBody className="py-3 px-4">
              <div className="text-[11px] uppercase tracking-[1.5px] text-ink-subtle font-bold">{k.label}</div>
              <div className="font-mono text-[20px] font-bold text-navy mt-1">
                {k.pct != null ? `${k.pct.toFixed(1)}%` : formatCurrencyLakhs(k.value ?? 0, currency)}
              </div>
              <div className={`text-[11px] font-semibold mt-0.5 ${(k.delta ?? k.pp ?? 0) >= 0 ? "text-edgreen" : "text-edred"}`}>
                {k.pct != null
                  ? `${(k.pp ?? 0) >= 0 ? "+" : ""}${(k.pp ?? 0).toFixed(1)} pp vs ${basisFy}`
                  : `${(k.delta ?? 0) >= 0 ? "+" : ""}${(k.delta ?? 0).toFixed(1)}% vs ${basisFy}`}
              </div>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardBody className="py-3 px-5 flex items-center gap-3 flex-wrap">
          <h3 className="font-serif text-[16px] font-bold text-navy">{planFy} · Annual Operating Plan</h3>
          <div className="flex-1" />
          <span className="pill pill-green">Management P&amp;L · CM structure</span>
          <span className="text-[11px] text-ink-subtle">{scopeLabel}</span>
        </CardBody>
      </Card>

      <div ref={tableRef}>
        <Card>
          <CardBody className="p-0">
            <PLHeadStatement columns={columns} currency={currency} />
          </CardBody>
        </Card>
      </div>

      <div className="text-[11px] text-ink-subtle italic px-2">
        Numbers are in {currency.code}.{" "}
        {view === "paper" && (total ? "The Consultation Paper Impact is the change in committed brokerage entered by the verticals in AOP Builder. " : `${NO_PAPER} `)}
        {planIsEstimate(cost) && `Until the ${planFy} AOP is approved, the plan is the ${basisFy} Latest Estimate plus ${Math.round((PLAN_GROWTH - 1) * 100)}%, with any cost heads set in Cost Control. `}
        The Latest Estimate is actual to date, with the remaining months at the achievement so far. Select a vertical to view its AOP. The statutory{" "}
        <a href="/aop-pl" className="text-navy font-semibold hover:underline not-italic">AOP Financials</a>{" "}
        (Companies-Act P&amp;L, Balance Sheet &amp; Cash Flow) are generated separately and are unchanged.
      </div>
    </div>
  );
}

function growth(a: number, b: number): number {
  return b !== 0 ? ((a - b) / Math.abs(b)) * 100 : 0;
}
