"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AmountInput } from "@/components/ui/amount-input";
import { Card } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Money from "@/components/ui/money";
import { ask } from "@/lib/ui/ask";
import { ASSISTANT } from "@/lib/ui/assistant";
import { askToLeave, useUnsaved } from "@/lib/ui/unsaved";
import { defaultCostConfig, headAmounts, rupeesToPct, type CostConfig, type CostProfile } from "@/lib/pl/cost-config";
import { aopYears, BUCKET_LABEL, BUCKETS, COST_CATS, headsForCat, type CostCat, type CostHead } from "@/lib/pl/cost-control";
import { ALL_MONTHS, DEPT_COMMON_LEAF, DEPT_DIRECT_LEAF, DEPT_MID_LEAF, deptTotal, hasPay, monthsLabel, planIsEstimate, profileBasis } from "@/lib/pl/head-data";
import { PAYROLL_COST } from "@/lib/pl/month-cost";
import { cn } from "@/lib/utils";

const button = "h-9 whitespace-nowrap rounded-lg border border-[var(--border)] bg-card px-3.5 text-[13px] font-semibold text-ink-muted hover:border-navy hover:text-navy disabled:opacity-50";
const SHEETS = [DEPT_DIRECT_LEAF, DEPT_MID_LEAF, DEPT_COMMON_LEAF];

/** Finance sets here how every P&L divides a total between its heads: one setting for the actual and the AOP of this year,
 *  and one for next year. Until next year's AOP is approved, its heads also set the total. */
export default function ExpenseHeadsClient({ cost, canEdit }: { cost: CostConfig; canEdit: boolean }) {
  const router = useRouter(), [profile, setProfile] = useState<CostProfile>("actual"), [cat, setCat] = useState<CostCat>("payroll"), [typed, setTyped] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), file = useRef<HTMLInputElement>(null);
  // A saved change shows at once; router.refresh() brings the rest.
  const [live, setLive] = useState(cost);
  useEffect(() => setLive(cost), [cost]);
  const dirty = Object.keys(typed).length > 0;
  useUnsaved(dirty);

  const plan = aopYears(live).find((y) => y.dataset === "aop_plan"), { dataset, months } = profileBasis(profile, live), heads = headsForCat(cat), now = headAmounts(profile, live), name = COST_CATS.find((c) => c.key === cat)!.label;
  const amount = (h: CostHead) => typed[h.code] ?? now[h.code] ?? 0, sum = (list: CostHead[]) => list.reduce((t, h) => t + amount(h), 0), all = sum(heads), part = (v: number) => (all > 0 ? `${((v / all) * 100).toFixed(1)}%` : "—");
  const given = profile === "actual" || !planIsEstimate(live), entered = cat === "payroll" && hasPay(dataset, live); // given: the ledger or the approved AOP has the total
  const note = entered ? `Where payroll is entered on ${PAYROLL_COST}, fixed pay and variable pay stay as entered, and this sets how each is divided between its heads.${profile === "actual" ? " Payroll in the ledger is divided between all heads." : ""}`
    : given ? `Sets how the P&L divides its total between the heads${profile === "actual" ? ", for the actual and the AOP of this year" : ""}. The total stays as ${profile === "actual" ? "booked in the ledger, and a month that Finance has frozen as the department sheets charge it" : "in the approved AOP"}.`
    : "Company amounts for the year, applied to every vertical and every P&L.";
  // Next year's other cost until its AOP is approved: what stands above the sheets the CFO has approved is an estimate.
  const sheets = deptTotal("aop_plan", ALL_MONTHS, live), estimate = cat === "admin" && !given ? SHEETS.reduce((t, c) => t + (now[c] ?? 0), 0) - sheets.direct - sheets.mid - sheets.common : 0;

  async function go(change: () => void) {
    if (dirty && !(await askToLeave())) return;
    setTyped({}); setMsg(null); change();
  }
  async function post(url: string, init: RequestInit, done: (out: any) => string) {
    setBusy(true); setMsg(null);
    const res = await fetch(url, init).catch(() => null), out = res ? await res.json().catch(() => ({})) : null;
    setBusy(false);
    if (!res?.ok) return setMsg({ ok: false, text: out?.error ?? "The server could not be reached. Check your connection and try again." });
    setTyped({}); setMsg({ ok: true, text: done(out) }); router.refresh();
    return true;
  }
  const store = (amounts: Record<string, number>, text: string) =>
    post("/api/cost-config/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile, heads: Object.entries(amounts).map(([code, a]) => ({ code, amount: a })) }) }, () => text);
  async function save() {
    const amounts = Object.fromEntries(heads.map((h) => [h.code, amount(h)]));
    if (await store(amounts, `The ${name} heads are saved. MIS, the AOP and ${ASSISTANT} now use them.`))
      setLive((was) => ({ ...was, [profile]: { ...was[profile], ...Object.fromEntries(Object.entries(amounts).map(([code, a]) => [code, rupeesToPct(profile, a, was)])) } }));
  }
  async function approvedOnly() {
    if (await ask({ title: "Remove the remaining estimate?", text: "The P&L will show only the department costs approved by the CFO as administrative cost. Profit will change by the amount removed.", action: "Remove estimate" }))
      await store({ [DEPT_DIRECT_LEAF]: sheets.direct, ...(sheets.mid > 0 ? { [DEPT_MID_LEAF]: sheets.mid } : {}), [DEPT_COMMON_LEAF]: sheets.common }, "The estimate is removed. The P&L now shows the approved department costs.");
  }
  async function reset() {
    if (!(await ask({ title: "Reset all expense heads?", text: "Every MIS and AOP expense head returns to its default value. This cannot be undone.", action: "Reset", danger: true }))) return;
    if (await post("/api/cost-config/reset", { method: "POST" }, () => "All expense heads are back at their default values.")) setLive((was) => ({ ...was, ...defaultCostConfig() }));
  }
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0], body = new FormData();
    e.target.value = "";
    if (!f) return;
    body.append("file", f);
    await post("/api/cost-config/upload", { method: "POST", body }, (j) => `The file is uploaded. ${j.heads} ${j.heads === 1 ? "head is" : "heads are"} updated${j.skipped ? ` and ${j.skipped} skipped` : ""}.`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Choice big label="Year" value={profile} options={[{ id: "actual", label: `Actual and AOP ${live.books?.fy ?? ""}` }, ...(plan ? [{ id: "plan" as const, label: `AOP ${plan.fy}` }] : [])]} onChange={(v) => go(() => setProfile(v))} />
        <Choice label="Cost" value={cat} options={COST_CATS.map((c) => ({ id: c.key, label: c.label }))} onChange={(v) => go(() => setCat(v))} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <a href="/api/export/cost-config-template" download className={cn(button, "flex items-center")}>Template</a>
          {canEdit && <><button type="button" onClick={() => file.current?.click()} disabled={busy} className={button}>Upload</button><input ref={file} type="file" accept=".xlsx" hidden onChange={upload} /><button type="button" onClick={reset} disabled={busy} className={button}>Reset to default</button></>}
        </div>
      </div>
      {msg && <p role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-semibold", msg.ok ? "border-edgreen/20 bg-edgreen-50 text-edgreen" : "border-edred/20 bg-edred-50 text-edred")}>{msg.text}</p>}

      <Card>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border-2)] px-5 py-3.5">
          <div className="min-w-[260px] flex-1">
            <h3 className="font-serif text-[17px] font-semibold text-ink">{name}, {profile === "plan" ? `AOP ${plan?.fy}` : `Actual ${monthsLabel(live, months)}`}</h3>
            <p className="mt-0.5 max-w-[130ch] text-[12.5px] text-ink-muted">{note}</p>
          </div>
          {canEdit ? dirty && <div className="flex gap-2"><button type="button" onClick={() => setTyped({})} disabled={busy} className={button}>Undo</button><button type="button" onClick={save} disabled={busy} className="h-9 rounded-lg bg-navy px-4 text-[13px] font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save changes"}</button></div>
            : <span className="pill pill-plain">View only</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="fm-table">
            <thead><tr><th>Expense head</th><th className="r">Company amount</th><th className="r w-[120px]">Share</th></tr></thead>
            <tbody>
              {BUCKETS.map((b) => {
                const own = heads.filter((h) => h.bucket === b);
                return own.length > 0 && (
                  <Fragment key={b}>
                    <tr className="bg-navy-50/40"><td className="font-semibold">{BUCKET_LABEL[b]}</td><td className="r font-semibold"><Money v={sum(own)} /></td><td className="r font-semibold">{part(sum(own))}</td></tr>
                    {own.map((h) => (
                      <tr key={h.code}>
                        <td className="!pl-7 text-ink-muted">{h.label}</td>
                        <td className="r">{canEdit ? <AmountInput label={h.label} value={amount(h)} disabled={busy} onChange={(v) => setTyped((t) => ({ ...t, [h.code]: v }))} /> : <Money v={amount(h)} />}</td>
                        <td className="r text-ink-muted">{part(amount(h))}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
              <tr className="total border-t-2 border-navy/20 bg-navy-50/60 font-bold"><td>Company total</td><td className="r"><Money v={all} /></td><td className="r">{part(all)}</td></tr>
            </tbody>
          </table>
        </div>
        {estimate >= 1 && (
          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-2)] px-5 py-3.5">
            <p className="min-w-[260px] flex-1 text-[13px] text-ink-muted"><b className="font-semibold text-ink"><Money v={estimate} /></b> of the administrative cost is an estimate, above what the CFO has approved on the department sheets.</p>
            {canEdit && <button type="button" onClick={approvedOnly} disabled={busy || dirty} className={button}>Use approved costs only</button>}
          </div>
        )}
      </Card>
    </div>
  );
}
