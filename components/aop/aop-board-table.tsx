"use client";

import { useState } from "react";
import { CardBody, CardHeader, Card } from "@/components/ui/card";
import AopVerticalDetail from "@/components/aop/aop-vertical-detail";
import type { AopDetail } from "@/lib/aop-details";
import Money from "@/components/ui/money";
import { fyFor } from "@/lib/dept-costs/model";

const L = (v: number | string) => <Money v={v} />;

export type BoardRow = { id: string; name: string; cb: number; pc: number; dc: number; profit: number; growth: number; margin: number };

export default function AopBoardTable({
  rows,
  details,
  basisFy,
}: {
  rows: BoardRow[];
  details: Record<string, AopDetail>;
  basisFy: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const openRow = rows.find((r) => r.id === openId) ?? null;

  const tot = rows.reduce(
    (t, r) => ({ cb: t.cb + r.cb, pc: t.pc + r.pc, dc: t.dc + r.dc, profit: t.profit + r.profit }),
    { cb: 0, pc: 0, dc: 0, profit: 0 }
  );
  const totMargin = tot.cb > 0 ? (tot.profit / tot.cb) * 100 : 0;

  return (
    <Card>
      <CardHeader
        title="AOP by Vertical"
        tag={{ label: `${rows.length} verticals`, tone: "navy" }}
        right={<span className="text-[11px] text-ink-subtle">select a vertical for customer, cost &amp; P&amp;L detail</span>}
      />
      <CardBody className="p-0">
        <table className="fm-table">
          <thead>
            <tr>
              <th>Vertical</th>
              <th className="r">Committed Brokerage</th>
              <th className="r">Own Cost</th>
              <th className="r">Overhead</th>
              <th className="r">AOP Profit</th>
              <th className="r">Margin</th>
              <th className="r">Growth vs {basisFy}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                onClick={() => setOpenId(r.id)}
                className="cursor-pointer hover:bg-navy/[0.04] transition"
                title="View customer, cost & P&L detail"
              >
                <td className="font-semibold text-navy underline-offset-2 hover:underline">{r.name}</td>
                <td className="r font-semibold text-edgreen">{L(r.cb)}</td>
                <td className="r text-ink-subtle">{L(r.pc)}</td>
                <td className="r text-ink-subtle">{L(r.dc)}</td>
                <td className={`r font-semibold ${r.profit >= 0 ? "text-navy" : "text-edred"}`}>{L(r.profit)}</td>
                <td className="r">{r.margin.toFixed(1)}%</td>
                <td className={`r font-semibold ${r.growth >= 0 ? "text-edgreen" : "text-edred"}`}>
                  {r.growth >= 0 ? "+" : ""}{r.growth.toFixed(1)}%
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={7} className="text-center text-ink-subtle py-6">No AOP data is available.</td></tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="font-bold border-t-2 border-[var(--border)]">
                <td>Company Total</td>
                <td className="r text-edgreen">{L(tot.cb)}</td>
                <td className="r">{L(tot.pc)}</td>
                <td className="r">{L(tot.dc)}</td>
                <td className={`r ${tot.profit >= 0 ? "text-navy" : "text-edred"}`}>{L(tot.profit)}</td>
                <td className="r">{totMargin.toFixed(1)}%</td>
                <td className="r"></td>
              </tr>
            </tfoot>
          )}
        </table>
      </CardBody>

      <AopVerticalDetail
        title={openRow?.name ?? ""}
        subtitle={`Board Review · ${fyFor(1)}`}
        detail={openId ? details[openId] ?? EMPTY : null}
        onClose={() => setOpenId(null)}
      />
    </Card>
  );
}

const EMPTY: AopDetail = { customers: [], costs: [], brokerage: 0, ownCost: 0, midOffice: 0, support: 0, overhead: 0, cm1: 0, cm2: 0, profit: 0, margin: 0, premiumTotal: 0, clientCount: 0 };
