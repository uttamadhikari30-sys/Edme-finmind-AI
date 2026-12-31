"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { enteredRevenue, type LeEntry } from "@/lib/estimate";
import type { YearMonth } from "@/lib/dashboard-year";
import { useUnsaved } from "@/lib/ui/unsaved";

export type OpenMonth = {
  label: string; state: YearMonth["state"]; aop: number;
  /** What the month is estimated at while nothing is entered. */ atPace: number;
  /** Brokerage of the policies due for renewal in the month; null when the policy list could not be read. */ due: number | null;
};
type Text = Record<keyof LeEntry, string>;
const FIELDS: { key: keyof LeEntry; label: string; hint: string; most: number }[] = [
  { key: "premium", label: "Expected premium", hint: "Premium expected to be booked in the month, in rupees", most: 1e12 },
  { key: "brokerage_pct", label: "Brokerage %", hint: "Average brokerage on that premium", most: 100 },
  { key: "pipeline", label: "Pipeline premium", hint: "Further premium under discussion, in rupees", most: 1e12 },
  { key: "conversion_pct", label: "Conversion %", hint: "Part of the pipeline expected to be booked", most: 100 },
];
const blank: Text = { premium: "", brokerage_pct: "", conversion_pct: "", pipeline: "" };
/** A saved month with neither is an estimate of nil, not an empty one. */
const toText = (e?: LeEntry): Text => (e ? { premium: String(e.premium || (e.pipeline ? "" : 0)), brokerage_pct: String(e.brokerage_pct || ""), conversion_pct: String(e.conversion_pct || ""), pipeline: String(e.pipeline || "") } : blank);
const num = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(/,/g, "")));

/** A Business Head's own estimate for the months still open. A month left empty stays at the
 *  achievement so far; one that is filled replaces it on the dashboard and in every P&L. */
export default function EstimateEntry({ fiscalYear, vertical, months, saved }: { fiscalYear: string; /** Named where the page shows others too. */ vertical?: string; months: OpenMonth[]; saved: Record<string, LeEntry> }) {
  const cur = useCurrency(), money = (v: number) => formatCurrencyLakhs(v, cur), router = useRouter();
  const start = Object.fromEntries(months.map((m) => [m.label, toText(saved[m.label])]));
  const [rows, setRows] = useState<Record<string, Text>>(start), [kept, setKept] = useState(start);
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = JSON.stringify(rows) !== JSON.stringify(kept);
  useUnsaved(changed);

  const value = (label: string): LeEntry => { const t = rows[label]; return { premium: num(t.premium), brokerage_pct: num(t.brokerage_pct), conversion_pct: num(t.conversion_pct), pipeline: num(t.pipeline) }; };
  const filled = (label: string) => FIELDS.some((f) => rows[label][f.key].trim() !== "");
  const wrong = (label: string): string | null => {
    if (!filled(label)) return null;
    const e = value(label);
    const bad = FIELDS.find((f) => !Number.isFinite(e[f.key]) || e[f.key] < 0 || e[f.key] > f.most);
    if (bad) return `${label}: ${bad.label} is not a valid ${bad.most === 100 ? "percentage" : "amount"}`;
    if (!e.premium && !e.pipeline) return rows[label].premium.trim() || rows[label].pipeline.trim() ? null : `${label}: enter the expected premium or the pipeline, or 0 for none`;
    if (!e.brokerage_pct) return `${label}: enter the brokerage %`;
    if (e.pipeline && !e.conversion_pct) return `${label}: enter the conversion % of the pipeline`;
    return null;
  };
  const used = (m: OpenMonth) => (filled(m.label) && !wrong(m.label) ? enteredRevenue(value(m.label)) : m.atPace);
  const total = (f: (m: OpenMonth) => number) => months.reduce((t, m) => t + f(m), 0), due = months.every((m) => m.due !== null);
  const set = (label: string, key: keyof LeEntry, v: string) => { setRows((r) => ({ ...r, [label]: { ...r[label], [key]: v } })); setNote(null); };

  async function save() {
    const bad = months.map((m) => wrong(m.label)).filter(Boolean);
    if (bad.length) return setNote({ ok: false, text: `${bad.join(". ")}.` });
    setBusy(true); setNote(null);
    const sent = rows;
    try {
      const res = await fetch("/api/aop/save-le", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, lines: months.filter((m) => filled(m.label)).map((m) => ({ period_label: m.label, ...value(m.label) })) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setNote({ ok: false, text: data.error ?? "The estimate could not be saved. Please try again." });
      setKept(sent);
      setNote({ ok: true, text: "Saved. The dashboard and the P&L now use this estimate." });
      router.refresh();
    } catch {
      setNote({ ok: false, text: "The connection was interrupted. Please try again." });
    } finally { setBusy(false); }
  }

  if (!months.length) return null;
  return (
    <Card>
      <CardHeader title={`Your estimate for the open months${vertical ? ` of ${vertical}` : ""}`} right={<button type="button" onClick={save} disabled={busy || !changed} className="rounded-lg bg-navy px-4 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-50">{busy ? "Saving…" : "Save estimate"}</button>} />
      <CardBody className="p-0">
        <p className="px-5 pt-3 text-[13px] text-ink-muted">Revenue is the expected premium, and the pipeline at its conversion, at the brokerage %. A month left empty is estimated at your AOP achievement so far; enter 0 as the premium where you expect none.</p>
        {note && <p role="status" className={`mx-5 mt-2 rounded-lg px-3 py-2 text-[13px] font-semibold ${note.ok ? "bg-edgreen/10 text-edgreen" : "bg-edred/10 text-edred"}`}>{note.text}</p>}
        <div className="mt-3 overflow-x-auto">
          <table className="fm-table fm-sheet whitespace-nowrap">
            <thead><tr><th className="pin">Month</th><th className="r">AOP</th>{due && <th className="r" title="Brokerage of the policies that expire in the month, from the policy list">Renewals due</th>}<th className="r">At the achievement so far</th>{FIELDS.map((f) => <th key={f.key} className="r" title={f.hint}>{f.label}</th>)}<th className="r">Estimate in use</th></tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.label}>
                  <td className="pin font-semibold text-ink">{m.label}{(m.state === "running" || m.state === "due") && <span className="ml-1.5 text-[11.5px] font-normal text-ink-muted">{m.state === "due" ? "not posted yet" : "in progress"}</span>}</td>
                  <td className="r text-ink-muted">{money(m.aop)}</td>
                  {due && <td className="r text-ink-muted">{money(m.due!)}</td>}
                  <td className="r text-ink-muted">{money(m.atPace)}</td>
                  {FIELDS.map((f) => (
                    <td key={f.key} className="r">
                      <input inputMode="decimal" aria-label={`${f.label}, ${m.label}`} value={rows[m.label][f.key]} onChange={(e) => set(m.label, f.key, e.target.value)}
                        className={`rounded-md border border-[var(--border)] bg-card px-2 py-1 text-right font-mono text-[12.5px] outline-none focus:border-navy ${f.most === 100 ? "w-16" : "w-32"}`} />
                    </td>
                  ))}
                  <td className={`r font-semibold ${filled(m.label) && !wrong(m.label) ? "bg-gold/20" : "bg-edgreen/10"}`}>{money(used(m))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td className="pin">Total</td><td className="r">{money(total((m) => m.aop))}</td>{due && <td className="r">{money(total((m) => m.due!))}</td>}<td className="r">{money(total((m) => m.atPace))}</td><td colSpan={FIELDS.length} /><td className="r">{money(total(used))}</td></tr></tfoot>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}
