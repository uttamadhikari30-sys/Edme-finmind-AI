"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, type CostOverride } from "@/lib/pl/head-data";
import { monthColumns, type HeadCol } from "@/lib/pl/head-render";

type BU = { id: string; code: string; name: string; company_id?: string | null };

/**
 * Management P&L — month-on-month: the contribution-margin head structure shown
 * across the 12 fiscal months as posted to the ledger, with the year to date.
 * A platform or vertical can be selected.
 */
export default function MomHeadClient({
  fyLabel,
  bus,
  companies = [],
  cost,
}: {
  fyLabel: string;
  bus: BU[];
  companies?: FilterCompany[];
  cost?: CostOverride;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);
  const [vertical, setVertical] = useState<string>("");
  const [company, setCompany] = useState<string>("");

  const verticalName = vertical ? bus.find((b) => b.id === vertical)?.name ?? "" : "";
  const scopeLabel = verticalName || "Edme Platform";

  const columns = useMemo<HeadCol[]>(() => monthColumns((idx) => computeHead(scopedValues("mis_actual", idx, cost, vertical ? [vertical] : undefined)), cost), [vertical, cost]);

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
        <div className="flex-1" />
        <HeadExportBar title={`Management P&L (MOM) — ${fyLabel}`} exportKind="mom" containerRef={tableRef} />
      </div>

      <Card>
        <CardBody className="py-3 px-5 flex items-center gap-3 flex-wrap">
          <h3 className="font-serif text-[16px] font-bold text-navy">{fyLabel} · Month-on-Month</h3>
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
        Numbers are in {currency.code}, as posted to the ledger. The year to date counts the months that have ended; a dash
        means nothing is posted yet. Select a vertical to view its P&amp;L. Refer to{" "}
        <a href="/aop-management-pl" className="text-navy font-semibold hover:underline not-italic">Management P&amp;L (Yearly)</a>{" "}
        for the annual AOP view.
      </div>
    </div>
  );
}
