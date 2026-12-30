"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import { PercentInput } from "@/components/ui/amount-input";
import { createClient } from "@/lib/supabase/client";
import { ask, tell } from "@/lib/ui/ask";
import { askToLeave, useUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

type Purpose = "mis" | "aop";
type Method = "direct" | "percent" | "headcount" | "revenue";
type Rule = { id: string; org_id: string; name: string; source_account: string | null; source_type: "expense" | "revenue"; method: Method; is_active: boolean; priority: number; notes: string | null; purpose: Purpose; created_at?: string };
type Target = { id: string; rule_id: string; business_unit_id: string; weight: number };
type Account = { id: string; account_code: string; account_name: string; account_type: string };
type BU = { id: string; code: string; name: string };

const BOOK: Record<Purpose, string> = { mis: "MIS", aop: "AOP" }, other = (p: Purpose): Purpose => (p === "mis" ? "aop" : "mis");
const METHOD: Record<Method, string> = { percent: "Fixed percentages", direct: "One vertical", headcount: "Head count", revenue: "Revenue" };
const START = { name: "", account: "", method: "percent" as "percent" | "direct", to: "", notes: "" };
const NOT_SAVED = "The rule was not saved. Please try again. If this continues, check with your administrator that your access allows changes to allocation rules.";
const inp = "mt-1 w-full rounded-lg border border-[var(--border)] bg-card px-3 py-2 text-[13px] font-normal text-ink outline-none focus:border-navy";
const quiet = "text-[12.5px] font-semibold text-navy underline-offset-2 hover:underline disabled:opacity-60";

/** Fixed percentage rules. The first active one of a book shares approved common cost; a rule
 *  kept for one ledger account shares that account in the expense listings. */
export default function AllocationRulesClient({ orgId, rules, targets, accounts, bus, canEdit = true }: { orgId: string; rules: Rule[]; targets: Target[]; accounts: Account[]; bus: BU[]; canEdit?: boolean }) {
  const router = useRouter(), supabase = createClient();
  const [purpose, setPurpose] = useState<Purpose>("mis"), [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [form, setForm] = useState(START), [weights, setWeights] = useState<Record<string, number>>({}), [problem, setProblem] = useState("");
  const total = Object.values(weights).reduce((t, v) => t + (v || 0), 0), started = open && (!!form.name || !!form.to || total > 0);
  useUnsaved(started);

  const sorted = useMemo(() => [...rules].sort((a, b) => a.priority - b.priority || (a.created_at ?? "").localeCompare(b.created_at ?? "")), [rules]);
  const book = sorted.filter((r) => r.purpose === purpose), account = (id: string | null) => accounts.find((a) => a.id === id), unit = (id: string) => bus.find((b) => b.id === id);
  const next = (p: Purpose) => Math.max(0, ...rules.filter((r) => r.purpose === p).map((r) => r.priority)) + 1;

  /** Whether a rule has an effect, and why not. */
  function standing(r: Rule): { label: string; pill: string; why?: string } {
    const before = book.slice(0, book.indexOf(r)).some((x) => x.is_active && x.source_account === r.source_account);
    if (!r.is_active) return { label: "Paused", pill: "pill-plain" };
    if (r.source_type === "revenue") return { label: "Not used", pill: "pill-gold", why: "Revenue is posted to its own vertical" };
    if (r.source_account && purpose === "aop") return { label: "Not used", pill: "pill-gold", why: "The AOP has no ledger accounts" };
    if (before) return { label: "Not used", pill: "pill-gold", why: "An earlier rule applies" };
    if (!r.source_account && (r.method === "headcount" || r.method === "revenue")) return purpose === "aop" ? { label: "Not used", pill: "pill-gold", why: "Use the Support cost pools instead" } : { label: "In use", pill: "pill-green", why: "In the expense listings only" };
    return { label: "In use", pill: "pill-green" };
  }

  /** The rule goes in paused and is switched on once its percentages are saved, so it never applies half done. */
  async function add(rule: { name: string; source_account: string | null; method: Method; notes: string | null; purpose: Purpose }, to: { business_unit_id: string; weight: number }[]): Promise<boolean> {
    const made = await supabase.from("allocation_rules").insert({ org_id: orgId, source_type: "expense", is_active: false, priority: next(rule.purpose), ...rule }).select("id").maybeSingle();
    if (made.error || !made.data) return false;
    const id = (made.data as { id: string }).id;
    if (to.length) {
      const saved = await supabase.from("allocation_rule_targets").insert(to.map((t) => ({ rule_id: id, ...t }))).select("id");
      if (saved.error || saved.data?.length !== to.length) { await supabase.from("allocation_rules").delete().eq("id", id); return false; }
    }
    const on = await supabase.from("allocation_rules").update({ is_active: true }).eq("id", id).select("id");
    if (!on.error && on.data?.length) return true;
    await supabase.from("allocation_rules").delete().eq("id", id);
    return false;
  }

  async function run(work: () => Promise<boolean>, failed: string) {
    setBusy(true);
    const ok = await work().catch(() => false);
    setBusy(false);
    router.refresh();
    if (!ok) await tell("No change was made", failed);
    return ok;
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const name = form.name.trim(), to = form.method === "direct" ? (form.to ? [{ business_unit_id: form.to, weight: 100 }] : []) : Object.entries(weights).filter(([, w]) => w > 0).map(([business_unit_id, weight]) => ({ business_unit_id, weight }));
    if (!name) return setProblem("Enter a name for the rule.");
    if (form.method === "direct" && !to.length) return setProblem("Select the vertical that takes the cost.");
    if (form.method === "percent" && Math.abs(total - 100) > 0.01) return setProblem(`The percentages add up to ${+total.toFixed(2)}%. They must total 100%.`);
    setProblem("");
    if (await run(() => add({ name, source_account: purpose === "mis" ? form.account || null : null, method: form.method, notes: form.notes.trim() || null, purpose }, to), NOT_SAVED)) { setForm(START); setWeights({}); setOpen(false); }
  }
  const toggle = (r: Rule) => run(async () => { const q = await supabase.from("allocation_rules").update({ is_active: !r.is_active }).eq("id", r.id).select("id"); return !q.error && !!q.data?.length; }, `${r.name} was not changed. Please try again.`);
  async function remove(r: Rule) {
    if (!(await ask({ title: "Delete this allocation rule?", text: `${r.name}. The cost it shared then follows the next rule, or the Support cost pools.`, action: "Delete", danger: true }))) return;
    await run(async () => { const q = await supabase.from("allocation_rules").delete().eq("id", r.id).select("id"); return !q.error && !!q.data?.length; }, `${r.name} was not deleted. Please try again.`);
  }
  async function copy(r: Rule) {
    const p = other(r.purpose);
    if (!(await ask({ title: `Copy this rule to the ${BOOK[p]} book?`, text: `${r.name}. It is added after the rules already there.`, action: "Copy" }))) return;
    await run(() => add({ name: r.name, source_account: r.source_account, method: r.method, notes: r.notes, purpose: p }, targets.filter((t) => t.rule_id === r.id).map((t) => ({ business_unit_id: t.business_unit_id, weight: Number(t.weight) }))), `${r.name} was not copied. Please try again.`);
  }
  async function show(p: Purpose) {
    if (p === purpose || (started && !(await askToLeave()))) return;
    setPurpose(p); setOpen(false); setForm(START); setWeights({}); setProblem("");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Rule book of the fixed percentages" className="inline-flex rounded-lg border border-[var(--border)] bg-card p-1">
          {(["mis", "aop"] as Purpose[]).map((p) => (
            <button key={p} type="button" aria-pressed={purpose === p} onClick={() => show(p)} className={cn("rounded-md px-4 py-2 text-[13px] font-semibold", purpose === p ? "bg-navy text-white" : "text-ink-muted hover:text-navy")}>{BOOK[p]} ({rules.filter((r) => r.purpose === p).length})</button>
          ))}
        </div>
        <p className="min-w-[260px] flex-1 text-[12.5px] text-ink-muted">
          The first active rule shares {purpose === "mis" ? "this year's" : "next year's"} approved department cost marked Common Cost: Support. Without a rule, that cost follows the Support cost pools above.
          {purpose === "mis" && " A rule kept for one ledger account shares only that account, in Administrative Expenses and Payroll Cost."}
        </p>
      </div>

      <Card>
        <CardHeader title={`${BOOK[purpose]} rules`} tag={{ label: `${book.length} ${book.length === 1 ? "rule" : "rules"}`, tone: "navy" }}
          right={canEdit && <button type="button" onClick={() => setOpen((v) => !v)} className={cn("rounded-lg px-3 py-1.5 text-[12.5px] font-semibold", open ? "border border-[var(--border)] bg-card text-navy" : "bg-navy text-white")}>{open ? "Cancel" : "New rule"}</button>} />
        {open && canEdit && (
          <CardBody className="border-b border-[var(--border-2)]">
            <form onSubmit={create} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label className="text-[12.5px] font-semibold text-ink-muted">Rule name<input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Office rent by floor area" className={inp} /></label>
                {purpose === "mis" && (
                  <label className="text-[12.5px] font-semibold text-ink-muted">Applies to
                    <select value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value })} className={inp}>
                      <option value="">Department cost, and accounts without a rule</option>
                      {accounts.filter((a) => a.account_type === "expense").map((a) => <option key={a.id} value={a.id}>{a.account_code} · {a.account_name} only</option>)}
                    </select>
                  </label>
                )}
                <label className="text-[12.5px] font-semibold text-ink-muted">Shared by
                  <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as typeof form.method })} className={inp}><option value="percent">{METHOD.percent}</option><option value="direct">{METHOD.direct}</option></select>
                </label>
                {form.method === "direct" && (
                  <label className="text-[12.5px] font-semibold text-ink-muted">Vertical
                    <select value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} className={inp}><option value="">Select a vertical</option>{bus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                  </label>
                )}
              </div>
              {form.method === "percent" && (
                <fieldset>
                  <legend className="mb-1.5 flex w-full items-center text-[12.5px] font-semibold text-ink-muted">Share of each vertical<span className={cn("ml-auto font-mono", Math.abs(total - 100) < 0.01 ? "text-edgreen" : "text-gold")}>Total {+total.toFixed(2)}% of 100%</span></legend>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
                    {bus.map((b) => <label key={b.id} className="flex items-center justify-between gap-3 text-[13px] text-ink"><span className="truncate" title={b.name}>{b.name}</span><span className="whitespace-nowrap"><PercentInput label={`${b.name}, percent`} value={weights[b.id] ?? 0} onChange={(v) => setWeights((w) => ({ ...w, [b.id]: v }))} /> %</span></label>)}
                  </div>
                </fieldset>
              )}
              <label className="block text-[12.5px] font-semibold text-ink-muted">Notes<input value={form.notes} maxLength={300} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional" className={inp} /></label>
              {problem && <p role="status" className="text-[13px] font-semibold text-edred">{problem}</p>}
              <button type="submit" disabled={busy} className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save rule"}</button>
            </form>
          </CardBody>
        )}
        <CardBody className="overflow-x-auto p-0">
          {book.length === 0 ? <EmptyState title={`No fixed percentages in the ${BOOK[purpose]} book`} body="Common cost follows the Support cost pools above." /> : (
            <table className="fm-table" style={{ minWidth: 860 }}>
              <thead><tr><th>Order</th><th>Rule</th><th>Applies to</th><th>Shared by</th><th>Verticals</th><th>Status</th>{canEdit && <th>Action</th>}</tr></thead>
              <tbody>
                {book.map((r, i) => {
                  const t = targets.filter((x) => x.rule_id === r.id).sort((a, b) => Number(b.weight) - Number(a.weight)), a = account(r.source_account), s = standing(r);
                  return (
                    <tr key={r.id}>
                      <td className="font-mono">{i + 1}</td>
                      <td className="font-semibold text-ink">{r.name}{r.notes && <span className="block max-w-[260px] text-[11.5px] font-normal text-ink-subtle">{r.notes}</span>}</td>
                      <td className="text-ink-muted">{a ? `${a.account_code} · ${a.account_name}` : r.source_account ? "One ledger account" : purpose === "mis" ? "Department cost, and accounts without a rule" : "Department cost"}</td>
                      <td>{METHOD[r.method] ?? r.method}</td>
                      <td className="max-w-[300px] text-[12px] text-ink-muted">{!t.length ? "—" : r.method === "direct" ? unit(t[0].business_unit_id)?.name ?? "—" : t.map((x) => `${unit(x.business_unit_id)?.code ?? "Inactive"} ${+Number(x.weight).toFixed(2)}%`).join(", ")}</td>
                      <td><span className={cn("pill", s.pill)}>{s.label}</span>{s.why && <span className="mt-0.5 block text-[11.5px] text-ink-subtle">{s.why}</span>}</td>
                      {canEdit && (
                        <td><div className="flex flex-wrap gap-x-3 gap-y-1">
                          <button type="button" disabled={busy} onClick={() => toggle(r)} className={quiet}>{r.is_active ? "Pause" : "Activate"}</button>
                          {!r.source_account && <button type="button" disabled={busy} onClick={() => copy(r)} className={quiet}>Copy to {BOOK[other(r.purpose)]}</button>}
                          <button type="button" disabled={busy} onClick={() => remove(r)} className={cn(quiet, "text-edred")}>Delete</button>
                        </div></td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
