"use client";

import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { HEAD_ROWS, type HeadRow } from "@/lib/pl/head-structure";
import { headCell, type HeadBand, type HeadCol, type HeadCell } from "@/lib/pl/head-render";
import { SECTION, solid } from "@/components/ui/statement";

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
              <th rowSpan={2} className="left-0 min-w-[150px] align-bottom sm:min-w-[236px]" style={{ zIndex: 6 }}>P&amp;L head</th>
              {bands.map((b) => <BandHead key={b.key} band={b} />)}
            </tr>
          )}
          <tr>
            {!bands && <th className="left-0 min-w-[150px] sm:min-w-[236px]" style={{ width: "34%" }}>P&amp;L head</th>}
            {columns.map((c) => {
              const [name, note] = c.label.split(" ("); // "Dec 2026 (not complete)" takes two lines, and a narrow column
              return (
                <th key={c.key} className={`r ${bands ? "min-w-[96px] max-w-[150px]" : ""} ${c.edge ? "border-l border-[var(--border)]" : ""} ${c.mark ?? ""}`} style={bands ? { top: BAND_H, whiteSpace: "normal" } : undefined}>
                  {name}
                  {note && <span className={`block text-[12px] font-normal ${c.mark ? "text-ink-muted" : "text-ink-subtle"}`}>{note.replace(/\)$/, "")}</span>}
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
  const text = <><span className="block truncate text-[12.5px]">{b.name}</span>{b.note && <span className="block truncate text-[12px] font-normal text-ink-subtle">{b.note}</span>}</>;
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

const TINT: Record<number, string> = { 30: "bg-navy-50/30 border-y border-navy/15", 60: "bg-navy-50/60 border-y border-navy/20", 100: "bg-navy-50 border-y border-navy/25" };

/** What a cell says: "—" where there is nothing to show. */
export function cellText(cell: HeadCell, currency: ReturnType<typeof useCurrency>): string {
  if (cell.num == null || cell.kind === "blank") return "—";
  const one = Number(cell.num.toFixed(1)) || 0; // never "-0.0"
  if (cell.kind === "pct") return `${one >= 0 ? (cell.favorable === undefined ? "" : "+") : ""}${one.toFixed(1)}%`;
  if (cell.kind === "pp") return `${one >= 0 ? "+" : ""}${one.toFixed(1)} pp`;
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
    const first = columns.findIndex((c) => c.mark), plain = first < 0 ? columns.length : first; // a marked column has its colour here too
    return (
      <tr>
        <td colSpan={plain + 1} className={SECTION}>
          <span className="sticky left-3 inline-block">{row.label}</span>
        </td>
        {columns.slice(plain).map((c) => <td key={c.key} className={c.mark ?? ""} />)}
      </tr>
    );
  }

  // A line stands out by its weight and a light tint. Green and red are for the variance.
  const indent = ["!pl-3", "!pl-7", "!pl-10"][row.level];
  const isMargin = row.kind === "margin", isPct = row.kind === "pct";
  const isSum = row.kind === "group" || row.kind === "subtotal";
  const tint = isMargin ? (row.code.startsWith("EBITDA") ? 100 : 60) : row.kind === "subtotal" && row.strong ? 30 : 0;

  const weight = isMargin ? "font-bold" : isSum ? "font-semibold" : "";
  const labelCls = isPct ? "text-ink-subtle italic" : weight ? `text-ink ${weight}` : "text-ink-muted";
  const valCls = isPct ? "text-ink-subtle italic" : `text-ink ${weight}`;

  return (
    <tr className={tint ? `total ${TINT[tint]}` : ""}>
      <td className={`sticky left-0 z-[2] border-r border-[var(--border-2)] bg-card ${indent} ${labelCls}`} style={solid(tint)}>{row.label}</td>
      {columns.map((c) => {
        const cell = headCell(c, row);
        const isVar = cell.favorable !== undefined && !(c.mark && cell.neutral);
        return (
          <td key={c.key} className={`r font-mono ${isVar ? cellColor(cell, valCls) : isPct && c.mark ? "text-ink-muted italic" : valCls} ${c.mark ?? ""} ${c.edge ? "border-l border-[var(--border)]" : ""} ${c.sum && !c.mark ? "bg-navy-50/40" : ""}`}>
            {cellText(cell, currency)}
          </td>
        );
      })}
    </tr>
  );
}
