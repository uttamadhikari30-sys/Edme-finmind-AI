"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import UnitName from "@/components/ui/unit-name";
import { compactLakhs, formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { monthName } from "@/lib/dept-costs/model";
import { ALL_MONTHS } from "@/lib/pl/head-data";
import { total, type MonthRow } from "@/lib/pl/cost-control";
import { cn } from "@/lib/utils";

/** Colour of the total, the same as the figure has on the department sheets: this year's AOP blue, next year's gold. */
export type Tone = "aop" | "plan" | "full";
const shown = (r: MonthRow) => r.rows?.filter((x) => Math.abs(total(x)) >= 1) ?? [];
/** Every line that can be opened. */
export const openable = (rows: MonthRow[]): string[] => rows.flatMap((r) => (shown(r).length ? [r.key, ...openable(shown(r))] : []));

/** Twelve months and their total. A line with more behind it opens on a click. */
export default function MonthTable({ first, sum, rows, totalLabel, tone, notes, open, onToggle }: {
  /** Heading of the first column, and the company's line. */ first: string; sum: MonthRow; rows: MonthRow[]; totalLabel: string; tone: Tone;
  /** What to say under a month's name, April first. */ notes: (string | undefined)[]; open: Set<string>; onToggle: (key: string) => void;
}) {
  const currency = useCurrency();
  const cells = (r: MonthRow) => (
    <>
      {ALL_MONTHS.map((m) => <td key={m} className={cn("r font-mono", r.months[m] === null && "text-ink-subtle")}>{r.months[m] === null ? "—" : compactLakhs(r.months[m]!, currency)}</td>)}
      <td className={cn("r font-mono font-semibold", tone)}>{formatCurrencyLakhs(total(r), currency)}</td>
    </>
  );
  const line = (r: MonthRow, level: number): React.ReactNode[] => {
    const more = shown(r), isOpen = open.has(r.key), text = cn("text-[13px]", level === 0 ? "font-semibold text-ink" : "text-ink-muted");
    return [
      <tr key={r.key} className={level ? "text-ink-muted" : "text-ink"}>
        <td className="pin" style={{ paddingLeft: 8 + level * 18 }}>
          <div className="max-w-[118px] sm:max-w-[270px]">
            {more.length ? (
              <button type="button" onClick={() => onToggle(r.key)} aria-expanded={isOpen} className={cn("flex w-full items-start gap-1 text-left hover:text-navy", text)}>
                {isOpen ? <ChevronDown size={15} className="mt-0.5 shrink-0 text-ink-subtle" aria-hidden /> : <ChevronRight size={15} className="mt-0.5 shrink-0 text-ink-subtle" aria-hidden />}
                <UnitName name={r.name} />
              </button>
            ) : <UnitName className={cn("block pl-[19px]", text)} name={r.name} />}
            {r.note && <span className="block pl-[19px] text-[12px] text-ink-subtle">{r.note}</span>}
          </div>
        </td>
        {cells(r)}
      </tr>,
      ...(isOpen ? more.flatMap((x) => line(x, level + 1)) : []),
    ];
  };
  return (
    <div className="overflow-x-auto">
      <table className="fm-table fm-sheet" style={{ minWidth: 1080 }}>
        <thead>
          <tr>
            <th className="pin min-w-[140px] sm:min-w-[190px]">{first}</th>
            {ALL_MONTHS.map((m) => <th key={m} className="r">{monthName(m + 1)}{notes[m] && <span className="block text-[12px] font-normal normal-case">{notes[m]}</span>}</th>)}
            <th className={cn("r", tone)}>{totalLabel}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="sum text-navy"><td className="pin text-[13px]">{sum.name}</td>{cells(sum)}</tr>
          {rows.flatMap((r) => line(r, 0))}
        </tbody>
      </table>
    </div>
  );
}
