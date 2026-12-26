"use client";

import { useEffect } from "react";
import type { AopDetail } from "@/lib/aop-details";
import Money from "@/components/ui/money";
import { formatCurrencyLakhs } from "@/lib/currency";

const L = (v: number | string) => <Money v={v} />;
const CAT_LABEL: Record<string, string> = {
  hiring: "Hiring / people",
  direct: "Direct cost",
  mid_office: "Mid-office (Finance)",
  back_office: "Back-office (Finance)",
};

/* Vertical drill-down — Customer Details, Cost Details, a P&L-format statement
 * and a chart, in a modal. Opened from the AOP Board / Approvals tables. */
export default function AopVerticalDetail({
  title,
  subtitle,
  detail,
  onClose,
}: {
  title: string;
  subtitle?: string;
  detail: AopDetail | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, onClose]);

  if (!detail) return null;

  const topClients = detail.customers.slice(0, 8);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl my-4 rounded-2xl border border-[var(--border)] bg-[rgb(var(--surface-rgb))] shadow-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start gap-3 px-5 py-4 border-b border-[var(--border)]">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">AOP drill-down · Edme Platform MIS</div>
            <h3 className="text-[17px] font-extrabold text-navy leading-tight truncate">{title}</h3>
            {subtitle && <div className="text-[11px] text-ink-muted">{subtitle}</div>}
          </div>
          <button
            onClick={onClose}
            className="ml-auto w-8 h-8 rounded-lg border border-[var(--border)] bg-card text-ink-muted hover:text-edred hover:border-edred transition flex items-center justify-center text-[14px] flex-shrink-0"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* P&L statement + chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* P&L format */}
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <div className="px-4 py-2.5 bg-bg-alt/50 border-b border-[var(--border)] text-[12.5px] font-bold text-navy">
                Profit &amp; Loss — {title.split("·").pop()?.trim() ?? title}
              </div>
              <table className="w-full text-[12.5px]">
                <tbody>
                  <PLRow label="Committed Brokerage" value={L(detail.brokerage)} tone="green" bold />
                  <PLRow label="less: Own cost" value={<>({L(detail.ownCost)})</>} indent />
                  <PLRow label="CM1 (Contribution Margin)" value={L(detail.cm1)} subtotal />
                  <PLRow label="less: Mid Office Cost" value={<>({L(detail.midOffice)})</>} indent />
                  <PLRow label="CM2 (Contribution Margin)" value={L(detail.cm2)} subtotal />
                  <PLRow label="less: Support Expenses" value={<>({L(detail.support)})</>} indent />
                  <PLRow label="Operating Profit" value={L(detail.profit)} tone={detail.profit >= 0 ? "navy" : "red"} bold total />
                  <tr className="border-t border-[var(--border-2)]">
                    <td className="px-4 py-2 text-ink-muted">Operating margin</td>
                    <td className={`px-4 py-2 text-right font-mono font-bold ${detail.margin >= 0 ? "text-gold" : "text-edred"}`}>
                      {detail.margin.toFixed(1)}%
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="px-4 py-2 border-t border-[var(--border)] text-[11px] text-ink-subtle">
                {detail.clientCount} client lines · planned premium {L(detail.premiumTotal)}
              </div>
            </div>

            {/* Chart */}
            <div className="rounded-xl border border-[var(--border)] p-4">
              <div className="text-[12.5px] font-bold text-navy mb-2">Cost composition</div>
              <PLCompositionBar brokerage={detail.brokerage} ownCost={detail.ownCost} midOffice={detail.midOffice} support={detail.support} profit={detail.profit} />
              <div className="text-[12.5px] font-bold text-navy mt-4 mb-2">Top clients by brokerage</div>
              <TopClientsChart rows={topClients} />
            </div>
          </div>

          {/* Customer Details */}
          <div className="rounded-xl border border-[var(--border)] overflow-hidden">
            <div className="px-4 py-2.5 bg-bg-alt/50 border-b border-[var(--border)] text-[12.5px] font-bold text-navy flex items-center gap-2">
              Client Details <span className="text-[11px] font-semibold text-ink-subtle">({detail.customers.length} lines)</span>
            </div>
            <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
              <table className="w-full text-[12px]">
                <thead className="sticky top-0 bg-card">
                  <tr className="text-ink-subtle text-[11px] uppercase tracking-wider border-b border-[var(--border-2)]">
                    <th className="text-left py-2 px-4 font-bold">Client</th>
                    <th className="text-left py-2 px-3 font-bold">Product</th>
                    <th className="text-left py-2 px-3 font-bold">Basis</th>
                    <th className="text-right py-2 px-3 font-bold">Premium</th>
                    <th className="text-right py-2 px-3 font-bold">Brokerage %</th>
                    <th className="text-right py-2 px-3 font-bold">Conversion %</th>
                    <th className="text-right py-2 px-4 font-bold">Brokerage</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.customers.map((c, i) => (
                    <tr key={i} className={`border-b border-[var(--border-2)] last:border-0 ${c.counts ? "" : "opacity-60"}`}>
                      <td className="py-2 px-4 font-semibold text-ink">{c.client}</td>
                      <td className="py-2 px-3 text-ink-muted">{c.product}</td>
                      <td className="py-2 px-3">
                        <span className={`pill ${c.basis === "renewal" ? "pill-green" : "pill-navy"}`}>{c.basis}</span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-ink-subtle">{L(c.premium)}</td>
                      <td className="py-2 px-3 text-right font-mono">{c.brokPct}%</td>
                      <td className="py-2 px-3 text-right font-mono">
                        {c.conversionPct}%{!c.counts && <span className="ml-1 text-[11px] text-edred font-bold" title="Below 60% — excluded from committed brokerage">✕</span>}
                      </td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-edgreen">{L(c.brokerage)}</td>
                    </tr>
                  ))}
                  {detail.customers.length === 0 && (
                    <tr><td colSpan={7} className="text-center text-ink-subtle py-6">No client lines have been planned for this vertical.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cost Details */}
          <div className="rounded-xl border border-[var(--border)] overflow-hidden">
            <div className="px-4 py-2.5 bg-bg-alt/50 border-b border-[var(--border)] text-[12.5px] font-bold text-navy flex items-center gap-2">
              Cost Details <span className="text-[11px] font-semibold text-ink-subtle">({detail.costs.length} lines)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-ink-subtle text-[11px] uppercase tracking-wider border-b border-[var(--border-2)]">
                    <th className="text-left py-2 px-4 font-bold">Cost line</th>
                    <th className="text-left py-2 px-3 font-bold">Category</th>
                    <th className="text-right py-2 px-3 font-bold">Headcount</th>
                    <th className="text-right py-2 px-4 font-bold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.costs.map((c, i) => (
                    <tr key={i} className="border-b border-[var(--border-2)] last:border-0">
                      <td className="py-2 px-4 font-semibold text-ink">{c.label}</td>
                      <td className="py-2 px-3">
                        <span className={`pill ${OVERHEAD(c.category) ? "pill-gold" : "pill-navy"}`}>{CAT_LABEL[c.category] ?? c.category}</span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-ink-subtle">{c.headcount || "—"}</td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-edred">{L(c.amount)}</td>
                    </tr>
                  ))}
                  {detail.costs.length === 0 && (
                    <tr><td colSpan={4} className="text-center text-ink-subtle py-6">No cost lines have been entered for this vertical.</td></tr>
                  )}
                </tbody>
                {detail.costs.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-[var(--border)] font-bold">
                      <td className="py-2 px-4 text-navy" colSpan={3}>Total cost (own {L(detail.ownCost)} + mid office {L(detail.midOffice)} + support {L(detail.support)})</td>
                      <td className="py-2 px-4 text-right font-mono text-edred">{L(detail.ownCost + detail.overhead)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          <p className="text-[11px] text-ink-subtle">
            Committed brokerage counts renewal lines and new business with conversion ≥ 60%. CM1 = brokerage − own cost; CM2 = CM1 − mid office cost; Operating Profit = CM2 − support expenses. Figures from the vertical&apos;s AOP plan &amp; cost entries.
          </p>
        </div>
      </div>
    </div>
  );
}

function OVERHEAD(cat: string) {
  return cat === "mid_office" || cat === "back_office";
}

function PLRow({ label, value, tone, bold, indent, subtotal, total }: {
  label: string; value: React.ReactNode; tone?: "green" | "navy" | "red"; bold?: boolean; indent?: boolean; subtotal?: boolean; total?: boolean;
}) {
  const color = tone === "green" ? "text-edgreen" : tone === "red" ? "text-edred" : tone === "navy" ? "text-navy" : "text-ink";
  return (
    <tr className={`${subtotal || total ? "border-t border-[var(--border-2)] bg-bg-alt/30" : ""}`}>
      <td className={`px-4 py-2 ${indent ? "pl-8 text-ink-muted" : ""} ${bold || subtotal ? "font-bold text-navy" : ""}`}>{label}</td>
      <td className={`px-4 py-2 text-right font-mono ${bold ? "font-extrabold" : "font-semibold"} ${color}`}>{value}</td>
    </tr>
  );
}

/* Horizontal 100%-of-brokerage composition bar: BH cost + mid office + support + profit. */
function PLCompositionBar({ brokerage, ownCost, midOffice, support, profit }: { brokerage: number; ownCost: number; midOffice: number; support: number; profit: number }) {
  const base = brokerage > 0 ? brokerage : 1;
  const seg = (v: number) => `${Math.max(0, (v / base) * 100)}%`;
  const lossProfit = profit < 0;
  return (
    <div>
      <div className="h-7 w-full rounded-lg overflow-hidden flex bg-bg-alt/60 border border-[var(--border-2)]">
        <div className="h-full bg-edred/80 flex items-center justify-center" style={{ width: seg(ownCost) }} title={`Own cost ${formatCurrencyLakhs(ownCost)}`} />
        <div className="h-full bg-gold flex items-center justify-center" style={{ width: seg(midOffice) }} title={`Mid office ${formatCurrencyLakhs(midOffice)}`} />
        <div className="h-full bg-edpurple/80 flex items-center justify-center" style={{ width: seg(support) }} title={`Support ${formatCurrencyLakhs(support)}`} />
        {!lossProfit && <div className="h-full bg-edgreen flex items-center justify-center" style={{ width: seg(profit) }} title={`Profit ${formatCurrencyLakhs(profit)}`} />}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px]">
        <Legend color="bg-edred/80" label="Own cost" value={L(ownCost)} />
        <Legend color="bg-gold" label="Mid office" value={L(midOffice)} />
        <Legend color="bg-edpurple/80" label="Support" value={L(support)} />
        <Legend color="bg-edgreen" label="Op. profit" value={L(profit)} />
      </div>
    </div>
  );
}
function Legend({ color, label, value }: { color: string; label: string; value: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-ink-muted">
      <span className={`w-2.5 h-2.5 rounded-sm ${color}`} /> {label} <b className="font-mono text-ink">{value}</b>
    </span>
  );
}

/* Top clients horizontal bar chart. */
function TopClientsChart({ rows }: { rows: { client: string; brokerage: number }[] }) {
  const max = Math.max(...rows.map((r) => r.brokerage), 1);
  if (rows.length === 0) return <div className="text-[11px] text-ink-subtle py-2">No client lines.</div>;
  return (
    <div className="space-y-1.5">
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2 text-[11px]">
          <div className="w-[38%] truncate text-ink-muted" title={r.client}>{r.client}</div>
          <div className="flex-1 h-4 rounded bg-bg-alt/60 overflow-hidden">
            <div className="h-full bg-navy/80 rounded" style={{ width: `${(r.brokerage / max) * 100}%` }} />
          </div>
          <div className="w-[64px] text-right font-mono font-semibold text-navy">{L(r.brokerage)}</div>
        </div>
      ))}
    </div>
  );
}
