"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead } from "@/lib/pl/head-structure";
import { planSource, planYears, scopedValues, type CostOverride, type Dataset } from "@/lib/pl/head-data";
import { MONTHLY, monthColumns, type HeadCol } from "@/lib/pl/head-render";
import { frozenNote } from "@/lib/pl/month-cost";
import { scopeIds, scopeName } from "@/lib/scope";
import { useGroupings } from "@/components/shell/org-context";

type BU = { id: string; code: string; name: string; company_id?: string | null };

/**
 * Management P&L (Monthly): the contribution-margin head structure over the twelve
 * months of the AOP, the actual, or the Latest Estimate. A company or vertical can
 * be selected.
 */
export default function MomHeadClient({
  bus,
  companies = [],
  cost,
}: {
  bus: BU[];
  companies?: FilterCompany[];
  cost?: CostOverride;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);
  const [vertical, setVertical] = useState<string>("");
  const [company, setCompany] = useState<string>("");
  const [dataset, setDataset] = useState<Dataset>("aop_plan");

  const groupings = useGroupings(), scopeLabel = scopeName(bus, companies, company, vertical, groupings), choices = MONTHLY(cost), title = choices.find((c) => c.id === dataset)!.label;

  const columns = useMemo<HeadCol[]>(() => {
    const ids = scopeIds(bus, company, vertical, groupings);
    return monthColumns((idx) => computeHead(scopedValues(dataset, idx, cost, ids)), cost, dataset);
  }, [bus, company, vertical, groupings, cost, dataset]);

  return (
    <div className="space-y-4">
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
        <select aria-label="Figures" value={dataset} onChange={(e) => setDataset(e.target.value as Dataset)} className="rounded-lg border border-[var(--border)] bg-card px-3 py-2 text-[12.5px] font-semibold text-ink">
          {choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <div className="flex-1" />
        <HeadExportBar title={`Management P&L (Monthly) — ${scopeLabel} — ${title}`} exportKind="mom" exportOf={dataset} containerRef={tableRef} />
      </div>

      <Card>
        <CardBody className="py-3 px-5 flex items-center gap-3 flex-wrap">
          <h3 className="font-serif text-[17px] font-semibold text-ink">{title} by month</h3>
          <div className="flex-1" />
          <span className="pill pill-plain">Contribution margin structure</span>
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
        {dataset === "aop_plan" ? `${planSource(cost)}. Renewals fall in the months each client's policies began, and the rest follows the months of the ${planYears(cost).basis} AOP. ` : dataset === "mis_actual" ? "As posted to the ledger. The year to date counts the months that have ended and are posted; a dash means nothing is posted yet. " : dataset === "mis_le" ? "Posted months are actual, and the rest are the Business Head's own estimate or the AOP at the achievement so far. " : ""}
        {(dataset === "mis_actual" || dataset === "mis_le") && `${frozenNote(cost?.books)} `}
        Select a company or a vertical to view its P&amp;L. Refer to{" "}
        <a href="/aop-management-pl" className="text-navy font-semibold hover:underline not-italic">Management P&amp;L (Yearly)</a>{" "}
        for the annual AOP view.
      </div>
    </div>
  );
}
