"use client";

import { ask } from "@/lib/ui/ask";
import { askToLeave } from "@/lib/ui/unsaved";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { X } from "lucide-react";
import AllocationRulesClient, { type Account, type Rule, type Target } from "@/components/allocation/allocation-rules-client";
import { Card, CardBody } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import UnitName from "@/components/ui/unit-name";
import { cn } from "@/lib/utils";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import type { CostConfig } from "@/lib/pl/cost-config";
import { computeHead } from "@/lib/pl/head-structure";
import { COST_HEADS, headName, SHARED, sharing } from "@/lib/pl/cost-control";
import { unitLabel } from "@/lib/scope";
import { ALL_MONTHS, closedMonths, deptTotal, getHeadValues, monthsLabel, scopedValues, type Dataset } from "@/lib/pl/head-data";
import {
  ALL_COLUMNS, CATEGORY_LABEL, CLAIM_BANDS, DEFAULT_BAND_WEIGHTS, DRIVERS, PART_LABEL, PARTS, columnsFor, driverLabel, poolProblem, splitsFrom,
  type Basis, type Category, type Part, type Pool, type Purpose, type ShareRow, type StoredPool, type VolumeRow,
} from "@/lib/allocation/model";

type Unit = { id: string; code: string; name: string };
const CATS: Category[] = ["mid", "support"];
const GROUPS = ["Volume", "People", "Workplace", "Value", "Neutral"] as const;
const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink focus:border-navy outline-none disabled:opacity-70";
const BASIS: Record<Basis, { label: string; pill: string }> = {
  ready: { label: "Ready", pill: "pill-green" },
  current: { label: "Using earlier volumes", pill: "pill-gold" },
  partial: { label: "One driver has no volumes", pill: "pill-gold" },
  revenue: { label: "No volumes, using Actual Revenue", pill: "pill-gold" },
};
const bare = (p: StoredPool): Pool => ({ name: p.name, part: p.part, pool_pct: p.pool_pct, driver: p.driver, driver2: p.driver2, mix_pct: p.mix_pct, band_weights: p.band_weights });

/** Mid Office and Support: what their cost is made of, the driver each part is shared by, and the result. Until MIS has
 *  come to the first year of these rules (`begun`) there is one rule book, the AOP's; MIS starts with the same one. */
export default function DriverAllocationClient({ pools, volumes, shares, units, cost, years, begun, canEdit, fixed }: {
  pools: StoredPool[]; volumes: VolumeRow[]; shares: ShareRow[]; units: Unit[]; cost: CostConfig; years: Record<Purpose, string>; begun: boolean; canEdit: boolean;
  /** The fixed percentage rules of both books. */ fixed: { orgId: string; rules: Rule[]; targets: Target[]; accounts: Account[]; bus: Unit[] };
}) {
  const currency = useCurrency();
  const [purpose, setPurpose] = useState<Purpose>("aop");
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const unsaved = Object.values(dirty).some(Boolean);
  const mark = (key: string) => (d: boolean) => setDirty((s) => (!!s[key] === d ? s : { ...s, [key]: d }));
  const dataset: Dataset = purpose === "aop" ? "aop_plan" : "mis_actual";
  const C = (v: number) => formatCurrencyLakhs(v, currency);

  const months = useMemo(() => (dataset === "aop_plan" ? ALL_MONTHS : closedMonths(cost)), [dataset, cost]);
  const company = useMemo(() => computeHead(getHeadValues(dataset, months, cost)), [dataset, months, cost]);
  const dept = useMemo(() => deptTotal(dataset, months, cost), [dataset, months, cost]);
  const mine = pools.filter((p) => p.purpose === purpose);
  const result = useMemo(() => {
    const withDrivers = { ...cost, splits: splitsFrom(shares, false) }, asBooked = { ...cost, splits: undefined };
    return units.map((u) => {
      const a = computeHead(scopedValues(dataset, months, withDrivers, [u.id])), b = computeHead(scopedValues(dataset, months, asBooked, [u.id]));
      const now = a.MO_TOTAL + a.CC_TOTAL, was = b.MO_TOTAL + b.CC_TOTAL;
      return { ...u, mid: a.MO_TOTAL, support: a.CC_TOTAL, now, was, change: now - was };
    }).sort((x, y) => y.now - x.now);
  }, [shares, units, cost, dataset, months]);
  const sum = (k: "mid" | "support" | "now" | "was") => result.reduce((t, r) => t + r[k], 0);
  const period = purpose === "aop" ? `AOP ${years.aop}` : monthsLabel(cost, months), fixedRules = fixed.rules.filter((r) => r.purpose === purpose);

  async function choose(p: Purpose) {
    if (p === purpose || (unsaved && !(await askToLeave()))) return;
    setDirty({});
    setPurpose(p);
  }

  return (
    <div className="space-y-4">
      {begun && <Choice big label="Rule book" value={purpose} options={(["aop", "mis"] as Purpose[]).map((p) => ({ id: p, label: `${p === "mis" ? "Latest Estimate and MIS Actual" : "AOP"} ${years[p]}` }))} onChange={(p) => choose(p)} />}
      {CATS.map((c) => {
        const sheets = c === "mid" ? dept.mid : dept.common;
        return (
          <PoolCard key={`${purpose}-${c}`} purpose={purpose} category={c} stored={mine.filter((p) => p.cost_category === c)} shares={shares} period={period} amounts={c === "mid" ? { pay: company.MO_PAY, other: company.MO_NONPAY } : { pay: company.CC_MGMT + company.CC_SUP, other: company.CC_NONPAY }}
            heads={COST_HEADS.filter((h) => h.bucket === c).map((h) => ({ name: headName(h.code), v: company[h.code] ?? 0 }))} sheets={sheets ? { amount: C(sheets), how: SHARED[sharing(dataset, "admin", c, cost)] } : null} fmt={C} canEdit={canEdit} onDirty={mark(c)} />
        );
      })}
      <Volumes key={`v-${purpose}`} purpose={purpose} fy={years[purpose]} pools={mine} units={units} volumes={volumes} canEdit={canEdit} onDirty={mark("volumes")} />

      <Card><CardBody className="p-0">
        <Head title={`Result by vertical · ${period}`} note={unsaved ? "Save your changes to update this table." : "The Mid Office and Support cost of each vertical by these drivers, beside its cost without them."} />
        <div className="overflow-x-auto"><table className="fm-table" style={{ minWidth: 760 }}>
          <thead><tr><th>Vertical</th><th className="r">Mid Office</th><th className="r">Support</th><th className="r">By drivers</th><th className="r">Without drivers</th><th className="r">Difference</th></tr></thead>
          <tbody>
            {result.map((r) => (
              <tr key={r.id}>
                <td className="text-[13px] font-semibold text-ink"><UnitName name={r.name} code={r.code} /></td><td className="r">{C(r.mid)}</td><td className="r">{C(r.support)}</td>
                <td className="r font-semibold text-ink">{C(r.now)}</td><td className="r text-ink-muted">{C(r.was)}</td>
                <td className="r">{Math.abs(r.change) < 5e4 ? "—" : `${r.change > 0 ? "+" : "−"}${C(Math.abs(r.change))}`}</td>
              </tr>
            ))}
            <tr className="font-bold"><td>Company</td><td className="r">{C(sum("mid"))}</td><td className="r">{C(sum("support"))}</td><td className="r">{C(sum("now"))}</td><td className="r">{C(sum("was"))}</td><td className="r">—</td></tr>
          </tbody>
        </table></div>
      </CardBody></Card>

      <details key={`f-${purpose}`}>
        <summary className="cursor-pointer text-[13.5px] font-semibold text-navy">Fixed percentage rules ({fixedRules.length})</summary>
        <div className="mt-3"><AllocationRulesClient {...fixed} purpose={purpose} fy={years[purpose]} copies={begun} canEdit={canEdit} /></div>
      </details>
    </div>
  );
}

function PoolCard({ purpose, category, stored, shares, period, amounts, heads, sheets, fmt, canEdit, onDirty }: {
  purpose: Purpose; category: Category; stored: StoredPool[]; shares: ShareRow[]; period: string; amounts: Record<Part, number>; fmt: (v: number) => string; canEdit: boolean; onDirty: (d: boolean) => void;
  /** The expense heads the cost is made of. */ heads: { name: string; v: number }[]; /** How much of it comes from the department sheets, and how that part reaches the verticals. */ sheets: { amount: string; how: string } | null;
}) {
  const active = stored.length > 0 && stored.every((p) => p.is_active);
  const [rows, setRows] = useState<Pool[]>(() => stored.map(bare));
  const [dirty, setDirtyState] = useState(false);
  const setDirty = (d: boolean) => { setDirtyState(d); onDirty(d); };
  const { busy, note, post, clear } = useSave();
  // After a save the page sends the stored pools again; take them unless mid-edit.
  const key = JSON.stringify(stored.map(bare));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!dirty) setRows(stored.map(bare)); }, [key]);

  const book = purpose === "mis" ? "MIS" : "AOP", amount = amounts.pay + amounts.other, apart = rows.some((p) => p.part);
  const problem = poolProblem(rows);
  const basis = (of: Pool) => shares.find((s) => s.rule_id === stored.find((p) => p.name === of.name && p.part === of.part)?.id)?.basis;
  const change = (to: (r: Pool[]) => Pool[]) => { setRows(to); setDirty(true); clear(); };
  const edit = (i: number, patch: Partial<Pool>) => change((r) => r.map((p, n) => (n === i ? { ...p, ...patch } : p)));
  const fresh = (part: Part | null, pct: number): Pool => ({ name: "", part, pool_pct: +Math.max(0, pct).toFixed(2), driver: category === "mid" ? "rfq" : "headcount", driver2: null, mix_pct: 100, band_weights: DEFAULT_BAND_WEIGHTS });
  // Apart, both start with the pools there are. Together again, those of payroll stay.
  const separate = (on: boolean) => on !== apart && change((r) => (on ? PARTS.flatMap((part) => (r.length ? r : [fresh(null, 100)]).map((p) => ({ ...p, part }))) : r.filter((p) => p.part === "pay").map((p) => ({ ...p, part: null }))));

  async function save(on: boolean) {
    if (await post("/api/allocation", { action: "pools", purpose, rules: [{ category, active: on, pools: rows }] }, on === active ? "Saved." : on ? `Saved. The ${book} P&L now uses these drivers.` : `Saved. The ${book} P&L no longer uses these drivers.`)) setDirty(false);
  }

  return (
    <Card><CardBody className="p-0">
      <Head title={CATEGORY_LABEL[category]} note={`${fmt(amount)}, ${period}. Divided into cost pools, and each pool is shared by its own driver.`}>
        {canEdit && <Choice label={`${CATEGORY_LABEL[category]}: payroll and non payroll`} value={apart ? "apart" : "one"} options={[{ id: "one", label: "One rule" }, { id: "apart", label: "Payroll and Non Payroll apart", title: "A rule of its own for payroll and for non payroll cost" }]} onChange={(v) => separate(v === "apart")} />}
        <span className={cn("pill", active ? "pill-green" : "pill-navy")}>{active ? "In use" : "Not in use"}</span>
        {canEdit && <>
          <Btn disabled={busy || !dirty || !!problem} main={dirty} onClick={() => save(active)}>{busy ? "Saving…" : "Save"}</Btn>
          <Btn disabled={busy || !!problem} onClick={async () => { if (await ask(active
            ? { title: "Deactivate these drivers?", text: `The ${book} P&L then shows ${CATEGORY_LABEL[category]} cost without them. The company total stays the same.`, action: "Deactivate" }
            : { title: `Apply these drivers to the ${book} P&L?`, text: `Each vertical's ${CATEGORY_LABEL[category]} cost will change. The company total stays the same.`, action: "Apply to P&L" })) save(!active); }}>{active ? "Deactivate" : "Apply to P&L"}</Btn>
        </>}
      </Head>
      <div className="grid 2xl:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
      <div className="border-b border-[var(--border)] 2xl:border-b-0 2xl:border-r">
        <table className="fm-table">
          <thead><tr><th>Expense head</th><th className="r">{period}</th></tr></thead>
          <tbody>
            {heads.map((h) => <tr key={h.name}><td className="text-ink-muted">{h.name}</td><td className="r">{fmt(h.v)}</td></tr>)}
            <tr className="font-bold"><td className="text-navy">Total</td><td className="r">{fmt(amount)}</td></tr>
          </tbody>
        </table>
        {sheets && <p className="px-5 py-3 text-[12.5px] text-ink-subtle">Includes {sheets.amount} from the <Link href="/department-costs" className="font-semibold text-navy hover:underline">department sheets</Link>, {sheets.how}.</p>}
      </div>
      <div className="min-w-0">
      <div className="overflow-x-auto"><table className="fm-table" style={{ minWidth: 900 }}>
        <thead><tr><th style={{ width: "21%" }}>Cost pool</th><th className="r" style={{ width: 110 }}>% of cost</th><th className="r" style={{ width: 120 }}>Cost</th><th>Shared by</th><th style={{ width: 170 }}>Volumes</th>{canEdit && <th style={{ width: 40 }} />}</tr></thead>
        {(apart ? PARTS : [null]).map((part) => { const cost = part ? amounts[part] : amount, sum = rows.reduce((t, p) => t + (p.part === part ? p.pool_pct || 0 : 0), 0); return (
        <tbody key={part ?? "all"}>
          {part && <tr className="bg-card-alt"><td colSpan={canEdit ? 6 : 5} className="!py-2.5 text-[13px] font-semibold text-ink">{PART_LABEL[part]} <span className="ml-1.5 font-mono text-ink-muted">{fmt(cost)}</span></td></tr>}
          {rows.map((p, i) => {
            if (p.part !== part) return null;
            const b = basis(p);
            return (
              <Fragment key={i}>
                <tr>
                  <td><input aria-label={`Pool ${i + 1} name`} disabled={!canEdit} maxLength={64} value={p.name} onChange={(e) => edit(i, { name: e.target.value })} className={cn(field, "min-w-[160px]")} /></td>
                  <td><Num label={`${p.name}, % of cost`} disabled={!canEdit} value={p.pool_pct} max={100} onChange={(v) => edit(i, { pool_pct: v })} /></td>
                  <td className="r font-semibold whitespace-nowrap">{fmt((cost * (p.pool_pct || 0)) / 100)}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <DriverSelect label={`${p.name}, driver`} disabled={!canEdit} value={p.driver} onChange={(d) => edit(i, { driver: d })} />
                      {p.driver2 !== null && <>
                        <div className="w-[70px] shrink-0"><Num label={`${p.name}, weight of ${driverLabel(p.driver)} in %`} disabled={!canEdit} value={p.mix_pct} max={100} onChange={(v) => edit(i, { mix_pct: v })} /></div>
                        <span className="text-[12.5px] text-ink-subtle whitespace-nowrap">% and {+(100 - p.mix_pct).toFixed(2)}%</span>
                        <DriverSelect label={`${p.name}, second driver`} disabled={!canEdit} value={p.driver2} onChange={(d) => edit(i, { driver2: d })} />
                      </>}
                      {canEdit && <button className="text-[12.5px] font-semibold text-navy whitespace-nowrap hover:underline" onClick={() => edit(i, p.driver2 === null ? { driver2: p.driver === "revenue" ? "headcount" : "revenue", mix_pct: 50 } : { driver2: null, mix_pct: 100 })}>{p.driver2 === null ? "Add second driver" : "Remove"}</button>}
                    </div>
                  </td>
                  <td>{b && !dirty ? <span className={cn("pill", BASIS[b].pill)}>{BASIS[b].label}</span> : <span className="text-[12.5px] text-ink-subtle">Save to validate</span>}</td>
                  {canEdit && <td><button aria-label={`Remove ${p.name || "pool"}`} title="Remove" onClick={() => change((r) => r.filter((_, n) => n !== i))} className="rounded p-1 text-ink-subtle hover:text-edred"><X size={14} aria-hidden /></button></td>}
                </tr>
                {[p.driver, p.driver2].includes("claims_count") && (
                  <tr><td className="text-[12.5px] text-ink-subtle">Effort weight per claim</td><td colSpan={canEdit ? 5 : 4}>
                    <div className="grid grid-cols-5 gap-2">{CLAIM_BANDS.map((band, n) => (
                      <label key={band} className="text-[12.5px] text-ink-subtle">{band}<Num label={`Weight, claims ${band}`} disabled={!canEdit} value={p.band_weights[n]} max={1000} onChange={(v) => edit(i, { band_weights: p.band_weights.map((w, k) => (k === n ? v : w)) })} /></label>
                    ))}</div>
                  </td></tr>
                )}
              </Fragment>
            );
          })}
          <tr className="font-bold"><td className="text-navy">Total</td><td className={cn("r", rows.length > 0 && Math.abs(sum - 100) > 0.01 && "text-edred")}>{+sum.toFixed(2)}%</td><td className="r whitespace-nowrap">{fmt((cost * sum) / 100)}</td><td colSpan={canEdit ? 3 : 2}>{canEdit && <button type="button" className="text-[12.5px] font-semibold text-navy hover:underline" onClick={() => change((r) => [...r, fresh(part, 100 - sum)])}>Add cost pool</button>}</td></tr>
        </tbody>); })}
      </table></div>
      {((dirty && problem) || note) && <div className="flex flex-wrap items-center gap-3 px-5 py-3">
        {dirty && problem && <span className="text-[13px] text-edred">{problem}.</span>}
        {note && <span role="status" className={cn("text-[13px]", note.ok ? "text-edgreen" : "text-edred")}>{note.text}</span>}
      </div>}
      </div>
      </div>
    </CardBody></Card>
  );
}

function Volumes({ purpose, fy, pools, units, volumes, canEdit, onDirty }: {
  purpose: Purpose; fy: string; pools: StoredPool[]; units: Unit[]; volumes: VolumeRow[]; canEdit: boolean; onDirty: (d: boolean) => void;
}) {
  const [all, setAll] = useState(false), needed = columnsFor(pools), cols = all ? ALL_COLUMNS : needed, demo = volumes.some((v) => v.demo && v.fiscal_year === fy);
  const saved = useMemo(() => new Map(volumes.filter((v) => v.fiscal_year === fy).map((v) => [`${v.business_unit_id}|${v.driver}`, v.value])), [volumes, fy]);
  const [edits, setEditsState] = useState<Record<string, number>>({});
  const setEdits = (e: Record<string, number>) => { setEditsState(e); onDirty(Object.keys(e).length > 0); };
  const { busy, note, post, clear } = useSave();
  const file = useRef<HTMLInputElement>(null);
  const val = (u: string, k: string) => edits[`${u}|${k}`] ?? saved.get(`${u}|${k}`);
  const count = Object.keys(edits).length;

  async function save() {
    const rows = Object.entries(edits).map(([k, value]) => { const [business_unit_id, driver] = k.split("|"); return { business_unit_id, driver, value }; });
    if (await post("/api/allocation", { action: "volumes", purpose, rows }, "Driver volumes saved.")) setEdits({});
  }
  async function upload(f: File | undefined) {
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    fd.append("purpose", purpose);
    if (await post("/api/allocation/upload", fd, "Driver volumes uploaded.")) setEdits({});
    if (file.current) file.current.value = "";
  }

  return (
    <Card><CardBody className="p-0">
      <Head title={`Driver volumes · ${fy}`} note={`${cols.length ? "Revenue, premium, policies and clients come from the platform; the rest is entered here." : "These pools use figures the platform already holds, so no entry is required."}${demo ? " Demo figures stand in until Finance enters or uploads the real ones." : ""}`}>
        <Choice label="Drivers shown" value={all ? "all" : "used"} options={[{ id: "used", label: "Used by these pools" }, { id: "all", label: "All drivers" }]} onChange={(v) => setAll(v === "all")} />
        {canEdit && cols.length > 0 && <>
          <a href={`/api/allocation/template?purpose=${purpose}${all ? "&all=1" : ""}`} download className="px-3.5 py-2 rounded-lg text-[12.5px] font-semibold border border-[var(--border)] bg-card text-ink-muted hover:text-navy hover:border-navy">Download Excel</a>
          <Btn disabled={busy} onClick={() => file.current?.click()}>Upload Excel</Btn>
          <input ref={file} type="file" accept=".xlsx" aria-label="Driver volumes file" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          <Btn main={count > 0} disabled={busy || !count} onClick={save}>{busy ? "Saving…" : "Save volumes"}</Btn>
        </>}
      </Head>
      {note && <p role="status" className={cn("px-5 pt-3 text-[13px]", note.ok ? "text-edgreen" : "text-edred")}>{note.text}</p>}
      {cols.length > 0 && (
        <div className="overflow-x-auto"><table className="fm-table" style={{ minWidth: 220 + cols.length * 130 }}>
          <thead><tr><th style={{ minWidth: 170, left: 0, zIndex: 4 }}>Vertical</th>{cols.map((c) => <th key={c.key} className="r" style={{ whiteSpace: "normal", minWidth: 120 }}>{c.label}</th>)}</tr></thead>
          <tbody>
            {units.map((u) => (
              <tr key={u.id}><td className="sticky left-0 z-[1] bg-card text-[13px] font-semibold text-ink"><UnitName name={u.name} code={u.code} /></td>{cols.map((c) => (
                <td key={c.key}><Num label={`${unitLabel(u)}, ${c.label}`} disabled={!canEdit} value={val(u.id, c.key)} max={1e15} onChange={(v) => { setEdits({ ...edits, [`${u.id}|${c.key}`]: v }); clear(); }} /></td>
              ))}</tr>
            ))}
            <tr className="font-bold"><td className="sticky left-0 z-[1] bg-card text-navy">Total</td>{cols.map((c) => <td key={c.key} className="r">{units.reduce((t, u) => t + (val(u.id, c.key) ?? 0), 0).toLocaleString("en-IN")}</td>)}</tr>
          </tbody>
        </table></div>
      )}
    </CardBody></Card>
  );
}

/** Posts a change, refreshes the page data and keeps one plain message. */
function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  async function post(url: string, body: object, done: string): Promise<boolean> {
    setBusy(true);
    setNote(null);
    let ok = false;
    try {
      const r = await fetch(url, body instanceof FormData ? { method: "POST", body } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      ok = r.ok && j.ok === true; // an expired session answers with the sign-in page, which also looks "ok"
      setNote({ ok, text: ok ? done : j.error || (r.redirected ? "Your session has ended. Please sign in again and retry." : "The request could not be completed. Please try again.") });
      if (ok) router.refresh();
    } catch {
      setNote({ ok: false, text: "The request could not be completed. Please check your connection and try again." });
    }
    setBusy(false);
    return ok;
  }
  return { busy, note, post, clear: () => setNote(null) };
}

/** Number box that groups digits the Indian way when you are not typing in it. */
function Num({ label, value, max, disabled, onChange }: { label: string; value: number | undefined; max: number; disabled?: boolean; onChange: (v: number) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <input
      aria-label={label} inputMode="decimal" disabled={disabled} placeholder="0"
      value={typing ?? (value === undefined ? "" : value.toLocaleString("en-IN", { maximumFractionDigits: 4 }))}
      onFocus={() => setTyping(value === undefined ? "" : String(value))}
      onBlur={() => setTyping(null)}
      onChange={(e) => { const t = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"); setTyping(t); onChange(Math.min(max, Number(t) || 0)); }}
      className={cn(field, "text-right font-mono")}
    />
  );
}
function DriverSelect({ label, value, disabled, onChange }: { label: string; value: string; disabled?: boolean; onChange: (v: string) => void }) {
  return (
    <select aria-label={label} title={DRIVERS.find((d) => d.id === value)?.hint} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} className={cn(field, "min-w-[170px]")}>
      {GROUPS.map((g) => <optgroup key={g} label={g}>{DRIVERS.filter((d) => d.group === g).map((d) => <option key={d.id} value={d.id} title={d.hint}>{d.label}</option>)}</optgroup>)}
    </select>
  );
}
function Head({ title, note, children }: { title: string; note: string; children?: React.ReactNode }) {
  return <div className="flex items-center gap-2.5 flex-wrap px-5 py-3.5 border-b border-[var(--border)]"><div className="flex-1 min-w-[240px]"><h3 className="font-serif text-[17px] font-semibold text-ink">{title}</h3><p className="text-[12.5px] text-ink-subtle">{note}</p></div>{children}</div>;
}
function Btn({ main, disabled, onClick, children }: { main?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" disabled={disabled} onClick={onClick} className={cn("px-3.5 py-2 rounded-lg text-[12.5px] font-semibold transition disabled:opacity-50", main ? "bg-navy text-white hover:brightness-110" : "border border-[var(--border)] bg-card text-ink-muted hover:text-navy hover:border-navy")}>{children}</button>;
}
