"use client";

import { useState, type ClipboardEvent } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { PercentInput } from "@/components/ui/amount-input";
import Money from "@/components/ui/money";
import UnitName from "@/components/ui/unit-name";
import type { MonthSplit } from "@/lib/aop/month-split";
import { add, asPct, EVEN, pattern, spread, sumPct, totalOf } from "@/lib/aop/months";
import { monthNames } from "@/lib/aop/plan-year";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";
import { unitLabel } from "@/lib/scope";
import { useUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

/** A vertical's AOP by month, April first, in rupees. */
export type PhaseRow = {
  id: string; code: string; name: string;
  /** New business of the year, and the months it follows while no percentages are entered. */ fresh: number; falls: number[];
  /** Its new business of the last twelve months, by the month it began. */ sells?: number[];
  renewals: number[]; /** Renewals of the year without a renewal date in the policy list. */ undated: number;
  consult: number[]; /** Distribution fees, as a part of revenue. */ paid: number; joiners: number[]; /** Without those fees. */ other: number[];
};

const ZERO: number[] = Array(12).fill(0), ALL = "";
const QUIET = "rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy disabled:opacity-60";
const PICK = "rounded-lg border border-[var(--border)] bg-card px-3 py-2 text-[12.5px] font-semibold text-ink outline-none focus:border-navy";
const sum = (rows: PhaseRow[], f: (r: PhaseRow) => number[]) => rows.reduce((t, r) => add(t, f(r)), ZERO);
/** Numbers pasted from Excel: 8.5, 8.5% or 0.085. */
const pasted = (text: string): number[] | null => {
  const v = text.trim().split(/[\t\r\n]+/).map((x) => Number(x.replace(/[%,\s]/g, "") || "0"));
  if (v.length < 2 || v.length > 12 || v.some((x) => !(x >= 0 && x <= 100))) return null;
  return totalOf(v) <= 1.001 && !text.includes("%") ? v.map((x) => x * 100) : v;
};

/** The percentages by which new business falls over the months, and what the AOP comes to month by month. */
export default function AopPhasingClient({ fiscalYear, basisYear, rows, split, locked, source }: {
  fiscalYear: string; basisYear: string; rows: PhaseRow[]; split: MonthSplit; /** The AOP is frozen or approved. */ locked: boolean; /** What the AOP rests on so far. */ source: string;
}) {
  const router = useRouter(), months = monthNames(fiscalYear), known = Object.fromEntries(Object.entries(split.own).filter(([id]) => rows.some((r) => r.id === id)));
  const [all, setAll] = useState(split.all), [own, setOwn] = useState<Record<string, number[]>>(known), [scope, setScope] = useState(ALL), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const dirty = JSON.stringify([all, own]) !== JSON.stringify([split.all, known]);
  useUnsaved(!locked && dirty);

  // By a vertical's own percentages, by those for all verticals, or as it falls while none are entered.
  const falls = (r: PhaseRow) => spread(r.fresh, pattern(r.falls)), fresh = (r: PhaseRow) => { const by = own[r.id] ?? all; return by ? by.map((p) => (r.fresh * p) / 100) : falls(r); };
  const common = rows.filter((r) => !own[r.id]), lines = [
    { id: ALL, name: common.length < rows.length ? "All other verticals" : "All verticals", list: common, pct: all ?? asPct(sum(common, falls)) },
    ...rows.filter((r) => own[r.id]).map((r) => ({ id: r.id, name: unitLabel(r), list: [r], pct: own[r.id] })),
  ];
  const put = (id: string, pct: number[]) => { const p = pct.map((v) => Math.round(v * 100) / 100); setError(""); id === ALL ? setAll(p) : setOwn((o) => ({ ...o, [id]: p })); };
  const drop = (id: string) => setOwn(({ [id]: _, ...rest }) => rest), open = lines.filter((l) => sumPct(l.pct) !== 100);
  const paste = (e: ClipboardEvent, l: (typeof lines)[number]) => {
    const from = Number((e.target as HTMLElement).closest("td")?.dataset.month), v = pasted(e.clipboardData.getData("text"));
    if (!v || !(from >= 0)) return;
    e.preventDefault();
    put(l.id, l.pct.map((p, i) => v[i - from] ?? p));
  };

  async function save() {
    setBusy(true); setError("");
    const res = await fetch("/api/aop/months", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, version: split.version, lines: [...(all ? [{ unit: null, pct: all }] : []), ...Object.entries(own).map(([unit, pct]) => ({ unit, pct }))] }) }).catch(() => null);
    const out = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok) return setError(out?.error ?? "The server did not respond. Please try again.");
    router.refresh();
  }

  const shown = scope ? rows.filter((r) => r.id === scope) : rows, renewals = sum(shown, (r) => r.renewals), sold = sum(shown, fresh), consult = sum(shown, (r) => r.consult), fees = sum(shown, (r) => add(add(r.renewals, fresh(r)), r.consult).map((v) => v * r.paid)), joiners = sum(shown, (r) => r.joiners), other = sum(shown, (r) => r.other);
  const revenue = add(add(renewals, sold), consult), net = revenue.map((v, i) => v - fees[i]), ebitda = net.map((v, i) => v - joiners[i] - other[i]), most = Math.max(1, ...renewals.map((v, i) => Math.max(0, v) + Math.max(0, sold[i]))), undated = shown.reduce((t, r) => t + r.undated, 0);
  const result: { label: string; note?: string; v: number[]; strong?: boolean; tint?: string }[] = [
    { label: "Renewals", note: "In the month each policy is due", v: renewals, tint: "bg-navy" },
    { label: "New business", note: "By the percentages above", v: sold, tint: "bg-[var(--actual-2)]" },
    ...(consult.some((v) => Math.abs(v) >= 1) ? [{ label: "Consultancy", note: `In the months of ${basisYear}`, v: consult }] : []),
    { label: "Revenue", v: revenue, strong: true },
    ...(fees.some((v) => Math.abs(v) >= 1) ? [{ label: "Less: Distribution Fees", note: "Retail, with its revenue", v: fees }, { label: "Net Revenue", v: net, strong: true }] : []),
    { label: "New joiners", note: "From the month they join", v: joiners },
    { label: "Other cost", note: "The same every month", v: other },
    { label: "EBITDA", v: ebitda, strong: true },
  ];
  const columns = <colgroup><col className="w-[148px] sm:w-[212px]" />{months.map((m) => <col key={m} />)}<col style={{ width: 112 }} /></colgroup>;
  const head = (first: string, last: string, gold?: boolean) => <thead><tr><th className="pin">{first}</th>{months.map((m) => <th key={m} className="r" style={{ whiteSpace: "nowrap" }}>{m}</th>)}<th className={cn("r", gold && "hi")}>{last}</th></tr></thead>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="New business by month" right={!locked && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {dirty && <button type="button" onClick={() => { setAll(split.all); setOwn(known); setError(""); }} disabled={busy} className={QUIET}>Discard changes</button>}
            <button type="button" onClick={save} disabled={busy || !dirty || open.length > 0} title={open.length ? "The percentages have to add up to 100" : undefined} className="rounded-lg bg-navy px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-navy-800 disabled:opacity-60">{busy ? "Saving…" : "Save percentages"}</button>
          </div>
        )} />
        <p className="border-b border-[var(--border-2)] px-5 py-2.5 text-[13px] text-ink-muted">
          {locked ? `The ${fiscalYear} AOP is locked. Reopen it in Board Review to change the percentages.`
            : split.version ? `Saved${split.by ? ` by ${split.by}` : ""}${split.at ? ` on ${dayLabel(istDate(new Date(split.at)))}` : ""}.`
            : `New business follows the months of the ${basisYear} AOP until percentages are saved here.`}
        </p>
        {error && <p role="alert" className="border-b border-edred/20 bg-edred-50 px-5 py-2.5 text-[13px] font-semibold text-edred">{error}</p>}
        <div className="overflow-x-auto">
          <table className="fm-table fm-sheet" style={{ minWidth: 1190, tableLayout: "fixed" }}>
            {columns}{head("Percent of the year", "Total")}
            <tbody>
              {lines.map((l) => {
                const total = sumPct(l.pct), left = sumPct([100, -total]), amounts = sum(l.list, fresh), year = sum(l.list, (r) => [r.fresh, ...ZERO.slice(1)])[0], sells = sum(l.list, (r) => r.sells ?? ZERO);
                return (
                  <tr key={l.id} onPaste={(e) => !locked && paste(e, l)} className="align-top">
                    <td className="pin">
                      <div className="flex items-start gap-1">
                        <span className="flex-1 text-[13px] font-semibold leading-snug text-ink"><UnitName name={l.name} /></span>
                        {l.id !== ALL && !locked && <button type="button" onClick={() => drop(l.id)} aria-label={`Remove the percentages of ${l.name}`} title="Follow the percentages for all verticals" className="rounded p-0.5 text-ink-subtle hover:text-edred"><X size={14} aria-hidden /></button>}
                      </div>
                      {!locked && (
                        <select aria-label={`Fill the months, ${l.name}`} value="" onChange={(e) => put(l.id, asPct({ even: EVEN, aop: sum(l.list, falls), sold: sells }[e.target.value] ?? l.pct))} className="mt-1 w-full rounded-md border border-[var(--border)] bg-card px-1.5 py-1 text-[12.5px] text-ink-muted outline-none focus:border-navy">
                          <option value="">Fill with…</option><option value="even">The same every month</option><option value="aop">Months of the {basisYear} AOP</option>{totalOf(sells) > 0 && <option value="sold">New business, last 12 months</option>}
                        </select>
                      )}
                    </td>
                    {l.pct.map((p, i) => (
                      <td key={months[i]} data-month={i} className="r !px-1.5">
                        {locked ? `${p}%` : <PercentInput label={`${l.name}, ${months[i]}, percent`} value={p} blank={0} onChange={(v) => put(l.id, l.pct.map((x, at) => (at === i ? v : x)))} className="w-full px-1.5" />}
                        <span className="mt-1 block whitespace-nowrap text-[12px] text-ink-subtle"><Money v={amounts[i]} /></span>
                      </td>
                    ))}
                    <td className="r">
                      <span className={cn("block py-1.5 font-semibold", left ? "text-edred" : "text-ink")}>{total}%</span>
                      {left ? <button type="button" onClick={() => put(l.id, asPct(l.pct))} title="Keeps the shape and brings the total to 100%" className="font-sans text-[12px] font-semibold text-navy hover:underline">{left > 0 ? `${left}% left` : `${-left}% over`}. Fit</button> : <span className="mt-1 block whitespace-nowrap text-[12px] text-ink-subtle"><Money v={year} /></span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!locked && (
          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-2)] px-5 py-3">
            <select aria-label="Give a vertical its own percentages" value="" onChange={(e) => { const r = rows.find((x) => x.id === e.target.value); if (r) put(r.id, all ?? asPct(falls(r))); }} className={PICK}>
              <option value="">Own percentages for a vertical…</option>
              {common.filter((r) => r.id).map((r) => <option key={r.id} value={r.id}>{r.code} · {r.name}</option>)}
            </select>
            <p className="text-[12.5px] text-ink-subtle">A vertical without its own percentages follows the first row. A row copied from Excel can be pasted into the first month.</p>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title={`${fiscalYear} AOP by month`} right={
          <select aria-label="Vertical" value={scope} onChange={(e) => setScope(e.target.value)} className={PICK}>
            <option value={ALL}>Edme Platform</option>{rows.filter((r) => r.id).map((r) => <option key={r.id} value={r.id}>{r.code} · {r.name}</option>)}
          </select>
        } />
        <div className="overflow-x-auto">
          <table className="fm-table fm-sheet" style={{ minWidth: 1190, tableLayout: "fixed" }}>
            {columns}{head(scope ? shown.slice(0, 1).map(unitLabel).join("") : "Edme Platform", "Full Year", true)}
            <tbody>
              <tr aria-hidden className="!bg-transparent">
                <td className="pin align-bottom text-[12.5px] text-ink-subtle">Renewals and new business</td>
                {months.map((m, i) => (
                  <td key={m} className="!px-2 !pb-0 align-bottom">
                    <div className="flex h-[84px] flex-col justify-end gap-[2px]" title={m}>
                      <i className="block rounded-t-[3px] bg-[var(--actual-2)]" style={{ height: `${(Math.max(0, sold[i]) / most) * 100}%` }} />
                      <i className="block bg-navy" style={{ height: `${(Math.max(0, renewals[i]) / most) * 100}%` }} />
                    </div>
                  </td>
                ))}
                <td className="hi" />
              </tr>
              {result.map((r) => (
                <tr key={r.label} className={cn(r.strong && "total font-semibold")}>
                  <td className="pin text-[13px] leading-snug text-ink">
                    {r.tint && <i aria-hidden className={cn("mr-2 inline-block h-2.5 w-2.5 rounded-[2px]", r.tint)} />}{r.label}
                    {r.note && <span className={cn("block text-[12px] font-normal text-ink-subtle", r.tint && "pl-[18px]")}>{r.note}</span>}
                  </td>
                  {r.v.map((v, i) => <td key={months[i]} className="r whitespace-nowrap !px-1.5">{Math.abs(v) < 1 ? <span className="text-ink-subtle">—</span> : <Money v={v} />}</td>)}
                  <td className="r hi whitespace-nowrap font-semibold"><Money v={totalOf(r.v)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-[12.5px] leading-relaxed text-ink-subtle">
          {source}.{undated >= 1 && <> Renewals of <Money v={undated} /> have no renewal date in the policy list; they follow the other renewals of the vertical.</>} AOP P&amp;L (Monthly), Board Review and the statutory AOP show the same months, and MIS takes them over when the AOP is approved.
        </p>
      </Card>
    </div>
  );
}
