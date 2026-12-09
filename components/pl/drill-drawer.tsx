"use client";

import { useEffect, useState } from "react";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";

export type DrillTarget = {
  accountId: string;
  name: string;
  type: "revenue" | "expense";
  scopeLabel: string;
};

type Line = {
  id: string;
  entry_number: string;
  entry_date: string | null;
  narration: string;
  bu: string;
  debit: number;
  credit: number;
  amount: number;
};

/**
 * Slide-over panel listing the posted journal lines behind a single P&L cell.
 * Drill-to-transaction / audit-to-source.
 */
export default function DrillDrawer({
  target,
  periodIds,
  bu,
  onClose,
}: {
  target: DrillTarget | null;
  periodIds: string[];
  bu?: string;
  onClose: () => void;
}) {
  const currency = useCurrency();
  const [lines, setLines] = useState<Line[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams({
      accountId: target.accountId,
      periods: periodIds.join(","),
      type: target.type,
    });
    if (bu) qs.set("bu", bu);
    fetch(`/api/pl/drill?${qs.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) {
          setError(d.error);
          setLines([]);
        } else {
          setLines(d.lines ?? []);
          setTotal(d.total ?? 0);
        }
      })
      .catch((e) => !cancelled && setError(e?.message ?? "Failed to load"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [target, periodIds, bu]);

  // Close on Escape
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  if (!target) return null;

  return (
    <div className="fixed inset-0 z-[200] flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-[1px]" onClick={onClose} />
      {/* Panel */}
      <div className="relative w-full max-w-[640px] h-full bg-[rgb(var(--surface-rgb))] shadow-2xl flex flex-col animate-[slidein_.18s_ease]">
        <style>{`@keyframes slidein{from{transform:translateX(24px);opacity:.6}to{transform:translateX(0);opacity:1}}`}</style>

        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border)] bg-navy text-white flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-[2px] text-white/50">Drill-to-transaction</div>
            <div className="text-[17px] font-bold truncate">{target.name}</div>
            <div className="text-[11px] text-white/60 mt-0.5">{target.scopeLabel}</div>
          </div>
          <button
            onClick={onClose}
            className="text-white/70 hover:text-white text-[20px] leading-none px-2"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Summary */}
        <div className="px-5 py-3 border-b border-[var(--border)] flex items-center gap-4 bg-card">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-ink-subtle">Lines</div>
            <div className="text-[16px] font-bold text-navy">{loading ? "…" : lines.length}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-ink-subtle">Net to P&amp;L</div>
            <div className="text-[16px] font-bold text-navy font-mono">
              {loading ? "…" : formatCurrencyLakhs(total, currency)}
            </div>
          </div>
          <div className="flex-1" />
          <span className="text-[10.5px] text-ink-subtle italic">Posted entries only</span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {error && (
            <div className="m-5 p-3 rounded-lg bg-edred/10 border border-edred/30 text-edred text-[12.5px]">
              {error}
            </div>
          )}
          {loading && <div className="p-6 text-center text-ink-subtle text-[13px]">Loading transactions…</div>}
          {!loading && !error && lines.length === 0 && (
            <div className="p-6 text-center text-ink-subtle text-[13px]">No posted transactions in this scope.</div>
          )}
          {!loading && lines.length > 0 && (
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-navy-50 text-navy">
                <tr className="text-left">
                  <th className="px-4 py-2 font-bold">Date</th>
                  <th className="px-2 py-2 font-bold">Entry</th>
                  <th className="px-2 py-2 font-bold">Narration</th>
                  <th className="px-2 py-2 font-bold">Vertical</th>
                  <th className="px-4 py-2 font-bold text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id} className="border-b border-[var(--border)] hover:bg-navy-50/40">
                    <td className="px-4 py-2 whitespace-nowrap text-ink-muted">{l.entry_date ?? "—"}</td>
                    <td className="px-2 py-2 whitespace-nowrap font-mono text-ink-subtle">{l.entry_number}</td>
                    <td className="px-2 py-2 text-ink-muted max-w-[200px] truncate" title={l.narration}>
                      {l.narration}
                    </td>
                    <td className="px-2 py-2 text-ink-subtle text-[11px] max-w-[130px] truncate" title={l.bu}>
                      {l.bu}
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-bold text-navy whitespace-nowrap">
                      {formatCurrencyLakhs(l.amount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
