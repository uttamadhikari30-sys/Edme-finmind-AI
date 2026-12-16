"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { costControlMatrix, COST_CATS, type CostCat } from "@/lib/pl/cost-control";
import type { Dataset } from "@/lib/pl/head-data";

type BU = { id: string; code: string; name: string };

/**
 * Cost Control — company cost for Payroll / Travel / Admin flowed to every
 * vertical as Direct (Front Office) / Mid (Mid Office) / Support (Common), by
 * revenue-share allocation. MIS actuals or AOP plan.
 */
export default function CostControlClient({ bus, buShares = {} }: { bus: BU[]; buShares?: Record<string, number> }) {
  const currency = useCurrency();
  const [cat, setCat] = useState<CostCat>("payroll");
  const [dataset, setDataset] = useState<Dataset>("mis_actual");

  const scopes = useMemo(
    () => [
      { name: "Edme Platform", share: 1, isTotal: true },
      ...bus.map((b) => ({ name: b.name, share: buShares[b.id] ?? 0 })),
    ],
    [bus, buShares]
  );

  const rows = useMemo(() => costControlMatrix(dataset, cat, scopes), [dataset, cat, scopes]);
  const company = rows.find((r) => r.isTotal)!;
  const verticals = rows.filter((r) => !r.isTotal).sort((a, b) => b.total - a.total);
  const fy = dataset === "aop_plan" ? "FY 2027-28 Plan" : "FY 2026-27 Actual";
  const catMeta = COST_CATS.find((c) => c.key === cat)!;

  const pct = (part: number) => (company.total > 0 ? (part / company.total) * 100 : 0);
  const C = (v: number) => formatCurrencyLakhs(v, currency);

  return (
    <div className="space-y-4">
      {/* Category tabs + dataset toggle + export */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="inline-flex rounded-xl border-2 border-[var(--border)] bg-card p-1">
          {COST_CATS.map((c) => (
            <button
              key={c.key}
              onClick={() => setCat(c.key)}
              className={`px-4 py-2 rounded-lg transition text-[13px] font-bold ${cat === c.key ? "bg-navy text-white shadow-soft" : "text-ink-subtle hover:text-navy"}`}
            >
              <span className="mr-1.5">{c.icon}</span>
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className="inline-flex rounded-lg border border-[var(--border)] bg-card p-0.5">
          {([
            { id: "mis_actual", label: "MIS Actual" },
            { id: "aop_plan", label: "AOP Plan" },
          ] as { id: Dataset; label: string }[]).map((d) => (
            <button
              key={d.id}
              onClick={() => setDataset(d.id)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition ${dataset === d.id ? "bg-navy text-white" : "text-ink-subtle hover:text-navy"}`}
            >
              {d.label}
            </button>
          ))}
        </div>
        <a
          href={`/api/export/cost-control-xlsx?dataset=${dataset === "aop_plan" ? "aop" : "mis"}`}
          download
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-edgreen/40 bg-edgreen/[0.06] text-[11.5px] font-semibold text-edgreen hover:bg-edgreen/[0.12]"
          title="Download the 3-sheet Cost Control workbook (Payroll, Travel, Admin)"
        >
          📊 Excel
        </a>
      </div>

      {/* KPI strip: total + Direct/Mid/Support split */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardBody className="py-3 px-4">
            <div className="text-[10px] uppercase tracking-[1.5px] text-ink-subtle font-bold">{catMeta.label} · Company</div>
            <div className="font-mono text-[20px] font-bold text-navy mt-1">{C(company.total)}</div>
            <div className="text-[10.5px] text-ink-subtle mt-0.5">{fy}</div>
          </CardBody>
        </Card>
        {[
          { label: "Direct · Front Office", v: company.direct, tone: "text-edgreen" },
          { label: "Mid Office", v: company.mid, tone: "text-gold" },
          { label: "Support · Common", v: company.support, tone: "text-navy" },
        ].map((k) => (
          <Card key={k.label}>
            <CardBody className="py-3 px-4">
              <div className="text-[10px] uppercase tracking-[1.5px] text-ink-subtle font-bold">{k.label}</div>
              <div className={`font-mono text-[20px] font-bold mt-1 ${k.tone}`}>{C(k.v)}</div>
              <div className="text-[10.5px] text-ink-subtle mt-0.5">{pct(k.v).toFixed(1)}% of {catMeta.label.toLowerCase()}</div>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardBody className="py-3 px-5 flex items-center gap-3 flex-wrap">
          <h3 className="font-serif text-[16px] font-bold text-navy">{catMeta.label} — flow to verticals</h3>
          <div className="flex-1" />
          <span className="pill pill-green">Direct / Mid / Support allocation</span>
          <span className="text-[11px] text-ink-subtle">{fy}</span>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>VERTICAL</th>
                  <th className="r">DIRECT (FO)</th>
                  <th className="r">MID (MO)</th>
                  <th className="r">SUPPORT</th>
                  <th className="r">TOTAL COST</th>
                  <th className="r">% OF CO.</th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-navy-50/50 border-y-2 border-navy/20 font-bold">
                  <td className="text-navy font-bold uppercase tracking-[0.5px] text-[11.5px]">Edme Platform · Company</td>
                  <td className="r font-mono text-edgreen font-bold">{C(company.direct)}</td>
                  <td className="r font-mono text-gold font-bold">{C(company.mid)}</td>
                  <td className="r font-mono text-navy font-bold">{C(company.support)}</td>
                  <td className="r font-mono text-navy font-bold">{C(company.total)}</td>
                  <td className="r font-mono text-ink-subtle">100%</td>
                </tr>
                {verticals.map((r) => (
                  <tr key={r.name}>
                    <td className="text-ink-muted">{r.name}</td>
                    <td className="r font-mono text-edgreen">{C(r.direct)}</td>
                    <td className="r font-mono text-gold">{C(r.mid)}</td>
                    <td className="r font-mono text-ink-muted">{C(r.support)}</td>
                    <td className="r font-mono font-bold text-navy">{C(r.total)}</td>
                    <td className="r font-mono text-ink-subtle">{pct(r.total).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <div className="text-[10.5px] text-ink-subtle italic px-2">
        Numbers are in {currency.code}. {catMeta.note} Direct cost sits with the Front Office vertical that incurs it;
        Mid-office and Support (Common) cost are allocated to each vertical by its revenue share — the Direct / Mid /
        Support allocation logic. Toggle between MIS actuals and the AOP plan; the 3-sheet Excel covers Payroll, Travel
        and Admin.
      </div>
    </div>
  );
}
