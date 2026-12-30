"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import DataCutsIntelligence from "@/components/sales/data-cuts-intelligence";
import DataCutsSetup from "@/components/sales/data-cuts-setup";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { axisTick, axisTickStrong, C_REVENUE, gridStroke, tooltipCursor, tooltipItemStyle, tooltipLabelStyle, tooltipStyle } from "@/lib/ui/chart-theme";
import {
  buildScopes, cut, DIM_LABEL, growth, layerRows, measure,
  type Basis, type CutDim, type DataCuts, type Filters, type Measured, type Measures,
} from "@/lib/sales/data-cuts";
import { cn } from "@/lib/utils";

type View = Basis | "compare";
type Tab = "layer" | CutDim | "intel" | "setup";
const DIMS: CutDim[] = ["basis", "lob", "state", "branch"];
const pct = (v: number | null, dp = 1) => (v === null ? "—" : `${v.toFixed(dp)}%`);
const signed = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`);
const tone = (v: number | null) => (v === null ? "text-ink-subtle" : v >= 0 ? "text-edgreen" : "text-edred");

export default function DataCutsClient({ dc, canEdit }: { dc: DataCuts; canEdit: boolean }) {
  const currency = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, currency);
  const [view, setView] = useState<View>(dc.control.mis.some(Boolean) ? "mis" : "aop");
  const [tab, setTab] = useState<Tab>("layer");
  const [scopeId, setScopeId] = useState("all");
  const [filters, setFilters] = useState<Filters>({});

  const scopes = useMemo(() => buildScopes(dc.dims), [dc]);
  const scope = scopes.find((s) => s.id === scopeId) ?? scopes[0];
  const active = DIMS.filter((d) => filters[d] !== undefined);
  const setFilter = (d: CutDim, v: number | undefined) =>
    setFilters((f) => { const n = { ...f }; if (v === undefined) delete n[d]; else n[d] = v; return n; });

  const mis = useMemo(() => measure(dc, "mis", scope.heads, filters), [dc, scope, filters]);
  const le = useMemo(() => measure(dc, "le", scope.heads, filters), [dc, scope, filters]);
  const aop = useMemo(() => measure(dc, "aop", scope.heads, filters), [dc, scope, filters]);
  const basis: Basis = view === "aop" ? "aop" : "mis";
  const m = basis === "aop" ? aop : mis;
  const base = basis === "aop" ? le.revenue : mis.prev;
  const share = (v: number) => (m.revenue > 0 ? `${((v / m.revenue) * 100).toFixed(1)}% of revenue` : undefined);

  const kpis: Kpi[] = [
    { label: "Revenue", value: C(m.revenue), delta: growth(m.revenue, base) ?? undefined, sub: basis === "aop" ? "vs Latest Estimate" : base > 0 ? "vs the same months last year" : dc.control.mis.some(Boolean) ? "no prior year on record" : "no month has been posted yet", tone: "green" },
    { label: "Premium", value: C(m.premium), sub: "placed", tone: "navy" },
    { label: "Brokerage", value: C(m.brokerage), sub: share(m.brokerage), tone: "green" },
    { label: "Reward", value: C(m.reward), sub: share(m.reward), tone: "gold" },
    { label: "Yield", value: pct(m.yieldPct), sub: "brokerage ÷ premium", tone: "gold" },
    { label: "Revenue per RM", value: m.revPerRm === null ? "—" : C(m.revPerRm), sub: m.rms ? `${m.rms.toLocaleString("en-IN")} RMs, full year` : active.length ? "clear filters to see" : "needs RM count", tone: "navy" },
    { label: "Revenue per avg CTC", value: m.revPerCtc === null ? "—" : `${m.revPerCtc.toFixed(1)}x`, sub: m.avgCtc ? `CTC ${C(m.avgCtc)}, full year` : active.length ? "clear filters to see" : "needs average CTC", tone: "navy" },
    { label: "New business share", value: pct(m.revenue > 0 ? (m.newRev / m.revenue) * 100 : null), sub: C(m.newRev), tone: "purple" },
    ...(basis === "mis"
      ? ([
          { label: "Renewal retention", value: pct(m.retentionPct), sub: "renewed ÷ decided", tone: "green" },
          { label: "Revenue per client", value: m.clients ? C(m.revenue / m.clients) : "—", sub: `${m.clients} clients`, tone: "navy" },
          { label: "Policies per client", value: m.clients ? (m.policies / m.clients).toFixed(1) : "—", sub: `${m.policies.toLocaleString("en-IN")} policies`, tone: "purple" },
          { label: "Top 10 client share", value: pct(m.top10Pct), sub: "concentration risk", tone: "gold" },
        ] as Kpi[])
      : []),
  ];

  const exportHref = `/api/export/data-cuts-xlsx?${new URLSearchParams([["scope", scope.id], ...active.map((d) => [d, String(filters[d])])])}`;
  const TABS: [Tab, string][] = [["layer", "Reporting layers"], ...DIMS.map((d) => [d, DIM_LABEL[d]] as [Tab, string]), ["intel", "Intelligence"], ...(canEdit ? ([["setup", "Teams & inputs"]] as [Tab, string][]) : [])];
  const isDim = (DIMS as string[]).includes(tab);
  const rows = useMemo(() => (isDim ? cut(dc, tab as CutDim, scope.heads, filters) : []), [dc, tab, isDim, scope, filters]);
  const layers = useMemo(() => (tab === "layer" ? layerRows(dc, scope.heads, filters) : []), [dc, tab, scope, filters]);

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-3 flex-wrap">
        <Seg value={view} onChange={(v) => setView(v as View)} options={[["mis", "MIS Actual"], ["aop", "AOP"], ["compare", "AOP vs Latest Estimate"]]} />
        <Select label="Reporting level" value={scope.id} onChange={setScopeId}>
          {["Platform", "Reporting layer", "Team", "Sales head"].map((g) => (
            <optgroup key={g} label={g}>{scopes.filter((s) => s.group === g).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</optgroup>
          ))}
        </Select>
        {DIMS.map((d) => (
          <Select key={d} label={DIM_LABEL[d]} value={filters[d] === undefined ? "" : String(filters[d])} onChange={(v) => setFilter(d, v === "" ? undefined : Number(v))}>
            <option value="">All</option>
            {dc.dims[d].map((n, i) => <option key={n} value={i}>{n}</option>)}
          </Select>
        ))}
        {(active.length > 0 || scope.id !== "all") && (
          <button onClick={() => { setFilters({}); setScopeId("all"); }} className="px-3 py-2 rounded-lg border border-[var(--border)] text-[12px] font-semibold text-ink-muted hover:text-ink">Clear</button>
        )}
        <a href={exportHref} download className="ml-auto px-3 py-2 rounded-lg border border-edgreen/40 bg-edgreen/[0.08] text-[12px] font-semibold text-edgreen hover:bg-edgreen/[0.15]">Excel</a>
      </div>

      {(dc.demo.inputs > 0 || dc.demo.businessType) && (
        <div className="rounded-lg border border-gold/35 bg-gold/[0.08] px-3 py-2 text-[12px] text-ink-muted">
          <b className="text-gold">Sample data:</b>{" "}
          {[dc.demo.inputs > 0 && `RM count, CTC and reward for ${dc.demo.inputs} of ${dc.dims.heads.length} sales heads`, dc.demo.businessType && "the New / Renewal tag on policies"].filter(Boolean).join(", and ")}.
          {canEdit && dc.demo.inputs > 0 && <button onClick={() => setTab("setup")} className="ml-1 font-semibold text-gold underline underline-offset-2">Enter actual figures</button>}
        </div>
      )}

      <div>
        <div className="mb-2 text-[12px] text-ink-muted"><b className="text-ink">{scope.label}</b> · {dc.labels[basis]}{active.map((d) => ` · ${dc.dims[d][filters[d]!]}`).join("")}</div>
        <KpiStrip items={kpis} />
      </div>

      <div role="tablist" aria-label="Data cuts" className="flex gap-1 flex-wrap border-b border-[var(--border)]">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("px-3.5 py-2 text-[12.5px] font-semibold border-b-2 -mb-px", tab === k ? "border-edgreen text-ink" : "border-transparent text-ink-subtle hover:text-ink")}>{l}</button>
        ))}
      </div>

      {tab === "layer" && (
        <Card>
          <CutTable
            view={view} C={C} first="Layer / team / sales head" showRm total={{ mis, le, aop }}
            rows={layers.map((r) => ({ id: r.id, label: r.label, level: r.level, mis: r.mis, le: r.le, aop: r.aop, onPick: () => setScopeId(r.scopeId) }))}
          />
        </Card>
      )}

      {isDim && (
        <>
          <Card>
            <CardHeader title={`Revenue by ${DIM_LABEL[tab as CutDim]}`} />
            <CardBody>
              <CutChart rows={rows} view={view} C={C} />
            </CardBody>
          </Card>
          <Card>
            <CutTable
              view={view} C={C} first={DIM_LABEL[tab as CutDim]} total={{ mis, le, aop }}
              rows={rows.map((r) => ({ id: String(r.key), label: r.label, level: 1, mis: r.mis, le: r.le, aop: r.aop, onPick: r.key >= 0 ? () => setFilter(tab as CutDim, filters[tab as CutDim] === r.key ? undefined : r.key) : undefined }))}
            />
          </Card>
        </>
      )}

      {tab === "intel" && <DataCutsIntelligence dc={dc} heads={scope.heads} filters={filters} />}
      {tab === "setup" && canEdit && <DataCutsSetup dc={dc} />}

      <p className="text-[11px] text-ink-subtle leading-relaxed">
        MIS revenue is the posted ledger revenue of each sales head, split by the policies that started in the same months. The Latest Estimate and the AOP are full-year figures and agree with the
        Management P&amp;L; the AOP&apos;s New / Renewal and LOB follow each head&apos;s plan where entered, while geography and branch follow today&apos;s mix because the plan has none. Revenue includes reward.
        Premium and yield are as recorded in the policy register. Revenue per RM and per CTC compare a full year&apos;s revenue with a full year&apos;s cost.
        {Math.abs(dc.unassigned) >= 1 && ` ${C(dc.unassigned)} of posted revenue is not assigned to a vertical and is not part of these figures.`}
      </p>
    </div>
  );
}

type Trio = Record<Measured, Measures>;
type Row = { id: string; label: string; level: 0 | 1 | 2; onPick?: () => void } & Trio;

function CutTable({ rows, total, view, C, first, showRm = false }: { rows: Row[]; total: Trio; view: View; C: (v: number) => string; first: string; showRm?: boolean }) {
  const of = (r: Trio) => (view === "aop" ? r.aop : r.mis);
  const den = of(total).revenue;
  type Cell = [string, string?];
  const cells = (r: Trio): Cell[] => {
    if (view === "compare") {
      const g = growth(r.aop.revenue, r.le.revenue), gp = growth(r.aop.premium, r.le.premium);
      return [
        [C(r.mis.revenue)], [C(r.le.revenue)], [C(r.aop.revenue), "text-edgreen font-bold"], [signed(g), tone(g)], [C(r.le.premium)], [C(r.aop.premium)], [signed(gp), tone(gp)],
        [pct(r.le.yieldPct), "text-gold"], [pct(r.aop.yieldPct), "text-gold"],
        ...(showRm ? ([[r.le.revPerRm === null ? "—" : C(r.le.revPerRm)], [r.aop.revPerRm === null ? "—" : C(r.aop.revPerRm)]] as Cell[]) : []),
      ];
    }
    const m = of(r), g = growth(m.revenue, view === "aop" ? r.le.revenue : m.prev);
    return [
      [C(m.revenue), "text-edgreen font-bold"], [den > 0 ? pct((m.revenue / den) * 100) : "—"], [signed(g), tone(g)], [C(m.newRev)], [C(m.renewalRev)],
      [C(m.premium)], [C(m.brokerage)], [C(m.reward)], [pct(m.yieldPct), "text-gold"],
      ...(showRm ? ([[m.rms ? m.rms.toLocaleString("en-IN") : "—"], [m.revPerRm === null ? "—" : C(m.revPerRm)], [m.revPerCtc === null ? "—" : `${m.revPerCtc.toFixed(1)}x`]] as Cell[]) : []),
    ];
  };
  const heads =
    view === "compare"
      ? ["Actual to date", "Latest Estimate", "AOP", "Growth", "LE premium", "AOP premium", "Growth", "MIS yield", "AOP yield", ...(showRm ? ["LE rev / RM", "AOP rev / RM"] : [])]
      : ["Revenue", "Mix", view === "aop" ? "vs Latest Estimate" : "vs prior year", "New", "Renewal", "Premium", "Brokerage", "Reward", "Yield", ...(showRm ? ["RMs", "Rev / RM", "Rev / CTC"] : [])];
  const tint = (pct: number) => ({ background: `color-mix(in srgb, rgb(var(--navy-rgb)) ${pct}%, rgb(var(--surface-rgb)))` }); // the name stays over the figures, so its tint is solid
  return (
    <div className="overflow-x-auto">
      <table className="fm-table fm-sheet">
        <thead><tr><th className="pin">{first.toUpperCase()}</th>{heads.map((h, i) => <th key={i} className="r">{h.toUpperCase()}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.level === 0 ? "bg-navy/[0.06]" : undefined}>
              <td style={{ paddingLeft: 12 + (showRm ? r.level * 16 : 0), ...(r.level === 0 && tint(6)) }} className={cn("pin whitespace-nowrap", r.level === 0 ? "font-bold text-ink" : r.level === 1 ? "font-semibold text-ink" : "text-ink-muted")}>
                {r.onPick ? <button onClick={r.onPick} className="text-left hover:underline underline-offset-2">{r.label}</button> : r.label}
              </td>
              {cells(r).map(([v, cls], i) => <td key={i} className={cn("r whitespace-nowrap", cls ?? "text-ink-muted")}>{v}</td>)}
            </tr>
          ))}
          <tr className="bg-navy/[0.08] font-bold">
            <td className="pin text-ink" style={tint(8)}>Total</td>
            {cells(total).map(([v, cls], i) => <td key={i} className={cn("r whitespace-nowrap", cls ?? "text-ink")}>{v}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function CutChart({ rows, view, C }: { rows: ({ label: string } & Trio)[]; view: View; C: (v: number) => string }) {
  const data = rows.slice(0, 12).map((r) => {
    const m = view === "aop" ? r.aop : r.mis;
    return { name: r.label, New: m.newRev, Renewal: m.renewalRev, "Not tagged": Math.max(0, m.revenue - m.newRev - m.renewalRev), "Latest Estimate": r.le.revenue, AOP: r.aop.revenue };
  });
  const series: [keyof (typeof data)[number], string][] = view === "compare" ? [["Latest Estimate", C_REVENUE], ["AOP", "var(--text-3)"]]
    : [["Renewal", C_REVENUE], ["New", "var(--gold)"], ...(data.some((d) => d["Not tagged"] >= 1) ? [["Not tagged", "var(--text-3)"] as ["Not tagged", string]] : [])];
  if (!data.length) return <div className="py-8 text-center text-[12.5px] text-ink-muted">No revenue is recorded for this selection. Clear a filter to view more.</div>;
  return (
    <div style={{ width: "100%", height: Math.max(150, data.length * (view === "compare" ? 40 : 32) + 50) }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke={gridStroke} />
          <XAxis type="number" tick={axisTick} tickFormatter={C} />
          <YAxis type="category" dataKey="name" width={170} tick={axisTickStrong} />
          <Tooltip formatter={(v: any, n: any) => [C(Number(v)), n]} cursor={tooltipCursor} contentStyle={tooltipStyle} itemStyle={tooltipItemStyle} labelStyle={tooltipLabelStyle} />
          <Legend wrapperStyle={{ fontSize: 11.5 }} />
          {series.map(([k, color]) => <Bar key={k} dataKey={k} fill={color} stackId={view === "compare" ? undefined : "a"} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function Seg({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="inline-flex rounded-lg border border-[var(--border)] bg-card p-0.5">
      {options.map(([v, l]) => (
        <button key={v} aria-pressed={value === v} onClick={() => onChange(v)} className={cn("px-3 py-1.5 rounded-md text-[12px] font-semibold", value === v ? "bg-navy text-white" : "text-ink-muted hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block mb-1 text-[11px] font-semibold text-ink-subtle">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="max-w-[180px] rounded-lg border border-[var(--border)] bg-card px-2.5 py-1.5 text-[12px] font-semibold text-ink">{children}</select>
    </label>
  );
}
