"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { AopDetail } from "@/lib/aop-details";
import { AOP_CONV_THRESHOLD } from "@/lib/aop/economics";
import Money from "@/components/ui/money";
import AopPl, { firstView, type PlView } from "@/components/aop/pl-view";
import { cn } from "@/lib/utils";

/** Cost categories in the words used on every AOP page. */
const CATEGORY: Record<string, string> = { hiring: "Hiring", direct: "Direct cost", mid_office: "Mid office cost", back_office: "Support expenses" };
const BASIS: Record<string, string> = { renewal: "Renewal", new: "New" };

/** One vertical's AOP: its P&L, where the brokerage goes, its clients and its cost lines.
 *  Opened from Board Review and Approvals. */
export default function AopVerticalDetail({ title, subtitle, detail, onClose }: { title: string; subtitle?: string; detail: AopDetail | null; onClose: () => void }) {
  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, onClose]);

  const [view, setView] = useState<PlView | null>(null);
  if (!detail) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="my-4 w-full max-w-5xl rounded-2xl border border-[var(--border)] bg-[rgb(var(--surface-rgb))] shadow-card" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <h3 className="truncate font-serif text-[18px] font-semibold leading-tight text-ink">{title}</h3>
            {subtitle && <p className="text-[12.5px] text-ink-muted">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-card text-ink-muted transition hover:border-navy hover:text-navy"><X size={16} /></button>
        </div>

        <div className="space-y-5 p-5">
          <AopPl
            title="Profit & Loss" view={view ?? firstView(detail.paper)} onView={setView}
            figures={{ before: detail.brokerage - detail.paper, impact: detail.paper, hiring: detail.hiring, direct: detail.ownCost - detail.hiring - detail.dept, dept: detail.dept, midOffice: detail.midOffice, support: detail.support }}
            note={<>{detail.clientCount} client lines, planned premium <Money v={detail.premiumTotal} />.</>}
          />

          <div className="rounded-xl border border-[var(--border)] p-4">
            <h4 className="mb-2 text-[13px] font-semibold text-ink">Where the brokerage goes</h4>
            <Composition d={detail} />
            <h4 className="mb-2 mt-4 text-[13px] font-semibold text-ink">Largest clients by brokerage</h4>
            <TopClients rows={detail.customers.slice(0, 8)} />
          </div>

          <Block title="Clients" count={detail.customers.length}>
            <div className="max-h-[320px] overflow-auto">
              <table className="fm-table" style={{ minWidth: 920 }}>
                <thead><tr><th>Client</th><th>Product</th><th>Type</th><th className="r">Premium</th><th className="r">Conversion %</th><th className="r">Brokerage %</th><th className="r">Normal Brokerage</th><th className="r">Consultation Paper Impact</th><th className="r">Brokerage</th></tr></thead>
                <tbody>
                  {detail.customers.map((c, i) => (
                    <tr key={i} className={cn(!c.counts && "text-ink-subtle")}>
                      <td className={cn("font-semibold", c.counts && "text-ink")}>{c.client}</td>
                      <td>{c.product}</td>
                      <td><span className={cn("pill", c.basis === "renewal" ? "pill-green" : "pill-navy")}>{BASIS[c.basis] ?? "—"}</span></td>
                      <td className="r"><Money v={c.premium} /></td>
                      <td className="r">{c.basis === "renewal" ? "—" : `${c.conversionPct}%`}{!c.counts && <span className="block font-sans text-[11.5px]">Not counted</span>}</td>
                      <td className="r">{+c.brokPct.toFixed(2)}%</td>
                      <td className="r"><Money v={c.brokerage - c.paper} /></td>
                      <td className="r">{c.paper ? <Money v={c.paper} plus /> : "—"}</td>
                      <td className="r font-semibold"><Money v={c.brokerage} /></td>
                    </tr>
                  ))}
                  {detail.customers.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-ink-subtle">No client lines have been planned for this vertical.</td></tr>}
                </tbody>
              </table>
            </div>
          </Block>

          <Block title="Cost" count={detail.costs.length}>
            <div className="overflow-x-auto">
              <table className="fm-table" style={{ minWidth: 560 }}>
                <thead><tr><th>Cost line</th><th>Category</th><th className="r">Headcount</th><th className="r">Amount</th></tr></thead>
                <tbody>
                  {detail.costs.map((c, i) => (
                    <tr key={i}>
                      <td className="font-semibold text-ink">{CATEGORY[c.label] ?? c.label}</td>
                      <td><span className={cn("pill", c.category === "mid_office" || c.category === "back_office" ? "pill-gold" : "pill-navy")}>{CATEGORY[c.category] ?? c.category}</span>{c.from && <span className="ml-2 text-ink-muted">{c.from}</span>}</td>
                      <td className="r">{c.headcount || "—"}</td>
                      <td className="r font-semibold"><Money v={c.amount} /></td>
                    </tr>
                  ))}
                  {detail.costs.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-ink-subtle">No cost lines have been entered for this vertical.</td></tr>}
                </tbody>
                {detail.costs.length > 0 && (
                  <tfoot><tr className="border-t-2 border-[var(--border)] font-bold"><td colSpan={3}>Total cost</td><td className="r"><Money v={detail.ownCost + detail.overhead} /></td></tr></tfoot>
                )}
              </table>
            </div>
          </Block>

          <p className="text-[12.5px] text-ink-subtle">
            Committed brokerage counts renewals, and new business from {AOP_CONV_THRESHOLD}% conversion. Contribution Margin 1 is brokerage less own cost, Contribution Margin 2 is after mid office cost, and EBITDA is after support expenses.
          </p>
        </div>
      </div>
    </div>
  );
}

function Block({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)]">
      <h4 className="border-b border-[var(--border)] px-4 py-2.5 text-[13px] font-semibold text-ink">{title}<span className="ml-2 text-[12px] font-normal text-ink-subtle">{count} {count === 1 ? "line" : "lines"}</span></h4>
      {children}
    </div>
  );
}

/** Own cost, mid office, support and EBITDA as shares of brokerage. When cost is higher, it is the whole. */
function Composition({ d }: { d: AopDetail }) {
  const parts = [
    { label: "Own cost", v: d.ownCost, color: "var(--cost-a)" }, { label: "Mid office cost", v: d.midOffice, color: "var(--cost-b)" },
    { label: "Support expenses", v: d.support, color: "rgb(var(--gold-rgb))" }, { label: "EBITDA", v: d.profit, color: "var(--profit)" },
  ], whole = Math.max(d.brokerage, d.ownCost + d.overhead, 1);
  return (
    <div>
      <div className="flex h-7 w-full overflow-hidden rounded-md bg-bg-alt/60">{parts.map((p) => <i key={p.label} className="h-full" style={{ width: `${(Math.max(0, p.v) / whole) * 100}%`, background: p.color }} />)}</div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-muted">
        {parts.map((p) => <span key={p.label} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />{p.label} <b className="font-mono text-ink"><Money v={p.v} /></b></span>)}
      </div>
    </div>
  );
}

function TopClients({ rows }: { rows: AopDetail["customers"] }) {
  const max = Math.max(...rows.map((r) => r.brokerage), 1);
  if (!rows.length) return <p className="text-[12.5px] text-ink-subtle">No client lines yet.</p>;
  return (
    <div className="space-y-1.5">
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2 text-[12.5px]">
          <div className="w-[34%] truncate text-ink-muted" title={r.client}>{r.client}</div>
          <div className="h-3.5 flex-1 overflow-hidden rounded-sm bg-bg-alt/60"><i className="block h-full rounded-sm" style={{ width: `${(Math.max(0, r.brokerage) / max) * 100}%`, background: "var(--navy)" }} /></div>
          <div className="w-[104px] text-right font-mono font-semibold text-ink"><Money v={r.brokerage} /></div>
        </div>
      ))}
    </div>
  );
}
