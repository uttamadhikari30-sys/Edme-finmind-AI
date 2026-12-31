"use client";

import { Fragment, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { BUCKET_LABEL, BUCKETS, type Bucket, type CostHead } from "@/lib/pl/cost-control";

const CR = 1e7;
const TONE: Record<Bucket, string> = { direct: "text-edgreen", mid: "text-gold", support: "text-navy" };

/** Finance sets the company amount of each P&L head of a category, in ₹ Cr. `now`: the amounts in rupees as they stand. */
export default function HeadEditor({ title, note, heads, now, busy, onSave, onReset, onCancel }: {
  title: string; note: string; heads: CostHead[]; now: Record<string, number>; busy: boolean;
  onSave: (amounts: Record<string, number>) => void; onReset: () => void; onCancel: () => void;
}) {
  const currency = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, currency);
  const [start] = useState<Record<string, string>>(() => Object.fromEntries(heads.map((h) => [h.code, (now[h.code] / CR).toFixed(2)]))), [edits, setEdits] = useState(start);
  // An amount nobody touched keeps its rupees; the field shows it to two decimals of a crore.
  const amount = (h: CostHead) => (edits[h.code] === start[h.code] ? now[h.code] : (Number(edits[h.code]) || 0) * CR), sum = (list: CostHead[]) => list.reduce((t, h) => t + amount(h), 0);
  return (
    <Card className="border-2 border-navy/30">
      <CardBody className="p-0">
        <div className="flex items-center gap-3 px-5 py-3 border-b border-[var(--border)] flex-wrap">
          <div className="min-w-[240px] flex-1">
            <h3 className="font-serif text-[16px] font-bold text-navy">{title}</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-muted">{note}</p>
          </div>
          <button onClick={onReset} disabled={busy} className="px-3 py-1.5 rounded-lg border border-edred/30 text-[11.5px] font-semibold text-edred hover:bg-edred/[0.08] disabled:opacity-50">
            Reset to default
          </button>
          <button onClick={onCancel} disabled={busy} className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[11.5px] font-semibold text-ink-muted hover:text-navy disabled:opacity-50">
            Cancel
          </button>
          <button onClick={() => onSave(Object.fromEntries(heads.map((h) => [h.code, amount(h)])))} disabled={busy} className="px-4 py-1.5 rounded-lg bg-navy text-white text-[11.5px] font-bold hover:bg-navy/90 disabled:opacity-50">
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="fm-table">
            <thead><tr><th>Expense Head</th><th className="r">Company ₹ Cr</th></tr></thead>
            <tbody>
              {BUCKETS.map((b) => {
                const own = heads.filter((h) => h.bucket === b);
                return own.length > 0 && (
                  <Fragment key={b}>
                    <tr className="bg-navy-50/40">
                      <td className={`uppercase tracking-[0.5px] text-[11px] font-bold ${TONE[b]}`}>{BUCKET_LABEL[b]}</td>
                      <td className="r font-mono font-bold text-navy">{C(sum(own))}</td>
                    </tr>
                    {own.map((h) => (
                      <tr key={h.code}>
                        <td className="text-ink-muted">{h.label}</td>
                        <td className="r">
                          <input
                            type="number" step="0.01" min="0" aria-label={h.label}
                            value={edits[h.code] ?? ""}
                            onChange={(e) => setEdits((s) => ({ ...s, [h.code]: e.target.value }))}
                            className="w-28 text-right font-mono text-[13px] px-2 py-1 rounded-md border border-[var(--border)] bg-card text-ink focus:border-navy focus:outline-none"
                          />
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
              <tr className="bg-navy-50/60 border-y-2 border-navy/20 font-bold">
                <td className="text-navy uppercase tracking-[0.5px] text-[11.5px]">Company total</td>
                <td className="r font-mono text-navy">{C(sum(heads))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}
