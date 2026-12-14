"use client";

import { useRef } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import HeadExportBar from "@/components/pl/head-export-bar";
import type { Vals } from "@/lib/pl/head-structure";
import type { HeadCol } from "@/lib/pl/head-render";

/**
 * The AOP management ("created") P&L — the FY2027-28 operating plan in Edme's
 * contribution-margin head structure, against the prior year's actual and AOP,
 * with the implied growth. The statutory AOP Financials (Companies-Act P&L / BS
 * / CFS) are unchanged.
 */
export default function AopHeadPLClient({
  plan,
  basis,
  basisAop,
  planFy,
  basisFy,
}: {
  plan: Vals;
  basis: Vals; // prior-year actual
  basisAop: Vals; // prior-year AOP
  planFy: string;
  basisFy: string;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);

  const kpis = [
    { label: "Plan Revenue", value: plan.REV_TOTAL, delta: growth(plan.REV_TOTAL, basis.REV_TOTAL) },
    { label: "Normalised EBITDA", value: plan.EBITDA, delta: growth(plan.EBITDA, basis.EBITDA) },
    { label: "EBITDA Margin", pct: plan.EBITDA_PCT, pp: plan.EBITDA_PCT - basis.EBITDA_PCT },
    { label: "Net Revenue", value: plan.NET_REV, delta: growth(plan.NET_REV, basis.NET_REV) },
  ];

  const columns: HeadCol[] = [
    { type: "value", key: "plan", label: `${planFy} Plan`, vals: plan },
    { type: "value", key: "pyact", label: `${basisFy} Actual`, vals: basis },
    { type: "value", key: "pyaop", label: `${basisFy} AOP`, vals: basisAop },
    { type: "varPct", key: "growth", label: "Growth %", a: plan, b: basis, neutral: true },
  ];

  return (
    <div className="space-y-4">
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
          <HeadExportBar
            title={`AOP P&L (Management) — ${planFy}`}
            subtitle={`${planFy} plan vs ${basisFy} actual & AOP`}
            columns={columns}
            containerRef={tableRef}
          />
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
        contribution-margin head structure, against {basisFy} actual and AOP. The statutory{" "}
        <a href="/aop-pl" className="text-navy font-semibold hover:underline not-italic">AOP Financials</a>{" "}
        (Companies-Act P&amp;L, Balance Sheet &amp; Cash Flow) are generated separately and are unchanged.
      </div>
    </div>
  );
}

function growth(a: number, b: number): number {
  return b !== 0 ? ((a - b) / Math.abs(b)) * 100 : 0;
}
