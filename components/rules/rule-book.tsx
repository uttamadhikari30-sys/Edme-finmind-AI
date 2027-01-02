"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Money from "@/components/ui/money";
import PageHeader from "@/components/ui/page-header";
import { RULES_FROM } from "@/lib/allocation/model";
import { AOP_CONV_THRESHOLD, isCommitted } from "@/lib/aop/economics";
import { PAPER_CAPS, paperPct } from "@/lib/aop/paper-caps";
import { attainment, ATTAINMENT_PILL } from "@/lib/attainment";
import type { Book, RuleGroup } from "@/lib/rules";
import { POOL_PCT, variablePay, type Tier } from "@/lib/vpb/tiers";
import { cn } from "@/lib/utils";

type Product = { code: string; name: string };
type Limit = { limit: number; days: number };
/** The rate that is set, and the revenue of Retail to date, to show what a rate comes to. */
type FeeRate = { rate: number | null; revenue: number; period: string; /** Its verticals, by name. */ retail: string };
const link = "whitespace-nowrap text-[13px] font-semibold text-navy hover:underline", label = "block text-[12.5px] font-semibold text-ink-muted";
const field = "mt-1 block h-9 w-full rounded-lg border border-[var(--border)] bg-card px-3 text-[13.5px] font-normal text-ink outline-none focus:border-navy";
const short = (n: number) => String(Math.round(n * 100) / 100);

/** Every rule in one list, those of the AOP, the Latest Estimate and MIS Actual together or apart, and two places to try
 *  them with figures of one's own. */
export default function RuleBook({ groups, products, tiers, shortfall, canSet, fees, canSetFees }: { groups: RuleGroup[]; products: Product[]; tiers: Tier[]; shortfall: Limit; /** May change the shortfall limit. */ canSet: boolean; fees: FeeRate; canSetFees: boolean }) {
  const [book, setBook] = useState<"all" | Book>("all"), [open, setOpen] = useState("");
  const shown = groups.map((g) => ({ ...g, rules: g.rules.filter((r) => book === "all" || r.books.includes(book)) })).filter((g) => g.rules.length);

  return (
    <>
      <PageHeader title="Rule Engine" subtitle={`One set of rules for the AOP, the Latest Estimate and MIS Actual, from ${RULES_FROM}`}
        right={<Choice label="Rules of" value={book} options={[{ id: "all", label: "All" }, ...(["AOP", "Latest Estimate", "MIS Actual"] as Book[]).map((b) => ({ id: b, label: b }))]} onChange={(v) => setBook(v)} />} />
      <div className="space-y-4">
        <Card>
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead><tr><th>Rule</th><th>Setting now</th><th className="max-lg:hidden">Used in</th><th className="max-lg:hidden">Changed by</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {shown.map((g) => (
                  <Fragment key={g.title}>
                    <tr className="bg-navy-50/50"><th scope="rowgroup" colSpan={5} className="px-3 py-2 text-left text-[13px] font-semibold text-navy">{g.title}</th></tr>
                    {g.rules.map((r) => {
                      const inside = r.id === "paper" ? "Show caps" : r.id === "shortfall" && canSet ? "Change" : r.id === "fees" && canSetFees ? (fees.rate ? "Change" : "Set") : "", on = open === r.id;
                      return (
                        <Fragment key={r.id}>
                          <tr>
                            <td className="min-w-[190px] max-w-[460px] !py-2.5 align-top"><span className="block text-[14px] font-semibold text-ink">{r.name}</span><span className="block text-[12.5px] text-ink-muted">{r.what}</span></td>
                            <td className="min-w-[200px] max-w-[520px] !py-2.5 align-top text-[13.5px] text-ink">{r.now.map((x) => <span key={x} className="block">{x}</span>)}</td>
                            <td className="!py-2.5 align-top max-lg:hidden"><span className="flex flex-wrap gap-1.5">{r.books.map((b) => <span key={b} className="pill pill-navy">{b}</span>)}</span></td>
                            <td className={cn("!py-2.5 align-top text-[13px] max-lg:hidden", r.by ? "text-ink" : "text-ink-subtle")}>{r.by ?? "Fixed in the system"}</td>
                            <td className="!py-2.5 text-right align-top">
                              {r.href ? <Link href={r.href} className={link} aria-label={`Open ${r.name}`}>Open</Link>
                                : inside && <button type="button" onClick={() => setOpen(on ? "" : r.id)} aria-expanded={on} className={link}>{on ? "Close" : inside}</button>}
                            </td>
                          </tr>
                          {on && inside && <tr><td colSpan={5} className="!whitespace-normal bg-navy/[0.03] !p-0">{r.id === "paper" ? <Caps products={products} /> : r.id === "fees" ? <FeeForm now={fees} close={() => setOpen("")} /> : <Shortfall now={shortfall} close={() => setOpen("")} />}</td></tr>}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <TryVertical tiers={tiers} limit={shortfall.limit} />
          <TryLine products={products} />
        </div>
      </div>
    </>
  );
}

/** What the consultation paper allows on each product. */
function Caps({ products }: { products: Product[] }) {
  const name = new Map(products.map((p) => [p.code.toUpperCase(), p.name]));
  return (
    <div className="overflow-x-auto px-3 py-2">
      <table className="fm-table max-w-[900px]">
        <thead><tr><th>Product</th><th className="r">Renewal</th><th className="r">New business</th><th>Note</th></tr></thead>
        <tbody>{Object.entries(PAPER_CAPS).map(([code, c]) => <tr key={code}><td className="font-semibold text-ink">{name.get(code) ?? code}</td><td className="r">{c.renewal}%</td><td className="r">{c.fresh}%</td><td className="min-w-[200px] text-[12.5px] text-ink-muted">{c.note ?? ""}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

/** What Retail pays its distributors, as a percentage of its revenue. */
function FeeForm({ now, close }: { now: FeeRate; close: () => void }) {
  const router = useRouter(), [rate, setRate] = useState(now.rate === null ? "" : String(now.rate)), [busy, setBusy] = useState(false), [err, setErr] = useState(""), by = Number(rate), fee = by > 0 && by <= 100 ? (now.revenue * by) / 100 : 0;
  async function save(to: number | null) {
    setBusy(true); setErr("");
    const res = await fetch("/api/rules/fees", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rate: to }) }).catch(() => null);
    const out = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok) return setErr(out?.error ?? "The server did not respond. Please try again.");
    close(); router.refresh();
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(by); }} className="flex flex-wrap items-end gap-x-6 gap-y-3 px-3 py-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>Percent of the revenue of Retail<input required type="number" min={0.01} max={100} step="0.01" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={cn(field, "max-w-[160px]")} /></label>
        <button disabled={busy} className="h-9 rounded-lg bg-navy px-4 text-[13px] font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
        {now.rate !== null && <button type="button" onClick={() => save(null)} disabled={busy} className="h-9 rounded-lg border border-[var(--border)] px-4 text-[13px] font-semibold text-navy hover:border-navy disabled:opacity-60">Remove the rate</button>}
      </div>
      {now.revenue > 0 && (
        <dl className="flex flex-wrap gap-x-8 gap-y-2" aria-live="polite">
          {([["Revenue", now.revenue], ["Less: Distribution Fees", fee], ["Net Revenue", now.revenue - fee]] as const).map(([name, v]) => <div key={name}><dt className="text-[12.5px] text-ink-muted">{name}</dt><dd className="text-[15px] font-semibold text-ink"><Money v={v} /></dd></div>)}
          <div className="self-end text-[12.5px] text-ink-muted">{now.retail}, {now.period}</div>
        </dl>
      )}
      <p className="w-full text-[12.5px] text-ink-muted">It applies to every month that has no fee posted in the ledger. Cost that people have entered stays as it is.</p>
      {err && <p role="alert" className="w-full text-[12.5px] font-medium text-edred">{err}</p>}
    </form>
  );
}

/** From where a shortfall has to be explained, and how soon. The database checks who may set it. */
function Shortfall({ now, close }: { now: Limit; close: () => void }) {
  const router = useRouter(), [limit, setLimit] = useState(String(now.limit)), [days, setDays] = useState(String(now.days)), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const res = await fetch("/api/performance/variance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ do: "settings", limit: Number(limit), days: Number(days) }) }).catch(() => null);
    const out = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok) return setErr(out?.error ?? "The server did not respond. Please try again.");
    close(); router.refresh();
  }
  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-3 px-3 py-3">
      <label className={label}>Explain when below AOP by more than, %<input required type="number" min={1} max={50} step="0.5" value={limit} onChange={(e) => setLimit(e.target.value)} className={cn(field, "max-w-[160px]")} /></label>
      <label className={label}>Time to reply, working days<input required type="number" min={1} max={30} value={days} onChange={(e) => setDays(e.target.value)} className={cn(field, "max-w-[160px]")} /></label>
      <button disabled={busy} className="h-9 rounded-lg bg-navy px-4 text-[13px] font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
      {err && <p role="alert" className="w-full text-[12.5px] font-medium text-edred">{err}</p>}
    </form>
  );
}

/** A percentage to try: "" counts as nothing yet. */
const Percent = ({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) => (
  <label className={cn(label, "min-w-[120px] flex-1")}>{name}<input type="number" min={0} max={1000} step="any" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className={field} /></label>
);
const Result = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 border-t border-[var(--border-2)] py-2.5"><dt className="w-[150px] flex-shrink-0 text-[13px] text-ink-muted">{name}</dt><dd className="min-w-0 flex-1 text-[13.5px] text-ink">{children}</dd></div>
);

/** What the rules say of a vertical at these achievements. */
function TryVertical({ tiers, limit }: { tiers: Tier[]; limit: number }) {
  const [rev, setRev] = useState("92"), [ebitda, setEbitda] = useState("88"), r = Number(rev) || 0, e = Number(ebitda) || 0;
  // Amounts that have these achievements, in whole numbers so that 90% is 90% and not a hair below it.
  const whole = (v: number) => Math.round(v * 1e6), pay = variablePay({ revenue: whole(r), expense: whole(r) - whole(e), revAOP: 1e8, expAOP: 0 }, tiers), word = attainment(r), below = 100 - r > limit ? ["Revenue", 100 - r] as const : 100 - e > limit ? ["EBITDA", 100 - e] as const : null;
  return (
    <Card>
      <CardHeader title="Test the rules on a vertical" />
      <CardBody className="pb-3">
        <div className="flex flex-wrap gap-3"><Percent name="Revenue, % of AOP" value={rev} onChange={setRev} /><Percent name="EBITDA, % of AOP" value={ebitda} onChange={setEbitda} /></div>
        <dl className="mt-4" aria-live="polite">
          <Result name="Status"><span className={cn("pill", ATTAINMENT_PILL[word])}>{word}</span></Result>
          <Result name="Explanation">{below ? `Required. ${below[0]} is ${short(below[1])}% below AOP` : "Not required"}</Result>
          <Result name="Variable pay"><span className={`pill pill-${pay.tier.tone} mr-2`}>{pay.tier.label}</span>{pay.tier.vpb_pct ? `${short(pay.tier.vpb_pct)}% of the pool, which is ${short((POOL_PCT * pay.tier.vpb_pct) / 100)}% of revenue` : "Nothing is earned"}</Result>
          <Result name="Next tier">{pay.next ? `${pay.next.label}, ${short(pay.gap)} points away` : "This is the highest tier"}</Result>
        </dl>
      </CardBody>
    </Card>
  );
}

/** What the rules say of a line of a plan. */
function TryLine({ products }: { products: Product[] }) {
  const list = products.filter((p) => PAPER_CAPS[p.code.toUpperCase()]), [code, setCode] = useState(list[0]?.code ?? ""), [basis, setBasis] = useState<"renewal" | "new">("new"), [rate, setRate] = useState("15"), [conv, setConv] = useState("50");
  const cap = PAPER_CAPS[code.toUpperCase()], most = cap && (basis === "new" ? cap.fresh : cap.renewal), was = Number(rate) || 0, cut = paperPct({ product: code, basis, planned_premium: 0, brokerage_pct: was }), counts = isCommitted({ basis, conversion_pct: Number(conv) || 0 });
  if (!cap) return null;
  return (
    <Card>
      <CardHeader title="Test the rules on a plan line" />
      <CardBody className="pb-3">
        <div className="flex flex-wrap gap-3">
          <label className={cn(label, "min-w-[160px] flex-[2]")}>Product<select value={code} onChange={(e) => setCode(e.target.value)} className={field}>{list.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></label>
          <label className={cn(label, "min-w-[130px] flex-1")}>Basis<select value={basis} onChange={(e) => setBasis(e.target.value as "renewal" | "new")} className={field}><option value="new">New business</option><option value="renewal">Renewal</option></select></label>
          <Percent name="Brokerage rate, %" value={rate} onChange={setRate} />
          {basis === "new" && <Percent name="Conversion, %" value={conv} onChange={setConv} />}
        </div>
        <dl className="mt-4" aria-live="polite">
          <Result name="Committed brokerage">{counts ? (basis === "new" ? `Counts, from ${AOP_CONV_THRESHOLD}% conversion` : "Counts, as every renewal does") : `Does not count: conversion is below ${AOP_CONV_THRESHOLD}%`}</Result>
          <Result name="Consultation paper">{cut ? `The rate falls from ${short(was)}% to ${short(most)}%, which is ${short(-cut)}% less brokerage` : `The rate stays at ${short(was)}%, within the cap of ${short(most)}%`}</Result>
          {cap.note && <Result name="Note">{cap.note}</Result>}
        </dl>
      </CardBody>
    </Card>
  );
}
