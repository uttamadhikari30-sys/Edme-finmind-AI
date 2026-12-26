"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, type CostOverride } from "@/lib/pl/head-data";
import type { HeadCol } from "@/lib/pl/head-render";

type BU = { id: string; code: string; name: string; company_id?: string | null };

const MON = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

/**
 * Management P&L — month-on-month: the contribution-margin head structure shown
 * across all 12 fiscal months (Apr→Mar) plus a full-year total, from actuals.
 * A platform/vertical can be selected; the figures rescale to that slice.
 */
export default function MomHeadClient({
  fyLabel,
  fyStart,
  bus,
  companies = [],
  buShares = {},
  cost,
}: {
  fyLabel: string;
  fyStart: number;
  bus: BU[];
  companies?: FilterCompany[];
  buShares?: Record<string, number>;
  cost?: CostOverride;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);
  const [vertical, setVertical] = useState<string>("");
  const [company, setCompany] = useState<string>("");

  const share = vertical ? buShares[vertical] ?? 0 : 1;
  const verticalName = vertical ? bus.find((b) => b.id === vertical)?.name ?? "" : "";
  const scopeLabel = verticalName || "Edme Platform";
  const allMonths = useMemo(() => Array.from({ length: 12 }, (_, i) => i), []);

  const columns = useMemo<HeadCol[]>(() => {
    const monthCols: HeadCol[] = allMonths.map((m) => {
      const yr = m <= 8 ? fyStart : fyStart + 1;
      return {
        type: "value",
        key: `m${m}`,
        label: `${MON[m]} ${String(yr).slice(2)}`,
        vals: computeHead(scopedValues("mis_actual", [m], cost, share, vertical ? [vertical] : undefined)),
      };
    });
    const fy: HeadCol = {
      type: "value",
      key: "fy",
      label: "FY Total",
      vals: computeHead(scopedValues("mis_actual", allMonths, cost, share, vertical ? [vertical] : undefined)),
    };
    return [...monthCols, fy];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share, vertical, fyStart, allMonths, cost]);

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
        Numbers are in {currency.code}. The management P&amp;L across all 12 fiscal months (Apr→Mar) in Edme&apos;s
        contribution-margin structure. Select a vertical to view its P&amp;L. Refer to{" "}
        <a href="/aop-management-pl" className="text-navy font-semibold hover:underline not-italic">Management P&amp;L (Yearly)</a>{" "}
        for the annual AOP view.
      </div>
    </div>
  );
}
