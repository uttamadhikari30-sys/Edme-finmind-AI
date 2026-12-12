"use client";

import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { HEAD_ROWS, type HeadRow, type Vals } from "@/lib/pl/head-structure";

/**
 * Renders the insurance-broker P&L Head hierarchy beautifully — Premium & yield,
 * revenue split, Front/Mid-office payroll & non-payroll, CM1/CM2, Common Cost,
 * Normalised & Revised EBITDA — with a primary and a comparison column and
 * variance. Used for both the MIS P&L (Actual vs AOP) and the AOP management
 * P&L (Plan vs current-year basis).
 */
export default function PLHeadStatement({
  primary,
  compare,
  primaryLabel,
  compareLabel,
  neutralVariance = false,
  currency,
}: {
  primary: Vals;
  compare?: Vals;
  primaryLabel: string;
  compareLabel?: string;
  neutralVariance?: boolean;
  currency: ReturnType<typeof useCurrency>;
}) {
  const hasCompare = !!compare;

  return (
    <div className="overflow-x-auto">
      <table className="fm-table">
        <thead>
          <tr>
            <th style={{ width: "44%" }}>P&amp;L HEAD</th>
            <th className="r">{primaryLabel.toUpperCase()}</th>
            {hasCompare && <th className="r">{(compareLabel ?? "COMPARE").toUpperCase()}</th>}
            {hasCompare && <th className="r">{neutralVariance ? "GROWTH ₹" : "VAR ₹"}</th>}
            {hasCompare && <th className="r">{neutralVariance ? "GROWTH %" : "VAR %"}</th>}
          </tr>
        </thead>
        <tbody>
          {HEAD_ROWS.map((row) => (
            <HeadLine
              key={row.code}
              row={row}
              primary={primary}
              compare={compare}
              hasCompare={hasCompare}
              neutralVariance={neutralVariance}
              currency={currency}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HeadLine({
  row,
  primary,
  compare,
  hasCompare,
  neutralVariance,
  currency,
}: {
  row: HeadRow;
  primary: Vals;
  compare?: Vals;
  hasCompare: boolean;
  neutralVariance: boolean;
  currency: ReturnType<typeof useCurrency>;
}) {
  const colSpanAll = hasCompare ? 5 : 2;
  const isPct = row.kind === "pct";
  const isMemo = row.kind === "memo";

  // ── Section header band ─────────────────────────────────────────────
  if (row.kind === "section") {
    return (
      <tr>
        <td colSpan={colSpanAll} className="bg-navy-50 text-[10.5px] font-bold uppercase tracking-[1.5px] text-navy py-2">
          {row.label}
        </td>
      </tr>
    );
  }

  const pv = primary[row.code] ?? 0;
  const cv = compare?.[row.code] ?? 0;

  const fmt = (v: number) => (isPct ? `${v.toFixed(1)}%` : formatCurrencyLakhs(v, currency));

  // Variance (₹ for value rows; percentage-points for pct rows)
  const varAbs = pv - cv;
  const varPctVal = isPct
    ? pv - cv // pp difference
    : cv !== 0
    ? (varAbs / Math.abs(cv)) * 100
    : null;

  const favorable = row.cost ? varAbs <= 0 : varAbs >= 0;
  const varColor = neutralVariance
    ? "text-ink-muted"
    : favorable
    ? "text-edgreen"
    : "text-edred";

  // ── Row styling by kind ─────────────────────────────────────────────
  const indent = row.level === 2 ? "pl-10" : row.level === 1 ? "pl-7" : "pl-3";

  const isMargin = row.kind === "margin";
  const isEbitda = row.code.startsWith("EBITDA");
  const isSubtotalStrong = row.kind === "subtotal" && row.strong;

  let rowCls = "";
  let labelCls = "text-ink-muted";
  let valCls = "text-navy";

  if (isMargin) {
    rowCls = isEbitda
      ? "bg-edgreen-50/60 border-y-2 border-edgreen/30"
      : "bg-navy-50/50 border-y border-navy/20";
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
  } else {
    labelCls = "text-ink-muted";
    valCls = "text-ink-muted";
  }

  return (
    <tr className={rowCls}>
      <td className={`${indent} ${labelCls}`}>{row.label}</td>
      <td className={`r font-mono ${valCls}`}>{fmt(pv)}</td>
      {hasCompare && (
        <td className="r font-mono text-ink-subtle">{isMemo || isPct || row.kind === "leaf" || row.kind === "group" || row.kind === "subtotal" || isMargin ? fmt(cv) : "—"}</td>
      )}
      {hasCompare && (
        <td className={`r font-mono ${varColor}`}>
          {isPct
            ? `${varAbs >= 0 ? "+" : ""}${varAbs.toFixed(1)} pp`
            : `${varAbs >= 0 ? "+" : ""}${formatCurrencyLakhs(varAbs, currency)}`}
        </td>
      )}
      {hasCompare && (
        <td className={`r font-mono ${varColor}`}>
          {isPct || varPctVal == null ? "—" : `${varPctVal >= 0 ? "+" : ""}${varPctVal.toFixed(1)}%`}
        </td>
      )}
    </tr>
  );
}
