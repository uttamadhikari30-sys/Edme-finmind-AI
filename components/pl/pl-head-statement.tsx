"use client";

import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { HEAD_ROWS, type HeadRow } from "@/lib/pl/head-structure";
import { headCell, type HeadBand, type HeadCol, type HeadCell } from "@/lib/pl/head-render";

/**
 * Renders the insurance-broker P&L Head hierarchy beautifully, driven by a list
 * of columns (value or variance). Used for the MIS P&L (Actual / AOP / Var /
 * Prior Year / YoY / LE) and the AOP management P&L (Plan / PY Actual / PY AOP /
 * Growth).
 */
export default function PLHeadStatement({
  columns,
  currency,
  bands,
}: {
  columns: HeadCol[];
  currency: ReturnType<typeof useCurrency>;
  /** Names over the columns, each over `span` of them. */
  bands?: HeadBand[];
}) {
  return (
    <div className="max-h-[76vh] overflow-auto">
      <table className="fm-table">
        <thead>
          {bands && (
            <tr>
              <th rowSpan={2} className="left-0 min-w-[150px] align-bottom sm:min-w-[236px]" style={{ zIndex: 6 }}>P&amp;L HEAD</th>
              {bands.map((b) => <BandHead key={b.key} band={b} />)}
            </tr>
          )}
          <tr>
            {!bands && <th className="left-0 min-w-[150px] sm:min-w-[236px]" style={{ width: "34%", zIndex: 5 }}>P&amp;L HEAD</th>}
            {columns.map((c) => {
              const [name, note] = c.label.split(" ("); // "Dec 2026 (not complete)" takes two lines, and a narrow column
              return (
                <th key={c.key} className={`r ${bands ? "min-w-[96px] max-w-[150px]" : ""} ${c.edge ? "border-l border-[var(--border)]" : ""}`} style={bands ? { top: BAND_H, whiteSpace: "normal" } : undefined}>
                  {name.toUpperCase()}
                  {note && <span className="block text-[10.5px] font-normal text-ink-subtle">{note.replace(/\)$/, "")}</span>}
                </th>
              );
            })}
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

/** The first of two rows of headings has a fixed height, so the second stays right below it. */
export const BAND_H = 50;
/** A name with its note, in a file. */
export const fileName = (b: { name: string; note?: string }) => (b.note ? `${b.name} (${b.note})` : b.name);
export function BandHead({ band: b }: { band: HeadBand }) {
  const text = <><span className="block truncate text-[12.5px]">{b.name}</span>{b.note && <span className="block truncate text-[10.5px] font-normal text-ink-subtle">{b.note}</span>}</>;
  return (
    <th colSpan={b.span} data-text={fileName(b)} className={`border-l border-[var(--border)] ${b.sum ? "text-navy" : ""}`} style={{ height: BAND_H, textAlign: "center", paddingTop: 4, paddingBottom: 4 }}>
      {b.toggle ? (
        <button type="button" onClick={b.toggle} aria-expanded={!!b.open} title={b.open ? `Show ${b.name.replace(/ Total$/, "")} in one column` : `Show the verticals of ${b.name}`} className="mx-auto flex max-w-full items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-navy-50">
          <span aria-hidden className="font-mono text-[13px] font-bold leading-none text-navy">{b.open ? "−" : "+"}</span><span className="min-w-0">{text}</span>
        </button>
      ) : text}
    </th>
  );
}

/** What a cell says: "—" where there is nothing to show. */
export function cellText(cell: HeadCell, currency: ReturnType<typeof useCurrency>): string {
  if (cell.num == null || cell.kind === "blank") return "—";
  if (cell.kind === "pct") return `${cell.num >= 0 ? (cell.favorable === undefined ? "" : "+") : ""}${cell.num.toFixed(1)}%`;
  if (cell.kind === "pp") return `${cell.num >= 0 ? "+" : ""}${cell.num.toFixed(1)} pp`;
  return `${cell.favorable !== undefined && cell.num >= 0 ? "+" : ""}${formatCurrencyLakhs(cell.num, currency)}`;
}
/** `plain` is the colour of a figure that is not a variance. */
export function cellColor(cell: HeadCell, plain: string): string {
  if (cell.favorable === undefined) return plain;
  if (cell.neutral) return "text-ink-muted";
  return cell.favorable ? "text-edgreen" : "text-edred";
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
          className="bg-navy-50 text-[11px] font-bold uppercase tracking-[1.5px] text-navy py-2"
        >
          <span className="sticky left-3 inline-block">{row.label}</span>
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

  let rowCls = "", tint = ""; // the label stays in view over the figures, so it needs the row's colour without the transparency
  let labelCls = "text-ink-muted";
  let valCls = "text-navy";

  if (isMargin) {
    rowCls = isEbitda ? "bg-edgreen-50/60 border-y-2 border-edgreen/30" : "bg-navy-50/50 border-y border-navy/20";
    tint = isEbitda ? "var(--edgreen-50-rgb)) 60%" : "var(--navy-50-rgb)) 50%";
    labelCls = `${isEbitda ? "text-edgreen" : "text-navy"} font-bold uppercase tracking-[0.5px] text-[11.5px]`;
    valCls = `${isEbitda ? "text-edgreen" : "text-navy"} font-bold`;
  } else if (isSubtotalStrong) {
    rowCls = "bg-navy-50/30 border-y border-navy/15";
    tint = "var(--navy-50-rgb)) 30%";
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

  return (
    <tr className={rowCls}>
      <td className={`sticky left-0 z-[2] border-r border-[var(--border-2)] bg-card ${indent} ${labelCls}`} style={tint ? { background: `color-mix(in srgb, rgb(${tint}, rgb(var(--surface-rgb)))` } : undefined}>{row.label}</td>
      {columns.map((c) => {
        const cell = headCell(c, row);
        const isVar = cell.favorable !== undefined;
        return (
          <td key={c.key} className={`r font-mono ${isVar ? "" : valCls} ${cellColor(cell, valCls)} ${c.edge ? "border-l border-[var(--border)]" : ""} ${c.sum ? "bg-navy-50/40" : ""}`}>
            {cellText(cell, currency)}
          </td>
        );
      })}
    </tr>
  );
}
