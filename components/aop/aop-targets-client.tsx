"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardHeader } from "@/components/ui/card";
import { AmountInput, PercentInput } from "@/components/ui/amount-input";
import Money from "@/components/ui/money";
import { growthOn, type Base } from "@/lib/aop/base";
import { beforeCost, planStatus } from "@/lib/aop/status";
import { bridgeOf, shortOf, spread, type Keep, type TargetHeader } from "@/lib/aop/targets";
import { formatCurrencyLakhs } from "@/lib/currency";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";
import { ask } from "@/lib/ui/ask";
import { useUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

export type TargetRow = { id: string; code: string; name: string; /** This year's Latest Estimate revenue. */ base: number; /** Committed brokerage of the plan so far. */ plan: number; status: string; keep: Keep | null; target: number };

const BTN = "rounded-lg px-4 py-2 text-[13px] font-semibold disabled:opacity-60", LINE = `${BTN} border border-[var(--border)] bg-card text-ink-muted hover:border-navy hover:text-navy`;
const signed = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`), one = (v: number) => Math.round(v * 10) / 10;
const none = <span className="text-ink-subtle">—</span>;

export default function AopTargetsClient({ fiscalYear, basisYear, rows, estimate, step, header, start, planProfit, uncosted, canEdit, locked }: {
  fiscalYear: string; basisYear: string; rows: TargetRow[]; estimate: Base; /** Amounts are allocated in steps of this many rupees. */ step: number;
  /** What is saved; null until the first time. */ header: TargetHeader | null; start: { revenue: number; ebitda: number };
  /** EBITDA of the plans so far. */ planProfit: number; /** Plans still without mid office and support cost. */ uncosted: number; canEdit: boolean; /** The AOP is frozen or approved. */ locked: boolean;
}) {
  const router = useRouter(), [revenue, setRevenue] = useState(start.revenue), [profit, setProfit] = useState(start.ebitda), [given, setGiven] = useState<Record<string, number>>(() => Object.fromEntries(rows.map((r) => [r.id, r.target])));
  const [busy, setBusy] = useState(""), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const can = canEdit && !locked, issued = !!header?.issuedAt, dirty = revenue !== start.revenue || profit !== start.ebitda || rows.some((r) => given[r.id] !== r.target);
  useUnsaved(can && dirty);

  const sum = (f: (r: TargetRow) => number) => rows.reduce((t, r) => t + f(r), 0), allocated = sum((r) => given[r.id]), left = Math.round(revenue - allocated), plan = sum((r) => r.plan);
  const bridge = new Map(rows.map((r) => [r.id, bridgeOf(given[r.id], r.base, r.keep ?? undefined)])), known = rows.filter((r) => bridge.get(r.id));
  const add = (k: "renewals" | "paper" | "fresh") => known.reduce((t, r) => t + bridge.get(r.id)![k], 0), renewals = add("renewals"), paper = add("paper"), fresh = add("fresh"), whole = Math.max(1, renewals + paper + fresh);
  const allocate = (weights: number[]) => { const parts = spread(revenue, weights, step); setGiven(Object.fromEntries(rows.map((r, i) => [r.id, parts[i]]))); };
  const say = (v: number) => formatCurrencyLakhs(v);

  async function save(issue: boolean) {
    if (issue) {
      const over = left < 0 ? ` The vertical targets add up to ${say(-left)} more than the company target.` : "";
      if (!(await ask({ title: issued ? `Issue the changed ${fiscalYear} targets?` : `Issue the ${fiscalYear} targets to the Business Heads?`, text: `Each Business Head sees the target of their own vertical in the AOP Builder and plans against it.${over}`, action: "Issue targets" }))) return;
    }
    setBusy(issue ? "issue" : "save"); setMsg(null);
    const res = await fetch("/api/aop/targets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, version: header?.version ?? 0, revenue, ebitda: profit, lines: rows.map((r) => ({ unit: r.id, revenue: given[r.id] })), issue }) }).catch(() => null);
    const out = res ? await res.json().catch(() => null) : null;
    setBusy("");
    if (!res?.ok) return setMsg({ ok: false, text: out?.error ?? "The server did not respond. Please try again." });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <section aria-label="Company target" className="fm-glass rounded-[10px] px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <span className={cn("pill", issued ? "pill-green" : header ? "pill-gold" : "pill-plain")}>{issued ? "Issued" : header ? "Draft" : "Not set"}</span>
          <p className="min-w-[240px] flex-1 text-[13px] text-ink-muted">
            {locked ? `The ${fiscalYear} AOP is locked. Reopen it in Board Review to change the targets.`
              : issued ? `Issued to the Business Heads${header!.issuedName ? ` by ${header!.issuedName}` : ""} on ${dayLabel(istDate(new Date(header!.issuedAt!)))}.`
              : header ? "Saved, and not yet visible to the Business Heads."
              : `Proposed from the ${basisYear} Latest Estimate. Nothing is saved until you save or issue it.`}
          </p>
          {can && (
            <div className="flex flex-wrap gap-2">
              {!issued && <button type="button" onClick={() => save(false)} disabled={!!busy || revenue <= 0 || (!!header && !dirty)} className={LINE}>{busy === "save" ? "Saving…" : "Save draft"}</button>}
              <button type="button" onClick={() => save(true)} disabled={!!busy || revenue <= 0 || left > 1 || (issued && !dirty)} title={left > 1 ? "Allocate the whole target first" : undefined} className={`${BTN} bg-navy text-white`}>{busy === "issue" ? "Issuing…" : issued ? "Issue changes" : "Issue to Business Heads"}</button>
            </div>
          )}
        </div>
        {msg && <p role="alert" className="mt-3 text-[13px] font-semibold text-edred">{msg.text}</p>}

        <div className="mt-4 grid gap-x-8 gap-y-5 border-t border-[var(--border-2)] pt-4 md:grid-cols-2">
          <Goal label="Revenue target" note={<>{basisYear} Latest Estimate <Money v={estimate.revenue} />{plan > 0 && <>. Plans so far <Money v={plan} /></>}</>}>
            {can ? <><AmountInput label="Company revenue target" value={revenue} onChange={setRevenue} className="w-[168px] text-[15px] font-semibold" /><span className="text-[13px] text-ink-muted">growth</span><PercentInput label="Growth on the Latest Estimate" value={growthOn(revenue, estimate.revenue) === null ? null : one(growthOn(revenue, estimate.revenue)!)} min={-100} max={1000} disabled={estimate.revenue <= 0} onChange={(v) => setRevenue(Math.round((estimate.revenue * (1 + v / 100)) / step) * step)} /><span className="text-[13px] text-ink-muted">%</span></>
              : <><span className="font-mono text-[22px] font-semibold text-ink"><Money v={revenue} /></span><span className="text-[13px] text-ink-muted">{signed(growthOn(revenue, estimate.revenue))} growth</span></>}
          </Goal>
          <Goal label="EBITDA target" note={<>{basisYear} Latest Estimate <Money v={estimate.revenue - estimate.cost} />{plan > 0 && <>. Plans so far <Money v={planProfit} />{uncosted > 0 && <span className="block">{beforeCost(uncosted)}</span>}</>}</>}>
            {can ? <><AmountInput label="Company EBITDA target" value={profit} onChange={setProfit} className="w-[168px] text-[15px] font-semibold" /><span className="text-[13px] text-ink-muted">margin</span><PercentInput label="EBITDA margin" value={revenue > 0 ? one((profit / revenue) * 100) : null} onChange={(v) => setProfit(Math.round((revenue * v) / 100 / step) * step)} /><span className="text-[13px] text-ink-muted">%</span></>
              : <><span className="font-mono text-[22px] font-semibold text-ink"><Money v={profit} /></span><span className="text-[13px] text-ink-muted">{revenue > 0 ? `${((profit / revenue) * 100).toFixed(1)}% margin` : ""}</span></>}
          </Goal>
        </div>

        {known.length > 0 && (
          <div className="mt-5">
            <div className="flex h-3 overflow-hidden rounded-[3px]" aria-hidden>
              <i className="h-full bg-navy" style={{ width: `${((renewals + paper) / whole) * 100}%` }} />
              <i className="ml-[2px] h-full flex-1 bg-[var(--actual-2)]" />
            </div>
            <p className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-ink-muted">
              <span><Key className="bg-navy" /> Renewals are expected to bring <b className="text-ink"><Money v={renewals} /></b>{paper < -1 && <>, less <b className="text-ink"><Money v={-paper} /></b> under the consultation paper</>}.</span>
              <span><Key className="bg-[var(--actual-2)]" /> New business has to bring <b className="text-ink"><Money v={fresh} /></b>, {Math.round((fresh / whole) * 100)}% of the target{known.length < rows.length ? ` of the ${known.length} verticals in the policy list` : ""}.</span>
            </p>
          </div>
        )}
      </section>

      <Card>
        <CardHeader title="Targets by vertical" right={can ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className={cn("text-[12.5px] font-semibold", left === 0 ? "text-edgreen" : left > 0 ? "text-edred" : "text-gold")}>{left === 0 ? "Fully allocated" : <><Money v={Math.abs(left)} /> {left > 0 ? "left to allocate" : "above the company target"}</>}</span>
            {left !== 0 && <button type="button" onClick={() => allocate(allocated > 0 ? rows.map((r) => given[r.id]) : rows.map((r) => r.base))} className={`${LINE} px-3 py-1.5 text-[12.5px]`}>Match the company target</button>}
            <button type="button" onClick={() => allocate(rows.map((r) => r.base))} title="Gives every vertical the same growth on its Latest Estimate" className={`${LINE} px-3 py-1.5 text-[12.5px]`}>Same growth for all</button>
          </div>
        ) : undefined} />
        <div className="overflow-x-auto">
          <table className="fm-table fm-sheet">
            <thead><tr><th className="pin">Vertical</th><th className="r">{basisYear} Latest Estimate</th><th className="r">Renewals expected</th><th className="r">Consultation paper</th><th className="r">New business required</th><th className="r hi">Target</th><th className="r hi">Growth</th><th className="r hi">Plan</th><th className="r">Plan against target</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const b = bridge.get(r.id), t = given[r.id], short = shortOf(t, r.plan);
                return (
                  <tr key={r.id}>
                    <td className="pin whitespace-nowrap font-semibold text-ink">{r.name}<span className="block text-[12px] font-normal text-ink-subtle">{r.code}, {planStatus(r.status).label}</span></td>
                    <td className="r">{r.base ? <Money v={r.base} /> : none}</td>
                    <td className="r">{b ? <><Money v={b.renewals} /><span className="block font-sans text-[12px] text-ink-subtle">{Math.round(r.keep!.kept * 100)}%</span></> : none}</td>
                    <td className="r">{b && b.paper < -1 ? <Money v={b.paper} /> : none}</td>
                    <td className="r">{b ? <Money v={b.fresh} /> : none}</td>
                    <td className="r font-semibold">{can ? <AmountInput label={`Target, ${r.name}`} value={t} onChange={(v) => setGiven((g) => ({ ...g, [r.id]: v }))} /> : <Money v={t} />}</td>
                    <td className="r">{signed(growthOn(t, r.base))}</td>
                    <td className="r">{r.plan ? <Money v={r.plan} /> : none}</td>
                    <td className="r font-semibold">{!r.plan || !t ? none : short ? <span className="text-edred"><Money v={-short} /></span> : <span className="text-edgreen">{r.plan > t * 1.001 ? <Money v={r.plan - t} plus /> : "On target"}</span>}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-ink-subtle">No verticals have been added yet.</td></tr>}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-[var(--border)] font-bold">
                  <td className="pin">All verticals</td><td className="r"><Money v={sum((r) => r.base)} /></td>
                  <td className="r">{known.length ? <Money v={renewals} /> : none}</td><td className="r">{paper < -1 ? <Money v={paper} /> : none}</td><td className="r">{known.length ? <Money v={fresh} /> : none}</td>
                  <td className="r"><Money v={allocated} /></td><td className="r">{signed(growthOn(allocated, sum((r) => r.base)))}</td><td className="r">{plan ? <Money v={plan} /> : none}</td>
                  <td className="r">{plan ? <Money v={plan - allocated} plus /> : none}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="px-5 py-3 text-[12.5px] text-ink-subtle">Renewals expected applies the chance of renewal in this year&apos;s policy list to the Latest Estimate. New business required is the rest of the target, after renewals and the consultation paper.</p>
      </Card>
    </div>
  );
}

const Key = ({ className }: { className: string }) => <i aria-hidden className={cn("mr-1 inline-block h-2.5 w-2.5 rounded-[2px]", className)} />;
const Goal = ({ label, note, children }: { label: string; note: React.ReactNode; children: React.ReactNode }) => (
  <div>
    <div className="text-[12.5px] font-semibold text-ink-muted">{label}</div>
    <div className="mt-1.5 flex flex-wrap items-center gap-2">{children}</div>
    <div className="mt-1.5 text-[12.5px] text-ink-subtle">{note}</div>
  </div>
);
