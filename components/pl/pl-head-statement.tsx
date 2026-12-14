"use client";

import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { HEAD_ROWS, type HeadRow } from "@/lib/pl/head-structure";
import { headCell, type HeadCol, type HeadCell } from "@/lib/pl/head-render";

/**
 * Renders the insurance-broker P&L Head hierarchy beautifully, driven by a list
 * of columns (value or variance). Used for the MIS P&L (Actual / AOP / Var /
 * Prior Year / YoY / LE) and the AOP management P&L (Plan / PY Actual / PY AOP /
 * Growth).
 */
export default function PLHeadStatement({
  columns,
  currency,
}: {
  columns: HeadCol[];
  currency: ReturnType<typeof useCurrency>;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="fm-table">
        <thead>
          <tr>
            <th style={{ width: "34%" }}>P&amp;L HEAD</th>
            {columns.map((c) => (
              <th key={c.key} className="r">
                {c.label.toUpperCase()}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {HEAD_ROWS.map((row) => (
            <HeadLine key={row.code} row={row} columns={columns} currency={currency} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HeadLine({
  row,
  columns,
  currency,
}: {
  row: HeadRow;
  columns: HeadCol[];
  currency: ReturnType<typeof useCurrency>;
}) {
  if (row.kind === "section") {
    return (
      <tr>
        <td
          colSpan={columns.length + 1}
          className="bg-navy-50 text-[10.5px] font-bold uppercase tracking-[1.5px] text-navy py-2"
        >
          {row.label}
        </td>
      </tr>
    );
  }

  const indent = row.level === 2 ? "pl-10" : row.level === 1 ? "pl-7" : "pl-3";
  const isMargin = row.kind === "margin";
  const isEbitda = row.code.startsWith("EBITDA");
  const isSubtotalStrong = row.kind === "subtotal" && row.strong;
  const isPct = row.kind === "pct";
  const isMemo = row.kind === "memo";

  let rowCls = "";
  let labelCls = "text-ink-muted";
  let valCls = "text-navy";

  if (isMargin) {
    rowCls = isEbitda ? "bg-edgreen-50/60 border-y-2 border-edgreen/30" : "bg-navy-50/50 border-y border-navy/20";
    labelCls = `${isEbitda ? "text-edgreen" : "text-navy"} font-bold uppercase tracking-[0.5px] text-[11.5px]`;
    valCls = `${isEbitda ? "text-edgreen" : "text-navy"} font-bold`;
  } else if (isSubtotalStrong) {
    rowCls = "bg-navy-50/30 border-y border-navy/15";
    labelCls = "text-navy font-bold";
    valCls = "text-navy font-bold";
  } else if (row.kind === "subtotal") {
    labelCls = "text-navy font-semibold";
    valCls = "text-navy font-semibold";
  } else if (row.kind === "group") {
    labelCls = "text-ink font-semibold";
    valCls = "text-ink font-semibold";
  } else if (isPct) {
    labelCls = "text-ink-subtle italic text-[11px]";
    valCls = "text-ink-subtle italic";
  } else if (isMemo) {
    labelCls = "text-ink-subtle uppercase tracking-wide text-[11px]";
    valCls = "text-ink-muted";
  }

  const fmt = (cell: HeadCell): string => {
    if (cell.num == null || cell.kind === "blank") return "—";
    if (cell.kind === "pct") return `${cell.num >= 0 ? (cell.favorable === undefined ? "" : "+") : ""}${cell.num.toFixed(1)}%`;
    if (cell.kind === "pp") return `${cell.num >= 0 ? "+" : ""}${cell.num.toFixed(1)} pp`;
    // currency
    const isVar = cell.favorable !== undefined;
    return `${isVar && cell.num >= 0 ? "+" : ""}${formatCurrencyLakhs(cell.num, currency)}`;
  };

  const cellColor = (cell: HeadCell): string => {
    if (cell.favorable === undefined) return valCls; // plain value column
    if (cell.neutral) return "text-ink-muted";
    return cell.favorable ? "text-edgreen" : "text-edred";
  };

  return (
    <tr className={rowCls}>
      <td className={`${indent} ${labelCls}`}>{row.label}</td>
      {columns.map((c) => {
        const cell = headCell(c, row);
        const isVar = cell.favorable !== undefined;
        return (
          <td key={c.key} className={`r font-mono ${isVar ? "" : valCls} ${cellColor(cell)}`}>
            {fmt(cell)}
          </td>
        );
      })}
    </tr>
  );
}
