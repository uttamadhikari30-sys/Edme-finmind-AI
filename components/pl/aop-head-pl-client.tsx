"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Stat, { Stats } from "@/components/ui/stat";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead } from "@/lib/pl/head-structure";
import { booksOf, scopedValues, planIsEstimate, ALL_MONTHS, type CostOverride } from "@/lib/pl/head-data";
import { aopColumns } from "@/lib/pl/head-render";
import { beforeAndAfter, type PaperImpact } from "@/lib/pl/paper";
import { firstView, NO_PAPER, PlViewSelect } from "@/components/aop/pl-view";
import { scopeIds, scopeName } from "@/lib/scope";
import { useGroupings } from "@/components/shell/org-context";

type BU = { id: string; code: string; name: string; company_id?: string | null };

/**
 * The AOP management ("created") P&L — the operating plan of the AOP in hand in Edme's
 * contribution-margin head structure, against the Latest Estimate & AOP of the year
 * before. A company and a vertical can be selected to see that slice.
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

  const groupings = useGroupings(), scopeLabel = scopeName(bus, companies, company, vertical, groupings);
  const ids = useMemo(() => scopeIds(bus, company, vertical, groupings), [bus, company, vertical, groupings]);

  const scaled = (ds: "mis_le" | "mis_aop") => computeHead(scopedValues(ds, ALL_MONTHS, cost, ids));

  const total = Object.entries(impact).reduce((t, [id, d]) => t + (!ids || ids.includes(id) ? d.fresh + d.renewal : 0), 0);
  const [view, setView] = useState(firstView(total));

  const { plan, basis, columns } = useMemo(() => {
    const sides = beforeAndAfter(scopedValues("aop_plan", ALL_MONTHS, cost, ids), impact, booksOf("aop_plan", cost), ids);
    const before = computeHead(sides.before), after = computeHead(sides.after), plan = view === "paper" ? after : before;
    const basis = scaled("mis_le");
    const basisAop = scaled("mis_aop");
    const columns = aopColumns({ before, after, basis, basisAop }, view === "paper", planFy, basisFy);
    return { plan, basis, columns };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, planFy, basisFy, cost, impact, view]);

  const kpis = [
    { label: "AOP Revenue", value: plan.REV_TOTAL, delta: growth(plan.REV_TOTAL, basis.REV_TOTAL) },
    { label: "Normalised EBITDA", value: plan.EBITDA, delta: growth(plan.EBITDA, basis.EBITDA) },
    { label: "EBITDA Margin", pct: plan.EBITDA_PCT, pp: basis.REV_TOTAL > 0 ? plan.EBITDA_PCT - basis.EBITDA_PCT : null },
    { label: "Net Revenue", value: plan.NET_FEES, delta: growth(plan.NET_FEES, basis.NET_FEES) },
  ];

  return (
    <div className="space-y-4">
      {/* Platform / vertical selector + export */}
      <div className="flex flex-wrap items-center gap-2">
        <CompanyVerticalFilter
          companies={companies}
          verticals={bus}
          value={vertical}
          company={company}
          onChange={setVertical}
          onCompanyChange={setCompany}
        />
        <PlViewSelect value={view} onChange={setView} />
        <div className="flex-1" />
        <HeadExportBar
          title={`AOP P&L (Yearly) — ${scopeLabel} — ${planFy}`}
          exportKind="aop"
          exportView={view}
          company={company}
          vertical={vertical}
          containerRef={tableRef}
        />
      </div>

      <Stats>
        {kpis.map((k) => (
          <Stat key={k.label} label={k.label} value={k.pct != null ? `${k.pct.toFixed(1)}%` : formatCurrencyLakhs(k.value ?? 0, currency)}
            sub={(k.delta ?? k.pp) == null ? `No ${basisFy} figures to compare with` : <span className={`font-medium ${(k.delta ?? k.pp)! >= 0 ? "text-edgreen" : "text-edred"}`}>
              {`${(k.delta ?? k.pp)! >= 0 ? "+" : ""}${(k.delta ?? k.pp)!.toFixed(1)}${k.pct != null ? " points" : "%"} vs ${basisFy}`}
            </span>} />
        ))}
      </Stats>

      <div ref={tableRef}>
        <Card>
          <CardHeader title={`Annual Operating Plan ${planFy}, ${scopeLabel}`} right={<span className="text-[12.5px] text-ink-subtle">Contribution margin structure</span>} />
          <CardBody className="p-0">
            <PLHeadStatement columns={columns} currency={currency} />
          </CardBody>
        </Card>
      </div>

      <div className="px-1 text-[12.5px] text-ink-subtle">
        Numbers are in {currency.code}.{" "}
        {view === "paper" && (total ? "The Consultation Paper Impact is the change in committed brokerage entered by the verticals in AOP Builder. " : `${NO_PAPER} `)}
        {planIsEstimate(cost) && `Until the ${planFy} AOP is approved, Expense Heads set in the Rule Engine take the place of an estimate. `}
        The Latest Estimate is actual to date, with the remaining months at the Business Head&apos;s own estimate or at the achievement so far. Select a company or a vertical to view its AOP. The statutory format is on{" "}
        <a href="/aop-pl" className="text-navy font-semibold hover:underline not-italic">Financials as per Companies Act</a>.
      </div>
    </div>
  );
}

/** null when there is nothing to compare with, as for a new vertical. */
function growth(a: number, b: number): number | null {
  return b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null;
}
