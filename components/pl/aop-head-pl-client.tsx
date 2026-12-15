"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import { computeHead, scaleLeaves } from "@/lib/pl/head-structure";
import { getHeadValues } from "@/lib/pl/head-data";
import type { HeadCol } from "@/lib/pl/head-render";

type BU = { id: string; code: string; name: string; company_id?: string | null };

/**
 * The AOP management ("created") P&L — FY2027-28 operating plan in Edme's
 * contribution-margin head structure, against prior-year actual & AOP. A
 * platform (company) and a vertical can be selected to see that slice; the
 * export follows the selection.
 */
export default function AopHeadPLClient({
  planFy,
  basisFy,
  bus,
  companies = [],
  buShares = {},
}: {
  planFy: string;
  basisFy: string;
  bus: BU[];
  companies?: FilterCompany[];
  buShares?: Record<string, number>;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);
  const [vertical, setVertical] = useState<string>("");
  const [company, setCompany] = useState<string>("");

  const share = vertical && buShares[vertical] != null ? buShares[vertical] : 1;
  const verticalName = vertical ? bus.find((b) => b.id === vertical)?.name ?? "" : "";
  const scopeLabel = verticalName || "Edme Platform";

  const allMonths = useMemo(() => Array.from({ length: 12 }, (_, i) => i), []);
  const scaled = (ds: "aop_plan" | "mis_actual" | "mis_aop") =>
    computeHead(scaleLeaves(getHeadValues(ds, allMonths), share));

  const { plan, basis, basisAop, columns } = useMemo(() => {
    const plan = scaled("aop_plan");
    const basis = scaled("mis_actual");
    const basisAop = scaled("mis_aop");
    const columns: HeadCol[] = [
      { type: "value", key: "plan", label: `${planFy} Plan`, vals: plan },
      { type: "value", key: "pyact", label: `${basisFy} Actual`, vals: basis },
      { type: "value", key: "pyaop", label: `${basisFy} AOP`, vals: basisAop },
      { type: "varPct", key: "growth", label: "Growth %", a: plan, b: basis, neutral: true },
    ];
    return { plan, basis, basisAop, columns };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share, planFy, basisFy, allMonths]);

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
        <div className="flex-1" />
        <HeadExportBar
          title={`AOP P&L (Management) — ${scopeLabel} — ${planFy}`}
          subtitle={`${scopeLabel} · ${planFy} plan vs ${basisFy} actual & AOP`}
          columns={columns}
          containerRef={tableRef}
        />
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <Card key={k.label}>
            <CardBody className="py-3 px-4">
              <div className="text-[10px] uppercase tracking-[1.5px] text-ink-subtle font-bold">{k.label}</div>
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

      <div className="text-[10.5px] text-ink-subtle italic px-2">
        Numbers are in {currency.code}. The AOP management P&amp;L phases the {planFy} plan into Edme&apos;s
        contribution-margin head structure, against {basisFy} actual and AOP. Pick a vertical to see its slice of the
        plan. The statutory{" "}
        <a href="/aop-pl" className="text-navy font-semibold hover:underline not-italic">AOP Financials</a>{" "}
        (Companies-Act P&amp;L, Balance Sheet &amp; Cash Flow) are generated separately and are unchanged.
      </div>
    </div>
  );
}

function growth(a: number, b: number): number {
  return b !== 0 ? ((a - b) / Math.abs(b)) * 100 : 0;
}
