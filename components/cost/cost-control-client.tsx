"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ask } from "@/lib/ui/ask";
import { ASSISTANT } from "@/lib/ui/assistant";
import { Card, CardBody } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Money from "@/components/ui/money";
import Stat, { Figure, Stats } from "@/components/ui/stat";
import HeadEditor from "@/components/cost/head-editor";
import MonthTable, { openable } from "@/components/cost/month-table";
import { DEPT_COST_TITLE } from "@/lib/dept-costs/model";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { aopYears, BUCKETS, companyCost, controlRows, COST_CATS, departmentRows, headRows, headsForCat, monthsIn, notFrozen, SHARED, sharing, total, type CostCat, type MonthRow } from "@/lib/pl/cost-control";
import { frozenNote, PAYROLL_COST } from "@/lib/pl/month-cost";
import { ALL_MONTHS, DEPT_COMMON_LEAF, DEPT_DIRECT_LEAF, DEPT_MID_LEAF, deptTotal, getHeadValues, hasPay, monthsLabel, planIsEstimate, planSource, profileBasis, type CostOverride, type Dataset } from "@/lib/pl/head-data";
import { headAmounts, rupeesToPct, defaultCostConfig, type CostConfig, type CostProfile } from "@/lib/pl/cost-config";
import type { DeptHead } from "@/lib/pl/dept-cost";
import { cn } from "@/lib/utils";

type BU = { id: string; code: string; name: string };
const link = "font-semibold text-navy hover:underline";
const button = "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy/20 bg-card text-[12px] font-semibold text-ink-muted hover:text-navy disabled:opacity-50";
const OTHER = [DEPT_DIRECT_LEAF, DEPT_MID_LEAF, DEPT_COMMON_LEAF];

/**
 * Cost Control: one sheet for the AOP and one for the actual MIS, both by month and by vertical.
 * Administrative cost comes from the department sheets and payroll from Payroll Cost; an actual month of either is in
 * the P&L once Finance has frozen it. Travel comes from the ledger and the AOP, and so does payroll that is not entered.
 * Finance also sets here how the P&L splits a total between its heads; for next year, until its AOP is approved, the
 * heads set the total.
 */
export default function CostControlClient({ bus, cost, heads, incomplete, canEdit = false, payroll = false }: {
  bus: BU[]; cost?: CostConfig; canEdit?: boolean; /** May open Payroll Cost. */ payroll?: boolean;
  /** The department sheets by expense head, for a reader who may see them, and the months a department still owes. */ heads: DeptHead[]; incomplete: number[];
}) {
  const currency = useCurrency(), router = useRouter();
  const [side, setSide] = useState<"aop" | "mis">("aop");
  const [ahead, setAhead] = useState(false);
  const [cat, setCat] = useState<CostCat>("admin");
  const [byLine, setByLine] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set(BUCKETS));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Starts from the server and shows a saved change at once; router.refresh() brings the rest.
  const [live, setLive] = useState<CostConfig>(cost ?? defaultCostConfig());
  useEffect(() => { if (cost) setLive(cost); }, [cost]);

  const years = aopYears(live), aop = years[ahead ? years.length - 1 : 0];
  const dataset: Dataset = side === "aop" ? aop.dataset : "mis_actual", fy = side === "aop" ? aop.fy : live.books?.fy ?? "", name = `${side === "aop" ? "AOP" : "Actual MIS"} ${fy}`;
  const meta = COST_CATS.find((c) => c.key === cat)!, admin = cat === "admin", typed = cat === "payroll" && hasPay(dataset, live);

  const all = useMemo(() => controlRows(dataset, cat, bus, live), [dataset, cat, bus, live]), company: MonthRow | undefined = all[0];
  const canDetail = !admin || heads.length > 0, detail = byLine && canDetail;
  const rows = useMemo(() => (!detail ? all.slice(1) : cat === "admin" ? departmentRows(dataset, heads, bus, live) : headRows(dataset, cat, bus, live)), [detail, all, dataset, cat, heads, bus, live]);
  const months = company ? monthsIn(company) : [], sum = company ? total(company) : 0;
  const planned = side === "mis" ? companyCost("mis_aop", cat, months, live) : 0;
  const waiting = side === "mis" && admin ? notFrozen(company, live) : [], booked = side === "mis" && typed ? months.filter((m) => !live.books!.payroll.includes(m)) : [];
  const notes = ALL_MONTHS.map((m) => (booked.includes(m) ? "ledger" : !waiting.includes(m) ? undefined : incomplete.includes(m) ? "not complete" : "not frozen"));
  const every = openable(rows), allOpen = every.length > 0 && every.every((k) => open.has(k));
  const toggle = (key: string) => setOpen((s) => { const n = new Set(s); if (!n.delete(key)) n.add(key); return n; });

  // The heads of the P&L that Finance sets. One setting serves the actual and the AOP of this year.
  const profile: CostProfile = dataset === "aop_plan" ? "plan" : "actual", basis = profileBasis(profile, live);
  const fixed = profile === "actual" || !planIsEstimate(live); // the total is given, by the ledger or the approved AOP
  const editName = profile === "plan" ? `AOP ${aop.fy}` : `Actual ${monthsLabel(live, basis.months)}`;

  async function post(url: string, init: RequestInit) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, init).catch(() => null);
      if (!res) throw new Error("The server could not be reached. Check your connection and try again.");
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "The change could not be completed. Please try again.");
      return j;
    } finally {
      setBusy(false);
    }
  }
  const failed = (e: any) => setMsg({ kind: "err", text: e.message });
  const saveHeads = (amounts: Record<string, number>) =>
    post("/api/cost-config/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile, heads: Object.entries(amounts).map(([code, amount]) => ({ code, amount })) }) });

  async function save(amounts: Record<string, number>) {
    try {
      const j = await saveHeads(amounts);
      setLive((prev) => {
        const next: CostConfig = { ...prev, actual: { ...prev.actual }, plan: { ...prev.plan } };
        for (const code in amounts) next[profile][code] = rupeesToPct(profile, amounts[code], prev);
        return next;
      });
      setEditing(false);
      setMsg({ kind: "ok", text: `Saved ${j.saved} ${profile === "plan" ? "AOP" : "MIS"} head${j.saved === 1 ? "" : "s"}. Updated in MIS, AOP, month-on-month and ${ASSISTANT}.` });
      router.refresh();
    } catch (e: any) { failed(e); }
  }

  async function approvedOnly() {
    if (!(await ask({ title: "Remove the remaining estimate?", text: "The P&L will show only the department costs approved by the CFO as administrative cost. Profit will change by the amount removed.", action: "Remove estimate" }))) return;
    try {
      const d = deptTotal(dataset, ALL_MONTHS, live);
      await saveHeads({ [DEPT_DIRECT_LEAF]: d.direct, ...(d.mid > 0 ? { [DEPT_MID_LEAF]: d.mid } : {}), [DEPT_COMMON_LEAF]: d.common });
      setMsg({ kind: "ok", text: "Estimate removed. The P&L now shows the approved department costs." });
      router.refresh();
    } catch (e: any) { failed(e); }
  }

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const fd = new FormData();
      fd.append("file", f);
      const j = await post("/api/cost-config/upload", { method: "POST", body: fd });
      setMsg({ kind: "ok", text: `Uploaded: ${j.heads} head${j.heads === 1 ? "" : "s"} updated${j.skipped ? `, ${j.skipped} skipped` : ""}.` });
      router.refresh();
    } catch (err: any) { failed(err); } finally { if (fileRef.current) fileRef.current.value = ""; }
  }

  async function reset() {
    if (!(await ask({ title: "Reset all expense heads?", text: "Every MIS and AOP expense head returns to its default value. This cannot be undone.", action: "Reset", danger: true }))) return;
    try {
      await post("/api/cost-config/reset", { method: "POST" });
      setLive((prev) => ({ ...prev, ...defaultCostConfig() }));
      setEditing(false);
      setMsg({ kind: "ok", text: "All expense heads have been reset to the default values." });
      router.refresh();
    } catch (e: any) { failed(e); }
  }

  const sheets = heads.length ? <Link href="/department-costs" className={link}>{DEPT_COST_TITLE}</Link> : DEPT_COST_TITLE;
  const payrollPage = payroll ? <Link href="/salary-costs" className={link}>{PAYROLL_COST}</Link> : PAYROLL_COST;
  const source = admin ? (side === "aop" ? <>From {sheets}, as approved by the CFO. Spread evenly over the year</> : <>From {sheets}. A month reaches the P&amp;L once Finance has frozen it</>)
    : typed && dataset === "mis_actual" ? <>From {payrollPage} in the months Finance has frozen{booked.length > 0 && ", and from the ledger in the others"}</>
    : typed && dataset === "mis_aop" ? <>From the {fy} AOP in MIS, divided as entered on {payrollPage}</>
    : dataset === "mis_actual" ? "From the ledger" : dataset === "mis_aop" ? `From the ${fy} AOP in MIS` : planSource(live);
  const nothing = admin ? (side === "aop" ? `No department cost has been approved for the ${fy} AOP yet. It is shown here once the CFO approves a department sheet.` : `No month of ${fy} has been frozen yet. The actual department cost is shown here once Finance freezes it.`)
    : side === "aop" ? `There is no ${fy} AOP in MIS yet.` : `No month of ${fy} has been posted yet.`;
  const how = [sharing(dataset, cat, "mid", live), sharing(dataset, cat, "support", live)].map((s) => SHARED[s]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <Choice big label="Sheet" value={side} options={[{ id: "aop", label: "AOP" }, { id: "mis", label: "Actual MIS" }]} onChange={(v) => { setSide(v); setEditing(false); }} />
        {side === "aop" && years.length > 1 && <Choice label="AOP year" value={aop.fy} options={years.map((y) => ({ id: y.fy, label: y.fy }))} onChange={(v) => { setAhead(v !== years[0].fy); setEditing(false); }} />}
        <div className="flex-1" />
        {canEdit && !editing && <button onClick={() => setEditing(true)} className={button}>Edit expense heads</button>}
        <a href="/api/export/cost-config-template" download className={button} title="Download the expense heads as a template">Template</a>
        {canEdit && (
          <>
            <button onClick={() => fileRef.current?.click()} disabled={busy} className={button} title="Upload an edited template">Upload</button>
            <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={onUpload} />
          </>
        )}
        <a href={`/api/export/cost-control-xlsx${ahead && years.length > 1 ? "?aop=next" : ""}`} download title="AOP and Actual MIS by month, with a sheet for each vertical"
          className={button}>
          Excel
        </a>
      </div>

      {msg && <div role="status" className={cn("text-[12.5px] rounded-lg px-3 py-2 border", msg.kind === "ok" ? "border-edgreen/40 bg-edgreen/[0.07] text-edgreen" : "border-edred/40 bg-edred/[0.07] text-edred")}>{msg.text}</div>}

      <Choice label="Cost" value={cat} options={COST_CATS.map((c) => ({ id: c.key, label: c.label }))} onChange={(v) => { setCat(v); setEditing(false); }} />

      {editing && (
        <HeadEditor key={`${profile}-${cat}`} title={`Edit ${meta.label} heads · ${editName}`} heads={headsForCat(cat)} now={headAmounts(profile, live)} busy={busy} onSave={save} onReset={reset} onCancel={() => { setEditing(false); setMsg(null); }}
          note={typed ? `Where payroll is entered on ${PAYROLL_COST}, fixed pay and variable pay stay as entered, and this sets how each is divided between its heads.${profile === "actual" ? " Payroll in the ledger is divided between all heads." : ""}`
            : fixed ? `Sets how the P&L splits its total between the heads${profile === "actual" ? ", for the actual and the AOP of this year" : ""}. The total stays as ${profile === "actual" ? "booked in the ledger, and a month that Finance has frozen as the department sheets charge it" : "in the approved AOP"}.` : "Company amounts for the year, applied to every vertical and every P&L."} />
      )}

      {company && (
        <Stats>
          <Stat label={`${meta.label} · ${side === "aop" ? name : `Actual ${monthsLabel(live, months)}`}`} value={<Money v={sum} />} sub={planned >= 1 ? <>AOP for these months <Money v={planned} /></> : <>Average <Money v={sum / months.length} /> a month</>} />
          {["Direct", "Mid Office", "Support"].map((label, i) => {
            const v = total(company.rows![i]);
            return <Stat key={label} label={label} value={<Money v={v} />} sub={`${sum > 0 ? ((v / sum) * 100).toFixed(1) : "0.0"}% of the total`} />;
          })}
        </Stats>
      )}

      <Card>
        <CardBody className="p-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
            <div className="min-w-[260px] flex-1">
              <h3 className="font-serif text-[17px] font-semibold text-ink">{meta.label} month on month, {name}</h3>
              <p className="mt-0.5 text-[12.5px] text-ink-subtle">{source}</p>
            </div>
            {company && every.length > 0 && <button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set([...open, ...every]))} className={cn("text-[12.5px]", link)}>{allOpen ? "Close all" : "Open all"}</button>}
            {company && canDetail && <Choice label="Rows" value={detail ? "line" : "vertical"} options={[{ id: "vertical", label: "By Vertical" }, { id: "line", label: admin ? "By Department" : "By Head" }]} onChange={(v) => setByLine(v === "line")} />}
          </div>
          {company ? (
            <MonthTable first={!detail ? "Vertical" : admin ? "Department" : "Expense Head"} sum={company} rows={rows} totalLabel={side === "aop" ? `Total ${fy}` : monthsLabel(live, months)}
              tone={side === "mis" ? "full" : years.length > 1 && ahead ? "plan" : "aop"} notes={notes} open={open} onToggle={toggle} />
          ) : <p className="border-t border-[var(--border)] px-5 py-6 text-[13px] text-ink-muted">{nothing}</p>}
        </CardBody>
      </Card>

      {admin && company && <Reconciliation dataset={dataset} fy={fy} sheet={company} cost={live} estimated={!fixed} onUse={canEdit && !busy ? approvedOnly : undefined} />}

      <p className="px-2 text-[12.5px] text-ink-subtle">
        Direct cost is with the vertical that incurs it. {how[0] === how[1] ? `Mid Office and Support cost are ${how[0]}` : `Mid Office cost is ${how[0]} and Support cost is ${how[1]}`}, see <Link href="/allocation-rules" className={link}>Allocation Rules</Link>.{" "}
        {admin ? "Administrative Cost is the full amount of the department sheets, including the travel entered there." : meta.note}{booked.length > 0 && ` ${frozenNote({ ...live.books!, frozen: [] })}`}
        {canEdit && ` Edit expense heads sets how the P&L Statement, the Management P&L and ${ASSISTANT} split a cost between its heads.`}
      </p>
    </div>
  );
}

/** The department sheets beside the administrative cost of the P&L, over the months both have. */
function Reconciliation({ dataset, fy, sheet, cost, estimated, onUse }: { dataset: Dataset; fy: string; sheet: MonthRow; cost: CostOverride; estimated: boolean; onUse?: () => void }) {
  const currency = useCurrency(), months = monthsIn(sheet).filter((m) => dataset !== "mis_actual" || m < (cost.books?.done ?? 0));
  if (!months.length) return null;
  const pl = getHeadValues(dataset, months, cost), inPL = OTHER.reduce((t, c) => t + (pl[c] ?? 0), 0), onSheets = months.reduce((t, m) => t + (sheet.months[m] ?? 0), 0), gap = inPL - onSheets;
  const open = notFrozen(sheet, cost).filter((m) => months.includes(m)), note = dataset === "mis_actual" && cost.books ? frozenNote({ ...cost.books, payroll: [] }) : "";
  const tiles: [string, number, string][] = [
    ["On the department sheets", onSheets, dataset === "mis_actual" ? (open.length ? "Not all months are frozen" : "Frozen by Finance") : "Approved by the CFO"],
    ["Administrative cost in the P&L", inPL, dataset === "mis_actual" ? (!open.length ? "As on the department sheets" : open.length < months.length ? "The ledger's in the months not frozen" : "Posted to the ledger") : dataset === "mis_aop" ? `${fy} AOP in MIS` : estimated ? "With an estimate for what is not entered" : "Approved AOP"],
    [gap < 0 ? "On the sheets, not in the P&L" : "In the P&L, not on the sheets", Math.abs(gap), Math.abs(gap) < 1 ? "The P&L agrees with the sheets" : dataset === "mis_actual" ? "Agrees once every month is frozen" : gap < 0 ? "To be posted" : estimated ? "Estimate" : "Other administrative cost"],
  ];
  return (
    <Card>
      <CardBody className="py-4 px-5">
        <div className="flex items-center gap-3 flex-wrap">
          <h3 className="flex-1 font-serif text-[17px] font-semibold text-ink">Reconciliation to the P&amp;L{dataset === "mis_actual" && `, ${monthsLabel(cost, months)}`}</h3>
          {onUse && estimated && gap >= 1 && <button onClick={onUse} className="px-3 py-1.5 rounded-lg border border-navy/30 text-[12.5px] font-semibold text-navy hover:bg-navy/[0.06]">Use approved costs only</button>}
          <Link href="/pl" className={cn("text-[12.5px]", link)}>Open P&amp;L Statement</Link>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-3">
          {tiles.map(([label, v, sub]) => <Figure key={label} label={label} value={formatCurrencyLakhs(v, currency)} sub={sub} />)}
        </div>
        {note && <p className="mt-3 text-[12.5px] text-ink-muted">{note}</p>}
      </CardBody>
    </Card>
  );
}
