"use client";

import { useState } from "react";
import { CardBody, CardHeader, Card } from "@/components/ui/card";
import AopVerticalDetail from "@/components/aop/aop-vertical-detail";
import { EMPTY_DETAIL, type AopDetail } from "@/lib/aop-details";
import Money from "@/components/ui/money";
import { awaitsCost, beforeCost, planStatus } from "@/lib/aop/status";
import { shortOf } from "@/lib/aop/targets";
import type { AopSummary, PlanRow } from "@/lib/aop/summary";

const L = (v: number | string) => <Money v={v} />;
const Growth = ({ v }: { v: number | null }) => (v == null ? <span className="text-ink-subtle">—</span> : <span className={v >= 0 ? "text-edgreen" : "text-edred"}>{v >= 0 ? "+" : ""}{v.toFixed(1)}%</span>);

export default function AopBoardTable({ fiscalYear, basisYear, rows, details, total }: { fiscalYear: string; basisYear: string; rows: PlanRow[]; details: Record<string, AopDetail>; total: AopSummary["total"] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const openRow = rows.find((r) => r.id === openId) ?? null;
  const withFees = total.fees > 0, withTarget = rows.some((r) => r.target !== null), asked = rows.reduce((t, r) => t + (r.target ?? 0), 0);
  const Target = ({ t, plan }: { t: number | null; plan: number }) => (t === null ? <>—</> : <>{L(t)}{plan > 0 && shortOf(t, plan) > 0 && <span className="block whitespace-nowrap font-sans text-[12px] font-semibold text-edred">{L(shortOf(t, plan))} below</span>}</>);
  const fresh = rows.filter((r) => r.revenue > 0 && r.base <= 0).length;
  const waits = (r: PlanRow) => awaitsCost({ brokerage: r.revenue, costed: r.costed });
  const margin = (r: PlanRow) => (r.revenue > 0 ? `${((r.profit / r.revenue) * 100).toFixed(1)}%` : "—");

  return (
    <Card>
      <CardHeader
        title="AOP by Vertical"
        tag={{ label: `${rows.length} verticals` }}
        right={<span className="text-[12px] text-ink-subtle">Select a vertical for its clients, costs and P&amp;L</span>}
      />
      <CardBody className="p-0">
        <div className="overflow-x-auto">
          <table className="fm-table fm-sheet">
            <thead>
              <tr>
                <th className="pin">Vertical</th>
                <th>Status</th>
                <th className="r hi">Committed Brokerage</th>
                {withTarget && <th className="r">Target</th>}
                {withFees && <th className="r">Distribution Fees</th>}
                <th className="r">Own Cost</th>
                <th className="r">Mid Office and Support</th>
                <th className="r hi">EBITDA</th>
                <th className="r">EBITDA Margin</th>
                <th className="r">{basisYear} Latest Estimate</th>
                <th className="r hi">Growth</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => setOpenId(r.id)} className="cursor-pointer hover:bg-navy/[0.04] transition">
                  <td className="pin whitespace-nowrap font-semibold"><button className="text-left text-navy underline-offset-2 hover:underline">{r.name}</button><span className="block text-[12px] font-normal text-ink-subtle">{r.code}</span></td>
                  <td><span className={`pill ${planStatus(r.status).pill}`}>{planStatus(r.status).label}</span></td>
                  <td className="r font-semibold text-ink">{r.revenue ? L(r.revenue) : "—"}</td>
                  {withTarget && <td className="r"><Target t={r.target} plan={r.revenue} /></td>}
                  {withFees && <td className="r text-ink-subtle">{r.fees ? L(r.fees) : "—"}</td>}
                  <td className="r text-ink-subtle">{r.ownCost ? L(r.ownCost) : "—"}</td>
                  <td className="r text-ink-subtle">{r.overhead ? L(r.overhead) : waits(r) ? "" : "—"}{waits(r) && <span className={`font-sans text-[12.5px] ${r.overhead ? "block" : ""}`}>{r.overhead ? "Finance cost pending" : "Pending"}</span>}</td>
                  <td className="r font-semibold text-ink">{r.profit ? L(r.profit) : "—"}</td>
                  <td className="r">{margin(r)}</td>
                  <td className="r text-ink-subtle">{r.base ? L(r.base) : "—"}</td>
                  <td className="r font-semibold"><Growth v={r.growth} /></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={11} className="text-center text-ink-subtle py-6">No active verticals are set up.</td></tr>}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="font-bold border-t-2 border-[var(--border)]">
                  <td className="pin">Company Total</td>
                  <td />
                  <td className="r">{L(total.revenue)}</td>
                  {withTarget && <td className="r"><Target t={asked} plan={total.revenue} /></td>}
                  {withFees && <td className="r">{L(total.fees)}</td>}
                  <td className="r">{L(total.ownCost)}</td>
                  <td className="r">{L(total.overhead)}</td>
                  <td className="r">{L(total.profit)}</td>
                  <td className="r">{total.revenue > 0 ? `${total.margin.toFixed(1)}%` : "—"}</td>
                  <td className="r">{L(rows.reduce((t, r) => t + r.base, 0))}</td>
                  <td className="r"><Growth v={total.growth} /></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {total.planned < rows.length && total.planned > 0 && (
          <p className="px-4 py-2.5 text-[12px] text-ink-muted">Company growth covers the {total.planned} of {rows.length} verticals that have a plan so far.</p>
        )}
        {total.growth !== null && fresh > 0 && <p className="px-4 py-2.5 text-[12.5px] text-ink-muted">Company growth includes {fresh} {fresh === 1 ? "vertical that has" : "verticals that have"} no Latest Estimate to compare with.</p>}
        {total.uncosted > 0 && <p className="px-4 py-2.5 text-[12.5px] text-ink-muted">EBITDA is {beforeCost(total.uncosted).toLowerCase()}, which Finance adds after submission.</p>}
      </CardBody>

      <AopVerticalDetail
        title={openRow ? `${openRow.code} · ${openRow.name}` : ""}
        subtitle={`Board Review · ${fiscalYear}`}
        detail={openId ? details[openId] ?? EMPTY_DETAIL : null}
        onClose={() => setOpenId(null)}
      />
    </Card>
  );
}
