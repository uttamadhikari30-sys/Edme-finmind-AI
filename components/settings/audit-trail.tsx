"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { GROWTH_PROFILE, PLAN_STATUS } from "@/lib/aop/status";
import { APPROVERS, DEPARTMENTS, DEPT_COST_TITLE, deptLabel, unitOf } from "@/lib/dept-costs/model";
import { dayLabel } from "@/lib/dept-costs/timeline";
import { HEAD_ROWS } from "@/lib/pl/head-structure";
import { ROLE_LABEL } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { CAUSES } from "@/lib/variance";

export type AuditRow = {
  id: string;
  created_at: string;
  actor_email: string | null;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  entity: string | null;
  summary: string | null;
  metadata: Record<string, unknown> | null;
};

/** The area an entry belongs to, by the first word of its action. */
const AREA: Record<string, string> = {
  aop: "AOP", month: "Month Close", revenue: "Ledger", ledger: "Ledger", dept_cost: DEPT_COST_TITLE, cost_config: "Expense Heads", allocation: "Allocation Rules", variance: "Variance Explanations",
  client: "Clients", policies: "Policy List", dp: "Debtors & Payables", data_cuts: "Sales Teams", org: "Reporting Structure", user: "Users & Roles", dept_user: "Users & Roles", rules: "Rule Engine",
};
export const areaOf = (action: string) => AREA[action.split(".")[0]] ?? "Other";

const ROLE: Record<string, string> = { ...ROLE_LABEL, dept: "Department", hod: "Department approver" };
const LABEL: Record<string, string> = {
  from: "Earlier status", status: "New status", to: "New status", old_role: "Earlier role", new_role: "New role", full_name: "Name", target_name: "Person", target_email: "Email", hod_approved: "Approved by the head",
  due_on: "Due date", submit_by: "Departments submit by", head_by: "Heads approve by", cfo_by: "CFO approves by", limit_pct: "Limit in percent", reply_days: "Working days to reply", aop_inr: "AOP", amount_inr: "Amount", mds: "Managing Directors", heads: "Cost heads",
  le_future_revenue: "Revenue of the open months", plans_outstanding: "Plans not approved", below_target: "Below the target by", before: "Before the change", after: "After the change", actual_months: "Months of actuals", rate: "Percent of revenue",
};
const words = (key: string) => LABEL[key] ?? key.replace(/_inr$/, "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\b(aop|ebitda|cfo|ctc)\b/gi, (w) => w.toUpperCase());
/** Details kept as a code, in the words the rest of the app uses for them. */
const named = (list: Record<string, { label: string }>) => Object.fromEntries(Object.entries(list).map(([k, x]) => [k, x.label])), byId = (list: readonly { id: string; label: string }[]) => Object.fromEntries(list.map((x) => [x.id, x.label]));
const STATUS = named(PLAN_STATUS), CODE: Record<string, Record<string, string>> = {
  status: STATUS, from: STATUS, to: STATUS, stance: named(GROWTH_PROFILE), cause: CAUSES, role: ROLE, old_role: ROLE, new_role: ROLE, department: byId(DEPARTMENTS), approver: byId(APPROVERS),
  heads: Object.fromEntries(HEAD_ROWS.map((h) => [h.code, h.label])), profile: {}, kind: {},
};
const MONEY = /(^|_)(revenue|cost|amount|collected|brokerage|profit|ebitda|allocated|shortfall|target|total|inr)(_|$)/, ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const list = (items: ReactNode[]) => items.map((x, i) => <Fragment key={i}>{i > 0 && ", "}{x}</Fragment>);

/** One recorded value the way a person reads it. Null where there is nothing to read, such as an internal number. */
function valueOf(key: string, v: unknown): ReactNode {
  if (v === null || v === undefined || v === "" || (typeof v === "string" && ID.test(v))) return null;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return MONEY.test(key) ? <Money v={v} /> : v.toLocaleString("en-IN");
  if (typeof v === "string") return unitOf(v) ? deptLabel(v) : CODE[key] ? CODE[key][v] ?? words(v) : /^\d{4}-\d\d-\d\d$/.test(v) ? dayLabel(v) : /^\d{4}-\d\d-\d\dT/.test(v) ? when(v) : v;
  if (Array.isArray(v)) {
    const all = [...new Set(v.map((x) => (x && typeof x === "object" ? (x as { name?: string }).name : valueOf(key, x))).filter(Boolean))];
    return all.length ? <>{list(all.slice(0, 12))}{all.length > 12 && ` and ${all.length - 12} more`}</> : null;
  }
  const inside = Object.entries(v as object).map(([k, x]) => [k, valueOf(k, x)] as const).filter(([, x]) => x !== null);
  return inside.length ? list(inside.map(([k, x]) => <>{words(k)} {x}</>)) : null;
}
/** The reason someone gave, and the other details worth reading. */
export function readDetails(metadata: AuditRow["metadata"]) {
  const { note, reason, ...rest } = metadata ?? {};
  return { note: String(note ?? reason ?? "").trim(), facts: Object.entries(rest).map(([k, v]) => [words(k), valueOf(k, v)] as const).filter(([, v]) => v !== null) };
}

// A fixed format and time zone, so the server and the browser write the same text.
const FORMAT = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const when = (iso: string) => FORMAT.format(new Date(iso));

export default function AuditTrail({ rows, most }: { rows: AuditRow[]; /** The most entries the page reads at once. */ most: number }) {
  const [q, setQ] = useState(""), [area, setArea] = useState(""), [limit, setLimit] = useState(50);
  const areas = useMemo(() => [...new Set(rows.map((r) => areaOf(r.action)))].sort(), [rows]);
  const found = useMemo(() => {
    const wanted = q.trim().toLowerCase();
    return rows.filter((r) => (!area || areaOf(r.action) === area) && (!wanted || [r.summary, r.actor_name, r.actor_email, areaOf(r.action), readDetails(r.metadata).note].some((t) => t?.toLowerCase().includes(wanted))));
  }, [rows, q, area]), left = found.length - limit;

  return (
    <Card>
      <CardHeader title="Entries" tag={{ label: rows.length < most ? `${rows.length} recorded` : `Latest ${most}` }} right={<span className="text-[12.5px] text-ink-subtle">Entries cannot be changed or removed</span>} />
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(50); }} aria-label="Search the audit trail" placeholder="Search by person or description" className="min-w-[220px] flex-1 rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[13px] text-ink outline-none focus:border-navy" />
        {areas.length > 1 && ["", ...areas].map((a) => (
          <button key={a} type="button" aria-pressed={area === a} onClick={() => { setArea(a); setLimit(50); }} className={cn("rounded-md px-3 py-1.5 text-[12.5px] font-semibold", area === a ? "bg-navy text-white" : "text-ink-muted hover:text-navy")}>{a || "All"}</button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="fm-table">
          <thead><tr><th>Date</th><th className="max-sm:hidden">Person</th><th className="max-sm:hidden">Area</th><th>Entry</th></tr></thead>
          <tbody className="[&_td]:!align-top">
            {found.slice(0, limit).map((r) => {
              const { note, facts } = readDetails(r.metadata), who = r.actor_name || r.actor_email || "System";
              return (
                <tr key={r.id}>
                  <td className="max-sm:w-[104px] sm:whitespace-nowrap">{when(r.created_at)}</td>
                  <td className="whitespace-nowrap font-semibold text-ink max-sm:hidden">{who}{r.actor_role && <span className="block text-[12px] font-normal text-ink-subtle">{ROLE[r.actor_role.toLowerCase()] ?? r.actor_role}</span>}</td>
                  <td className="whitespace-nowrap max-sm:hidden">{areaOf(r.action)}</td>
                  <td className="text-ink sm:min-w-[280px]">
                    <span className="block text-[12px] text-ink-subtle sm:hidden">{who}, {areaOf(r.action)}</span>
                    {r.summary || "No description"}
                    {note && <span className="mt-0.5 block text-ink-muted">Note: {note}</span>}
                    {facts.length > 0 && (
                      <details className="mt-0.5">
                        <summary className="w-fit cursor-pointer text-[12.5px] text-ink-subtle hover:text-navy">Details</summary>
                        <dl className="mt-1 grid max-w-[720px] grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-[12.5px]">{facts.map(([label, v]) => <Fragment key={label}><dt className="text-ink-subtle">{label}</dt><dd className="break-words text-ink-muted">{v}</dd></Fragment>)}</dl>
                      </details>
                    )}
                  </td>
                </tr>
              );
            })}
            {found.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-ink-subtle">{rows.length ? "No entry matches the search." : "Nothing has been recorded yet."}</td></tr>}
          </tbody>
        </table>
      </div>
      {left > 0 && <button type="button" onClick={() => setLimit(limit + 50)} className="w-full px-5 py-3 text-[13px] font-semibold text-navy hover:underline">{`Show ${Math.min(50, left)} more${left > 50 ? ` of ${left}` : ""}`}</button>}
    </Card>
  );
}
