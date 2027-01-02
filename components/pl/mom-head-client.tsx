"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Pick from "@/components/ui/pick";
import { useCurrency } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead } from "@/lib/pl/head-structure";
import { booksOf, planSource, planYears, scopedValues, type CostOverride, type Dataset } from "@/lib/pl/head-data";
import { MONTHLY, monthColumns, type HeadCol } from "@/lib/pl/head-render";
import { monthNote } from "@/lib/aop/months";
import { frozenNote } from "@/lib/pl/month-cost";
import { scopeIds, scopeName } from "@/lib/scope";
import { useGroupings } from "@/components/shell/org-context";

type BU = { id: string; code: string; name: string; company_id?: string | null };

/**
 * AOP P&L (Monthly): the contribution-margin head structure over the twelve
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
      <div className="flex flex-wrap items-center gap-2">
        <CompanyVerticalFilter
          companies={companies}
          verticals={bus}
          value={vertical}
          company={company}
          onChange={setVertical}
          onCompanyChange={setCompany}
        />
        <Pick label="Figures" value={dataset} onChange={(v) => setDataset(v as Dataset)}>{choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Pick>
        <div className="flex-1" />
        <HeadExportBar title={`AOP P&L (Monthly) — ${scopeLabel} — ${title}`} exportKind="mom" exportOf={dataset} company={company} vertical={vertical} containerRef={tableRef} />
      </div>

      <div ref={tableRef}>
        <Card>
          <CardHeader title={`${title} by month, ${scopeLabel}`} right={<span className="text-[12.5px] text-ink-subtle">Contribution margin structure</span>} />
          <CardBody className="p-0">
            <PLHeadStatement columns={columns} currency={currency} />
          </CardBody>
        </Card>
      </div>

      <div className="px-1 text-[12.5px] text-ink-subtle">
        Numbers are in {currency.code}.{" "}
        {dataset === "aop_plan" ? `${planSource(cost)}. ${monthNote(planYears(cost).basis, booksOf("aop_plan", cost)?.split)} ` : dataset === "mis_actual" ? "As posted to the ledger. The year to date counts the months that have ended and are posted; a dash means nothing is posted yet. " : dataset === "mis_le" ? "Posted months are actual, and the rest are the Business Head's own estimate or the AOP at the achievement so far. " : ""}
        {(dataset === "mis_actual" || dataset === "mis_le") && `${frozenNote(cost?.books)} `}
        Select a company or a vertical to view its P&amp;L. Refer to{" "}
        <a href="/aop-management-pl" className="text-navy font-semibold hover:underline not-italic">AOP P&amp;L (Yearly)</a>{" "}
        for the annual AOP view.
      </div>
    </div>
  );
}
