"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { X } from "lucide-react";
import { AmountInput } from "@/components/ui/amount-input";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import { planStatus } from "@/lib/aop/status";
import { DEPT_COST_TITLE } from "@/lib/dept-costs/model";
import { ask } from "@/lib/ui/ask";
import { useUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

export type OverheadLine = { category: "mid_office" | "back_office"; label: string; amount: number };
export type VerticalCost = {
  id: string; name: string; /** Where its AOP stands. */ status: string;
  /** Committed brokerage of the plan. */ brokerage: number;
  /** Payroll of its team, hiring and direct cost, with what departments charge to the vertical. */ ownCost: number;
  /** Mid office and support cost, entered here. */ lines: OverheadLine[];
  /** Its part of the same cost on the department sheets, and of the payroll Finance entered, by the Allocation Rules. */
  shared: Record<OverheadLine["category"], number>; payroll: Record<OverheadLine["category"], number>;
};

const QUIET = "rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy disabled:opacity-60";
const KINDS = [
  { key: "mid_office", title: "Mid Office Cost", sub: "Placement, claims and servicing teams that work for this vertical. Approved department cost is added automatically", add: "Add mid office cost" },
  { key: "back_office", title: "Support Expenses", sub: "Support teams and other support charged to this vertical. Approved department cost is added automatically", add: "Add support expense" },
] as const;
const sum = (list: OverheadLine[]) => list.reduce((t, l) => t + l.amount, 0);

/** Finance enters each vertical's mid office and support cost, and freezes it for all of them. */
export default function DirectCostClient({ fiscalYear, verticals, frozen, locked, canEdit }: { fiscalYear: string; verticals: VerticalCost[]; frozen: boolean; /** The whole AOP is frozen or approved. */ locked: boolean; canEdit: boolean }) {
  const router = useRouter(), [id, setId] = useState(verticals[0]?.id ?? ""), [draft, setDraft] = useState<Record<string, OverheadLine[]>>({});
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [kept, setKept] = useState<Record<string, OverheadLine[]>>({}); // just saved, shown until the page has been read again
  useEffect(() => setKept({}), [verticals]);
  useUnsaved(Object.keys(draft).length > 0);
  const v = verticals.find((x) => x.id === id) ?? verticals[0], lines = draft[v.id] ?? kept[v.id] ?? v.lines, approved = v.status === "approved", open = canEdit && !frozen && !locked && !approved;
  const edit = (next: OverheadLine[]) => { setDraft((d) => ({ ...d, [v.id]: next })); setMsg(null); };
  const set = (at: number, patch: Partial<OverheadLine>) => edit(lines.map((l, i) => (i === at ? { ...l, ...patch } : l)));
  const given = (k: OverheadLine["category"]) => v.shared[k] + v.payroll[k], overhead = sum(lines) + given("mid_office") + given("back_office"), ebitda = v.brokerage - v.ownCost - overhead;

  async function post(url: string, body: object): Promise<any | null> {
    setBusy(true); setMsg(null);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, ...body }) }).catch(() => null), out = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (res?.ok || res?.status === 409) router.refresh();
    if (res?.ok) return out ?? {};
    setMsg({ ok: false, text: out?.error ?? "The server did not respond. Please try again." });
    return null;
  }
  async function save() {
    const sent = lines, unit = v.id, out = await post("/api/aop/save-direct-costs", { business_unit_id: unit, lines: sent });
    if (!out) return;
    setKept((k) => ({ ...k, [unit]: sent.filter((l) => l.label.trim() || l.amount) }));
    setDraft((d) => { if (d[unit] !== sent) return d; const { [unit]: _, ...rest } = d; return rest; }); // anything typed meanwhile stays
    setMsg(out.warning ? { ok: false, text: out.warning } : { ok: true, text: `Mid office and support cost of ${v.name} is saved.` });
  }
  async function freeze(action: "freeze" | "reopen") {
    if (action === "freeze" && Object.keys(draft).length) return setMsg({ ok: false, text: "Save your changes before you freeze the cost." });
    if (!(await ask(action === "freeze"
      ? { title: `Freeze mid office and support cost for ${fiscalYear}?`, text: "Each Business Head will then see the full P&L, with this cost in it.", action: "Freeze" }
      : { title: `Reopen mid office and support cost for ${fiscalYear}?`, text: "The amounts can then be changed again, and Business Heads no longer see them.", action: "Reopen" }))) return;
    if (await post("/api/aop/freeze-overhead", { action })) setMsg({ ok: true, text: action === "freeze" ? "The cost is frozen. Business Heads now see the full P&L." : "The cost is open for changes again." });
  }

  const why = !canEdit ? "Finance enters this cost." : locked ? `The ${fiscalYear} AOP is locked. Reopen it in Board Review to change a cost.` : frozen ? "Mid office and support cost is frozen for every vertical. Reopen it to change an amount."
    : approved ? `The AOP of ${v.name} is approved. Return it for revision in Approvals to change its cost.` : "Business Heads do not see these amounts until you freeze them.";

  return (
    <div className="space-y-4">
      <section aria-label="Status" className="fm-glass flex flex-wrap items-center gap-3 rounded-[10px] px-5 py-3.5">
        <span className={cn("pill", frozen ? "pill-green" : "pill-navy")}>{frozen ? "Frozen" : "Open for entry"}</span>
        <p className="min-w-[240px] flex-1 text-[12.5px] text-ink-muted">{why}</p>
        {canEdit && !frozen && <button type="button" onClick={() => freeze("freeze")} disabled={busy} className="rounded-lg bg-navy px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-60">Freeze and show the full P&amp;L</button>}
        {canEdit && frozen && !locked && <button type="button" onClick={() => freeze("reopen")} disabled={busy} className={QUIET}>Reopen</button>}
      </section>

      <label className="flex flex-wrap items-center gap-3 text-[12.5px] font-semibold text-ink-muted">
        Vertical
        <select value={v.id} onChange={(e) => { setId(e.target.value); setMsg(null); }} className="rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[13px] font-semibold text-navy outline-none focus:border-navy">
          {verticals.map((x) => <option key={x.id} value={x.id}>{x.name}{draft[x.id] ? " (not saved)" : ""}</option>)}
        </select>
        <span className={cn("pill", planStatus(v.status).pill)}>{planStatus(v.status).label}</span>
      </label>

      <Stats>
        <Stat label="Committed brokerage" value={<Money v={v.brokerage} />} />
        <Stat label="Own cost" value={<Money v={v.ownCost} />} sub="Payroll, hiring, direct and departments" />
        <Stat label="Mid office and support" value={<Money v={overhead} />} />
        <Stat label="EBITDA" value={<Money v={ebitda} />} tone={ebitda < 0 ? "red" : undefined} />
        <Stat label="EBITDA margin" value={v.brokerage > 0 ? `${((ebitda / v.brokerage) * 100).toFixed(1)}%` : "—"} tone={ebitda < 0 ? "red" : undefined} />
      </Stats>

      <Card>
        <CardHeader title={`${v.name} mid office and support cost`} tag={{ label: fiscalYear }}
          right={open ? <button type="button" onClick={save} disabled={busy || !draft[v.id]} className="rounded-lg bg-navy px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-navy-800 disabled:opacity-60">{busy ? "Working…" : "Save cost"}</button> : <span className="pill pill-plain">View only</span>} />
        {msg && <div role="status" className={cn("border-b px-5 py-2.5 text-[13px] font-semibold", msg.ok ? "border-edgreen/20 bg-edgreen-50 text-edgreen" : "border-edred/20 bg-edred-50 text-edred")}>{msg.text}</div>}
        <CardBody className="space-y-5">
          {KINDS.map((k) => {
            const rows = lines.map((l, i) => ({ l, i })).filter((x) => x.l.category === k.key);
            return (
              <section key={k.key} aria-label={k.title}>
                <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
                  <div><h4 className="text-[13.5px] font-semibold text-ink">{k.title}</h4><p className="text-[12px] text-ink-muted">{k.sub}</p></div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[13px] font-semibold text-ink"><Money v={sum(rows.map((x) => x.l)) + given(k.key)} /></span>
                    {open && <button type="button" onClick={() => edit([...lines, { category: k.key, label: "", amount: 0 }])} className={QUIET}>{k.add}</button>}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="fm-table" style={{ minWidth: 420 }}>
                    <thead><tr><th>Cost Head</th><th className="r">Annual Cost</th>{open && <th aria-label="Remove" style={{ width: 46 }} />}</tr></thead>
                    <tbody>
                      {([["Payroll", v.payroll[k.key], "/salary-costs", "Payroll Cost"], ["Department cost", v.shared[k.key], "/department-costs", DEPT_COST_TITLE]] as const).map(([name, amount, href, from]) => amount > 0 && (
                        <tr key={name}>
                          <td><span className="font-semibold">{name}</span><span className="block text-[12px] text-ink-subtle">From <Link href={href} className="font-semibold text-navy hover:underline">{from}</Link>, shared by the <Link href="/allocation-rules" className="font-semibold text-navy hover:underline">Allocation Rules</Link></span></td>
                          <td className="r"><Money v={amount} /></td>
                          {open && <td />}
                        </tr>
                      ))}
                      {rows.map(({ l, i }) => (
                        <tr key={i}>
                          <td className="min-w-[200px]">{open ? <input value={l.label} maxLength={200} aria-label="Cost head" placeholder={k.title} onChange={(e) => set(i, { label: e.target.value })} className="w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12.5px] text-ink outline-none focus:border-navy" /> : <span className="font-semibold">{l.label || k.title}</span>}</td>
                          <td className="r">{open ? <AmountInput label={`Annual cost, ${l.label || k.title}`} value={l.amount} onChange={(amount) => set(i, { amount })} className="w-[130px]" /> : <Money v={l.amount} />}</td>
                          {open && <td><button type="button" onClick={() => edit(lines.filter((_, x) => x !== i))} aria-label={`Remove ${l.label || "this line"}`} title="Remove" className="rounded p-1 text-ink-subtle hover:text-edred"><X size={14} aria-hidden /></button></td>}
                        </tr>
                      ))}
                      {rows.length === 0 && !given(k.key) && <tr><td colSpan={open ? 3 : 2} className="py-4 text-center text-[12.5px] text-ink-subtle">No cost entered.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </CardBody>
      </Card>
    </div>
  );
}
