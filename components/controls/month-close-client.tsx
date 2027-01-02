"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { formatCurrencyLakhs } from "@/lib/currency";
import { DEPT_COST_TITLE } from "@/lib/dept-costs/model";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";
import { alongWith, nextToClose, spanOf, type CloseMonth, type CloseStatus, type CloseStep } from "@/lib/month-close";
import { ask } from "@/lib/ui/ask";
import { cn } from "@/lib/utils";

const STATE: Record<string, { label: string; pill: string }> = {
  closed: { label: "Closed", pill: "pill-green" }, ready: { label: "Ready for sign-off", pill: "pill-gold" }, open: { label: "Open", pill: "pill-navy" }, ahead: { label: "Not ended", pill: "pill-plain" },
};
const stateOf = (m: CloseMonth) => STATE[m.state === "open" && !m.ended ? "ahead" : m.state];
const DID: Record<CloseStep, string> = { ready: "Marked ready for sign-off", withdrawn: "Withdrawn from sign-off", closed: "Signed off and closed", reopened: "Reopened" };
/** The checklist. Each line is open while the month has a block that fits it. One with a page is shown in a year whose cost is entered there. */
const CHECKS: [string, RegExp, { name: string; href: string }?][] = [["The month has ended", /not ended/], ["Revenue is posted", /^Revenue/], ["Cost is posted", /^Cost/],
  ["Non payroll cost is frozen", /^Department cost/, { name: DEPT_COST_TITLE, href: "/department-costs" }], ["Payroll cost is frozen", /^Payroll cost/, { name: "Payroll Cost", href: "/salary-costs" }], ["No sample figures are left", /sample/], ["Every journal entry is posted", /journal .* not posted$/], ["Every journal entry balances", /journal .* not balance$/]];
const MAIN = "rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60", LINE = "rounded-lg border border-[var(--border)] bg-card px-4 py-2 text-[13px] font-semibold text-ink-muted hover:border-navy hover:text-navy disabled:opacity-60";
const and = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}` : l[0] ?? "");

export default function MonthCloseClient({ status: { months, can_prepare, can_sign } }: { status: CloseStatus }) {
  const router = useRouter(), next = nextToClose(months), last = [...months].reverse().find((m) => m.state === "closed");
  const [pick, setPick] = useState((next ?? last ?? months[0])?.id), [busy, setBusy] = useState<CloseStep | "">(""), [err, setErr] = useState("");
  const m = months.find((x) => x.id === pick), years = [...new Set(months.map((x) => yearOf(x.start)))];
  if (!m) return <Card><p className="px-5 py-10 text-center text-[13.5px] text-ink-muted">No months have been set up yet.</p></Card>;

  const waits = (x: CloseMonth, re: RegExp) => x.blocks.find((b) => re.test(b));
  const open = CHECKS.filter(([, re, page]) => !page || months.some((x) => yearOf(x.start) === yearOf(m.start) && waits(x, re))).map(([label, re, page]) => ({ label, page, block: waits(m, re) }));
  async function step(s: CloseStep) {
    const also = alongWith(months, m!, s), with_ = also.length ? ` ${spanOf(also)} ${also.length > 1 ? "are" : "is"} ${s === "ready" ? "marked ready" : s === "closed" ? "closed" : "reopened"} with it.` : "", sums = `Revenue ${formatCurrencyLakhs(m!.revenue)}, cost ${formatCurrencyLakhs(m!.cost)}.`;
    const q = {
      ready: { title: `Mark ${m!.label} ready for sign-off?`, text: `${sums}${with_} The CFO or the Owner signs it off. If its figures change before that, it has to be marked ready again.`, action: "Mark ready", note: { label: "Note for the CFO (optional)" } },
      withdrawn: { title: `Withdraw ${m!.label} from sign-off?`, text: "It can be marked ready again once it is corrected.", action: "Withdraw" },
      closed: { title: `Sign off and close ${m!.label}?`, text: `${sums}${with_} No one can change its entries until it is reopened.`, action: "Sign off and close", note: { label: "Note (optional)" } },
      reopened: { title: `Reopen ${m!.label}?`, text: `Its entries can be changed again, and it has to be signed off again.${with_}`, action: "Reopen", danger: true, note: { label: "Reason", required: true } },
    }[s];
    const answer = await ask(q);
    if (!answer) return;
    setBusy(s); setErr("");
    const res = await fetch("/api/finance/month-close", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ period: m!.id, step: s, note: answer.note }) }).catch(() => null);
    const out = res ? await res.json().catch(() => null) : null;
    setBusy("");
    if (!res?.ok) setErr(out?.error ?? "The server did not respond. Please try again.");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <section aria-label="The months" className="fm-glass rounded-[10px] px-5 py-4">
        <p className="text-[14px] font-semibold text-ink">{last ? `The books are closed up to ${last.label}.` : "No month has been closed yet."} {next && <span className="font-normal text-ink-muted">Next is {next.label}{next.state === "ready" ? ", which waits for sign-off" : ""}.</span>}</p>
        {years.map((y) => (
          <div key={y} className="mt-3">
            {years.length > 1 && <p className="mb-1.5 text-[12.5px] font-semibold text-ink-subtle">{y}</p>}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-12">
              {months.filter((x) => yearOf(x.start) === y).map((x) => (
                <button key={x.id} type="button" aria-pressed={x.id === m.id} onClick={() => { setPick(x.id); setErr(""); }} className={cn("rounded-lg border px-2.5 py-2 text-left", x.id === m.id ? "border-navy ring-1 ring-navy" : "border-[var(--border)] hover:border-navy")}>
                  <span className={cn("block text-[13px] font-semibold", x.ended ? "text-ink" : "text-ink-subtle")}>{x.label}</span>
                  <span className={`pill mt-1 ${stateOf(x).pill}`}>{x.state === "ready" ? "Ready" : stateOf(x).label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      <Card>
        <CardHeader title={m.label} right={<span className={`pill ${stateOf(m).pill}`}>{stateOf(m).label}</span>} />
        <div className="grid gap-x-10 gap-y-5 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <h4 className="text-[13px] font-semibold text-ink">Checklist</h4>
            <ul className="mt-2 divide-y divide-[var(--border-2)]">
              {open.map(({ label, block, page }) => (
                <li key={label} className="flex items-center gap-3 py-2 text-[13.5px]">
                  <span className={cn("min-w-0 flex-1", block ? "text-ink" : "text-ink-muted")}>{label}{block && /journal/.test(block) && <span className="block text-[12.5px] text-ink-subtle">{block}</span>}{block && page && (can_prepare || can_sign) && <Link href={`${page.href}?view=actual&year=${yearOf(m.start).slice(3, 7)}`} className="block text-[12.5px] font-semibold text-navy hover:underline">Open {page.name}</Link>}</span>
                  <span className={`pill ${block ? "pill-gold" : "pill-green"}`}>{block ? "Pending" : "Done"}</span>
                </li>
              ))}
            </ul>
            {(m.missing.length > 0 || m.unassigned > 0) && (
              <p className="mt-3 text-[12.5px] text-ink-muted"><b>Points to note:</b> {[m.missing.length > 0 && `${and(m.missing.slice(0, 6))}${m.missing.length > 6 ? ` and ${m.missing.length - 6} more` : ""} ${m.missing.length > 1 ? "have" : "has"} an AOP for this month and no revenue`, m.unassigned > 0 && `${m.unassigned} posted ${m.unassigned === 1 ? "line is" : "lines are"} not assigned to a vertical`].filter(Boolean).join(". ")}.</p>
            )}
          </div>
          <div>
            <dl className="grid grid-cols-3 gap-4">
              {([["Revenue", m.revenue], ["Cost", m.cost], ["EBITDA", m.revenue - m.cost]] as const).map(([label, v]) => <div key={label}><dt className="text-[12.5px] text-ink-subtle">{label}</dt><dd className="mt-0.5 font-mono text-[17px] font-semibold text-ink"><Money v={v} /></dd></div>)}
            </dl>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {can_prepare && m.ended && (m.state === "open" || (m.state === "ready" && m.moved)) && <button type="button" onClick={() => step("ready")} disabled={!!busy || m.blocks.length > 0} title={m.blocks.length ? "Finish the checklist first" : undefined} className={MAIN}>{busy === "ready" ? "Saving…" : m.moved ? "Mark ready again" : "Mark ready for sign-off"}</button>}
              {can_sign && m.state === "ready" && !m.mine && !m.moved && <button type="button" onClick={() => step("closed")} disabled={!!busy || m.blocks.length > 0} className={MAIN}>{busy === "closed" ? "Closing…" : "Sign off and close"}</button>}
              {can_prepare && m.state === "ready" && <button type="button" onClick={() => step("withdrawn")} disabled={!!busy} className={LINE}>{busy === "withdrawn" ? "Withdrawing…" : "Withdraw"}</button>}
              {can_sign && m.state === "closed" && <button type="button" onClick={() => step("reopened")} disabled={!!busy} className={`${LINE} hover:!border-edred hover:!text-[var(--red)]`}>{busy === "reopened" ? "Reopening…" : "Reopen"}</button>}
            </div>
            <p className="mt-2 text-[12.5px] text-ink-muted">
              {m.state === "ready" && m.moved ? "Its figures have changed since it was marked ready." : m.state === "ready" && m.mine ? "You marked it ready, so someone else signs it off." : m.state === "ready" && !can_sign ? "With the CFO for sign-off." : m.state === "closed" ? "Its entries are locked, and its figures are final." : !m.ended ? `The month ends on ${dayLabel(m.end)}.` : ""}
            </p>
            {err && <p role="alert" className="mt-2 text-[13px] font-semibold text-edred">{err}</p>}
          </div>
        </div>
        {m.history.length > 0 && (
          <div className="overflow-x-auto border-t border-[var(--border-2)]">
            <table className="fm-table">
              <thead><tr><th>Step</th><th>By</th><th>Date</th><th className="r">Revenue</th><th className="r">Cost</th><th>Note</th></tr></thead>
              <tbody>{m.history.map((h) => <tr key={h.at + h.step}><td className="whitespace-nowrap font-semibold text-ink">{DID[h.step]}</td><td className="whitespace-nowrap">{h.name ?? "—"}</td><td className="whitespace-nowrap">{dayLabel(istDate(h.at))}</td><td className="r"><Money v={h.revenue} /></td><td className="r"><Money v={h.cost} /></td><td className="min-w-[180px] text-ink-muted">{h.note ?? ""}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

const yearOf = (start: string) => { const y = Number(start.slice(0, 4)) - (start.slice(5, 7) < "04" ? 1 : 0); return `FY ${y}-${String(y + 1).slice(2)}`; };
