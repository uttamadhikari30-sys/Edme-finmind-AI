"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import AopPl, { firstView, type PlView } from "@/components/aop/pl-view";
import { AmountInput, PercentInput } from "@/components/ui/amount-input";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { costed, hiringCost, mergeCosts, newCost, type CostLine } from "@/lib/aop/cost-line";
import { monthNames } from "@/lib/aop/plan-year";
import { deptStatus, sumCost, type PlanCost } from "@/lib/aop/plan-costs";
import { DEPT_COST_TITLE, deptLabel } from "@/lib/dept-costs/model";
import { downloadBlob } from "@/lib/export";
import { kindOf, type Pay } from "@/lib/pl/kinds";
import UnitName from "@/components/ui/unit-name";
import { useUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

export type { CostLine } from "@/lib/aop/cost-line";

const QUIET = "rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy disabled:opacity-60";
const NAME = "w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12.5px] text-ink outline-none focus:border-navy";
const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const read = async (res: Response) => res.json().catch(() => ({ error: "The server did not respond. Please try again." }));

export default function CostPlannerClient({ fiscalYear, businessUnitId, verticalName, committedBrokerage, paperImpact, feesByRate, deptCosts, team, midOffice, support, overheadFrozen, initialLines, canEdit = true }: {
  fiscalYear: string; businessUnitId?: string; verticalName: string; committedBrokerage: number;
  /** Part of committed brokerage that comes from the consultation paper. */ paperImpact: number;
  /** Distribution fees, which a Retail vertical pays out of it, by the rate in the Rule Engine. */ feesByRate: number;
  /** Entered by departments and marked direct to this vertical. */ deptCosts: PlanCost[];
  /** Payroll of the people it has today, as Finance entered it on Payroll Cost. Missing until then. */ team?: Pay;
  midOffice: number; support: number; overheadFrozen: boolean; initialLines: CostLine[]; canEdit?: boolean;
}) {
  const router = useRouter(), file = useRef<HTMLInputElement>(null);
  const [lines, setLines] = useState<CostLine[]>(initialLines.length || !canEdit ? initialLines : [newCost("hiring")]), [saved, setSaved] = useState(lines);
  const [busy, setBusy] = useState<"" | "save" | "file">(""), [msg, setMsg] = useState<{ ok: boolean; text: string; list?: string[] } | null>(null), [view, setView] = useState<PlView | null>(null);
  useUnsaved(lines !== saved);
  const edit = (f: (ls: CostLine[]) => CostLine[], say: typeof msg = null) => { setLines(f); setMsg(say); };
  const set = (at: number, patch: Partial<CostLine>) => edit((ls) => ls.map((l, i) => (i === at ? costed({ ...l, ...patch }) : l)));

  const months = monthNames(fiscalYear), of = (category: CostLine["category"]) => lines.map((l, i) => ({ l, i })).filter((x) => x.l.category === category), hiring = of("hiring"), direct = of("direct");
  const sum = (list: { l: CostLine }[], f: (l: CostLine) => number = (l) => l.amount) => list.reduce((t, x) => t + f(x.l), 0), fromDepts = sumCost(deptCosts), payroll = team ? team.fixed + team.variable : 0;
  // Fees that the vertical enters itself take the place of the rate (isFee in lib/aop/plan-costs.ts).
  const typedFees = sum(direct.filter((x) => kindOf(x.l.label, "expense") === "fees"));

  async function download() {
    setBusy("file"); setMsg(null);
    const res = await fetch("/api/aop/cost-file", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vertical: verticalName, fiscal_year: fiscalYear, lines }) }).catch(() => null);
    setBusy("");
    if (!res?.ok) return setMsg({ ok: false, text: res ? (await read(res)).error : "The file could not be prepared. Please try again." });
    downloadBlob(await res.blob(), `${verticalName} ${fiscalYear} cost plan.xlsx`);
  }
  async function upload(f: File) {
    setBusy("file"); setMsg(null);
    const body = new FormData(); body.append("file", f); body.append("fiscal_year", fiscalYear);
    const res = await fetch("/api/aop/cost-file", { method: "POST", body }).catch(() => null), out = res ? await read(res) : { error: "The file could not be sent. Please try again." };
    setBusy(""); if (file.current) file.current.value = "";
    if (!out.ok) return setMsg({ ok: false, text: out.errors ? "The file was not used. Correct these rows and upload it again." : out.error, list: out.errors });
    const done = mergeCosts(lines, out.rows);
    if (!done.added && !done.changed) return setMsg({ ok: true, text: "The file matches the cost plan. Nothing was changed." });
    edit(() => done.lines, { ok: true, text: `${[done.changed && `${many(done.changed, "line")} changed`, done.added && `${many(done.added, "line")} added`].filter(Boolean).join(" and ")} from the file. Check the cost plan and save it.` });
  }
  async function save() {
    const was = lines, sent = lines.filter((l) => l.label.trim() || l.amount), nameless = sent.find((l) => !l.label.trim());
    if (nameless) return setMsg({ ok: false, text: nameless.category === "hiring" ? "Enter a role for each hiring line." : "Enter a cost head for each direct cost." });
    setBusy("save"); setMsg(null);
    const res = await fetch("/api/aop/save-costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, business_unit_id: businessUnitId, lines: sent }) }).catch(() => null);
    const out = res ? await read(res) : { error: "The cost plan could not be sent. Please try again." };
    setBusy("");
    if (!out.ok) return setMsg({ ok: false, text: out.error });
    setSaved(sent); setLines((cur) => (cur === was ? sent : cur));
    setMsg({ ok: true, text: `The cost plan is saved with ${many(out.lines, "line")}.` });
    router.refresh();
  }

  const name = (l: CostLine, i: number, what: string, hint: string) =>
    canEdit ? <input value={l.label} maxLength={200} aria-label={what} placeholder={hint} onChange={(e) => set(i, { label: e.target.value })} className={NAME} /> : <span className="font-semibold">{l.label || "—"}</span>;
  const amount = (l: CostLine, i: number, k: "ctc_fixed" | "ctc_variable" | "amount", what: string) =>
    canEdit ? <AmountInput label={`${what}, ${l.label || "new line"}`} value={l[k]} onChange={(v) => set(i, { [k]: v })} /> : <Money v={l[k]} />;
  const remove = (l: CostLine, i: number) => canEdit && (
    <td><button type="button" onClick={() => edit((ls) => ls.filter((_, x) => x !== i))} aria-label={`Remove ${l.label || "this line"}`} title="Remove" className="rounded p-1 text-ink-subtle hover:text-edred"><X size={14} aria-hidden /></button></td>
  );

  return (
    <div className="space-y-4">
      {/* Mid office and support show once Finance has frozen them. */}
      <AopPl
        title={`${verticalName} AOP P&L, ${fiscalYear}`}
        view={view ?? firstView(paperImpact)} onView={setView}
        figures={{ before: committedBrokerage - paperImpact, impact: paperImpact, fees: typedFees || feesByRate, team: payroll, hiring: sum(hiring), direct: sum(direct) - typedFees, dept: fromDepts, midOffice: overheadFrozen ? midOffice : null, support: overheadFrozen ? support : null }}
        note={overheadFrozen ? undefined : "Contribution Margin 2 and EBITDA follow once Finance freezes mid office cost and support expenses."}
      />

      <Card>
        <CardHeader
          title={`${verticalName} cost plan`} tag={{ label: many(sum(hiring, (l) => l.headcount * (l.label || l.amount ? 1 : 0)), "new hire") }}
          right={canEdit ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <input ref={file} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
              <button type="button" onClick={download} disabled={!!busy} className={QUIET}>Download Excel</button>
              <button type="button" onClick={() => file.current?.click()} disabled={!!busy} className={QUIET}>{busy === "file" ? "Working…" : "Upload Excel"}</button>
              <button type="button" onClick={save} disabled={!!busy || lines === saved} className="rounded-lg bg-navy px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-navy-800 disabled:opacity-60">{busy === "save" ? "Saving…" : "Save cost plan"}</button>
            </div>
          ) : (
            <div className="flex items-center gap-2">{lines.length > 0 && <button type="button" onClick={download} disabled={!!busy} className={QUIET}>Download Excel</button>}<span className="pill pill-plain">View only</span></div>
          )}
        />
        {msg && (
          <div role="status" className={cn("border-b px-5 py-2.5 text-[13px] font-semibold", msg.ok ? "border-edgreen/20 bg-edgreen-50 text-edgreen" : "border-edred/20 bg-edred-50 text-edred")}>
            {msg.text}{msg.list && <ul className="mt-1 list-disc pl-5 font-normal">{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}
          </div>
        )}
        <CardBody className="space-y-5">
          <Section title="Payroll of the Present Team" subtitle="Everyone the vertical employs today. Finance enters it on Payroll Cost" total={payroll}>
            <table className="fm-table" style={{ minWidth: 420 }}>
              <thead><tr><th>Team</th><th className="r">Fixed Pay</th><th className="r">Variable Pay</th><th className="r">Total CTC</th></tr></thead>
              <tbody>{team ? <tr><td className="font-semibold"><UnitName name={verticalName} /></td><td className="r"><Money v={team.fixed} /></td><td className="r"><Money v={team.variable} /></td><td className="r font-semibold"><Money v={payroll} /></td></tr> : <EmptyRow cols={4} text={`Finance has not entered the ${fiscalYear} payroll of this vertical yet.`} />}</tbody>
            </table>
          </Section>

          <Section title="New Hiring" subtitle="Head count × yearly CTC of one person, from the month they join" total={sum(hiring)} add={canEdit && { label: "Add role", go: () => edit((ls) => [...ls, newCost("hiring")]) }}>
            <table className="fm-table" style={{ minWidth: 880 }}>
              <thead><tr><th>Role</th><th className="r">Head Count</th><th>Joining Month</th><th className="r">Fixed CTC</th><th className="r">Variable CTC</th><th className="r">Total CTC</th><th className="r">{fiscalYear} Cost</th>{canEdit && <th aria-label="Remove" style={{ width: 46 }} />}</tr></thead>
              <tbody>
                {hiring.map(({ l, i }) => (
                  <tr key={i}>
                    <td className="min-w-[200px]">{name(l, i, "Role", "Relationship Manager")}</td>
                    <td className="r">{canEdit ? <PercentInput label={`Head count, ${l.label || "new line"}`} value={l.headcount} max={1e5} onChange={(v) => set(i, { headcount: Math.round(v) })} /> : l.headcount}</td>
                    <td>
                      {canEdit ? (
                        <select aria-label={`Joining month, ${l.label || "new line"}`} value={l.start_month} onChange={(e) => set(i, { start_month: Number(e.target.value) })} className="rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12.5px] text-ink outline-none focus:border-navy">
                          {months.map((m, x) => <option key={m} value={x + 1}>{m}</option>)}
                        </select>
                      ) : months[l.start_month - 1]}
                    </td>
                    <td className="r">{amount(l, i, "ctc_fixed", "Fixed CTC")}</td>
                    <td className="r">{amount(l, i, "ctc_variable", "Variable CTC")}</td>
                    <td className="r text-ink-muted"><Money v={l.ctc_annual} /></td>
                    <td className="r font-semibold"><Money v={l.amount} />{l.start_month > 1 && l.amount > 0 && <span className="block font-sans text-[12px] font-normal text-ink-subtle">Full year <Money v={hiringCost(l.headcount, l.ctc_annual, 1)} /></span>}</td>
                    {remove(l, i)}
                  </tr>
                ))}
                {hiring.length === 0 && <EmptyRow cols={canEdit ? 8 : 7} text="No new hiring planned." />}
              </tbody>
            </table>
          </Section>

          <Section title="Direct Costs" subtitle={feesByRate > 0 ? "Rent, travel, utilities and other costs of the vertical. Distribution fees are added by the rate in the Rule Engine; enter them here only to use your own amount" : "Rent, travel, utilities and other costs of the vertical"} total={sum(direct)} add={canEdit && { label: "Add direct cost", go: () => edit((ls) => [...ls, newCost("direct")]) }}>
            <table className="fm-table" style={{ minWidth: 420 }}>
              <thead><tr><th>Cost Head</th><th className="r">Annual Amount</th>{canEdit && <th aria-label="Remove" style={{ width: 46 }} />}</tr></thead>
              <tbody>
                {direct.map(({ l, i }) => (
                  <tr key={i}>
                    <td className="min-w-[200px]">{name(l, i, "Cost head", "Branch rent, travel")}</td>
                    <td className="r">{amount(l, i, "amount", "Annual amount")}</td>
                    {remove(l, i)}
                  </tr>
                ))}
                {direct.length === 0 && <EmptyRow cols={canEdit ? 3 : 2} text="No direct costs entered." />}
              </tbody>
            </table>
          </Section>

          <Section title="Direct Costs from Departments" subtitle="The Sales Team cost of this vertical, and cost that departments mark direct to it. Each is changed on its own sheet." total={fromDepts}>
            <table className="fm-table" style={{ minWidth: 640 }}>
              <thead><tr><th>Department</th><th>Vendor</th><th>Expense Head</th><th>Approval</th><th className="r">Annual Amount</th></tr></thead>
              <tbody>
                {deptCosts.map((c, i) => (
                  <tr key={i}>
                    <td className="font-semibold">{deptLabel(c.dept!.id)}</td>
                    <td>{c.dept!.vendor ?? "—"}</td>
                    <td className="text-ink-muted">{c.dept!.head ?? (c.dept!.status === "submitted" ? "Detail opens after the department's head approves" : "Not submitted yet")}</td>
                    <td><span className={cn("pill", c.dept!.status === "approved" ? "pill-green" : "pill-gold")}>{deptStatus(c.dept!.id, c.dept!.status)}</span></td>
                    <td className="r font-semibold"><Money v={c.amount} /></td>
                  </tr>
                ))}
                {deptCosts.length === 0 && <EmptyRow cols={5} text="No department has marked a cost direct to this vertical." />}
              </tbody>
            </table>
          </Section>
        </CardBody>
      </Card>
      <p className="text-[12.5px] text-ink-muted">
        {canEdit ? <>Enter the Sales Team cost of this vertical on <a href="/department-costs" className="font-semibold text-navy hover:underline">{DEPT_COST_TITLE}</a>; it is added here by itself. Leave out the payroll of the present team, and anything a department has already charged to this vertical. Mid office and support cost is entered by Finance.</> : "The Business Head enters new hiring and direct costs. Finance adds mid office and support cost after the plan is submitted."}
      </p>
    </div>
  );
}

function Section({ title, subtitle, total, add, children }: { title: string; subtitle: string; total: number; add?: false | { label: string; go: () => void }; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h4 className="text-[13.5px] font-semibold text-ink">{title}</h4>
          <p className="text-[12.5px] text-ink-muted">{subtitle}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-[13px] font-semibold text-ink"><Money v={total} /></span>
          {add && <button type="button" onClick={add.go} className={QUIET}>{add.label}</button>}
        </div>
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}
const EmptyRow = ({ cols, text }: { cols: number; text: string }) => <tr><td colSpan={cols} className="py-4 text-center text-[12.5px] text-ink-subtle">{text}</td></tr>;
