"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AmountInput } from "@/components/ui/amount-input";
import { Card } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { CATEGORY_LABEL } from "@/lib/allocation/model";
import { ask } from "@/lib/ui/ask";
import { ASSISTANT } from "@/lib/ui/assistant";
import { useUnsaved } from "@/lib/ui/unsaved";
import { headAmounts, rupeesToPct, type CostConfig } from "@/lib/pl/cost-config";
import { COST_HEADS, headName, type CostHead } from "@/lib/pl/cost-control";
import { ALL_MONTHS, DEPT_COMMON_LEAF, DEPT_MID_LEAF, deptTotal, hasPay, planIsEstimate, planYears } from "@/lib/pl/head-data";
import { PAYROLL_COST } from "@/lib/pl/month-cost";
import { cn } from "@/lib/utils";

const button = "h-9 whitespace-nowrap rounded-lg border border-[var(--border)] bg-card px-3.5 text-[13px] font-semibold text-ink-muted hover:border-navy hover:text-navy disabled:opacity-50";
const OFFICES = ["mid", "support"] as const, headsOf = (office: (typeof OFFICES)[number]) => COST_HEADS.filter((h) => h.bucket === office);

/** Finance sets here what Mid Office and Support cost is made of: one setting for the AOP, the Latest Estimate and MIS
 *  Actual. Until the AOP is approved, the amounts are its cost; the others divide their own cost in the same shares. */
export default function ExpenseHeadsClient({ cost, canEdit }: { cost: CostConfig; canEdit: boolean }) {
  const router = useRouter(), [typed, setTyped] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), file = useRef<HTMLInputElement>(null);
  // A saved change shows at once; router.refresh() brings the rest.
  const [live, setLive] = useState(cost);
  useEffect(() => setLive(cost), [cost]);
  const dirty = Object.keys(typed).length > 0;
  useUnsaved(dirty);

  const { fy } = planYears(live), now = headAmounts("plan", live), given = !planIsEstimate(live); // given: the approved AOP has the total
  const amount = (h: CostHead) => typed[h.code] ?? now[h.code] ?? 0, sum = (list: CostHead[]) => list.reduce((t, h) => t + amount(h), 0);
  // Other cost until the AOP is approved: what stands above the sheets the CFO has approved is an estimate.
  const sheets = deptTotal("aop_plan", ALL_MONTHS, live), approved = sheets.mid + sheets.common, estimate = given || approved < 1 ? 0 : (now[DEPT_MID_LEAF] ?? 0) + (now[DEPT_COMMON_LEAF] ?? 0) - approved;

  async function post(url: string, init: RequestInit, done: (out: any) => string) {
    setBusy(true); setMsg(null);
    const res = await fetch(url, init).catch(() => null), out = res ? await res.json().catch(() => ({})) : null;
    setBusy(false);
    if (!res?.ok) return setMsg({ ok: false, text: out?.error ?? "The server could not be reached. Check your connection and try again." });
    setTyped({}); setMsg({ ok: true, text: done(out) }); router.refresh();
    return true;
  }
  /** Payroll, travel and other cost each have one total in MIS, Front Office included. So the heads of a kind are
   *  stored together, those not changed here at the amount they have. */
  async function store(set: Record<string, number>, text: string) {
    const kinds = new Set(COST_HEADS.filter((h) => set[h.code] !== undefined).map((h) => h.cat)), amounts = Object.fromEntries(COST_HEADS.filter((h) => kinds.has(h.cat)).map((h) => [h.code, set[h.code] ?? now[h.code] ?? 0]));
    if (await post("/api/cost-config/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ heads: Object.entries(amounts).map(([code, a]) => ({ code, amount: a })) }) }, () => text))
      setLive((was) => ({ ...was, plan: { ...was.plan, ...Object.fromEntries(Object.entries(amounts).map(([code, a]) => [code, rupeesToPct("plan", a, was)])) } }));
  }
  const save = () => store(typed, `The expense heads are saved. Every P&L of ${fy} and ${ASSISTANT} now use them.`);
  async function approvedOnly() {
    if (await ask({ title: "Remove the remaining estimate?", text: "Mid Office and Support cost other than payroll and travel will be what the CFO has approved on the department sheets. Profit will change by the amount removed.", action: "Remove estimate" }))
      await store({ [DEPT_MID_LEAF]: sheets.mid, [DEPT_COMMON_LEAF]: sheets.common }, "The estimate is removed. The cost other than payroll and travel is now what the CFO has approved.");
  }
  async function reset() {
    if (!(await ask({ title: "Reset the expense heads?", text: `Every expense head of ${fy} returns to the standard split. This cannot be undone.`, action: "Reset", danger: true }))) return;
    if (await post("/api/cost-config/reset", { method: "POST" }, () => "The expense heads are back at the standard split.")) setLive((was) => ({ ...was, plan: {} }));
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
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="min-w-[260px] max-w-[130ch] flex-1 text-[13px] text-ink-muted">
          {given ? `The ${fy} AOP is approved. Its Mid Office and Support cost stays the same; the heads divide it.` : `Company amounts for the whole of ${fy}. They are the Mid Office and Support cost of the AOP until it is approved.`} The Latest Estimate and MIS Actual divide their own cost in the same shares.
          {hasPay("aop_plan", live) && ` Payroll entered on ${PAYROLL_COST} stays as entered, and is divided between its heads.`}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canEdit && dirty && <><button type="button" onClick={() => setTyped({})} disabled={busy} className={button}>Undo</button><button type="button" onClick={save} disabled={busy} className="h-9 rounded-lg bg-navy px-4 text-[13px] font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save changes"}</button></>}
          <a href="/api/export/cost-config-template" download className={cn(button, "flex items-center")}>Template</a>
          {canEdit ? <><button type="button" onClick={() => file.current?.click()} disabled={busy} className={button}>Upload</button><input ref={file} type="file" accept=".xlsx" hidden onChange={upload} /><button type="button" onClick={reset} disabled={busy} className={button}>Reset to default</button></>
            : <span className="pill pill-plain">View only</span>}
        </div>
      </div>
      {msg && <p role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-semibold", msg.ok ? "border-edgreen/20 bg-edgreen-50 text-edgreen" : "border-edred/20 bg-edred-50 text-edred")}>{msg.text}</p>}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {OFFICES.map((office) => {
          const heads = headsOf(office), all = sum(heads), part = (v: number) => (all > 0 ? `${((v / all) * 100).toFixed(1)}%` : "—");
          return (
            <Card key={office}>
              <table className="fm-table">
                <thead><tr><th className="!text-[15px]">{CATEGORY_LABEL[office]}</th><th className="r hi">AOP {fy}</th><th className="r w-[96px]">Share</th></tr></thead>
                <tbody>
                  {heads.map((h) => (
                    <tr key={h.code}>
                      <td className="text-ink">{headName(h.code)}</td>
                      <td className="r hi">{canEdit ? <AmountInput label={`${CATEGORY_LABEL[office]}, ${headName(h.code)}`} value={amount(h)} disabled={busy} onChange={(v) => setTyped((t) => ({ ...t, [h.code]: v }))} /> : <Money v={amount(h)} />}</td>
                      <td className="r text-ink-muted">{part(amount(h))}</td>
                    </tr>
                  ))}
                  <tr className="total border-t-2 border-navy/20 bg-navy-50/60 font-bold"><td>Total</td><td className="r hi"><Money v={all} /></td><td className="r">{part(all)}</td></tr>
                </tbody>
              </table>
            </Card>
          );
        })}
      </div>
      {estimate >= 1 && (
        <Card><div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <p className="min-w-[260px] flex-1 text-[13px] text-ink-muted"><b className="font-semibold text-ink"><Money v={estimate} /></b> of the cost other than payroll and travel is an estimate, above what the CFO has approved on the department sheets.</p>
          {canEdit && <button type="button" onClick={approvedOnly} disabled={busy || dirty} className={button}>Use approved costs only</button>}
        </div></Card>
      )}
    </div>
  );
}
