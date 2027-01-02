import { Children, type ReactNode } from "react";
import type { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";

/** Better or worse than it should be. A figure that says neither stays in plain ink. */
export type StatTone = "green" | "red";

/** The colour of this year's AOP, of an actual, and of the AOP being planned, as in the tables. */
const MARK: Record<Mark, string> = { aop: "bg-[var(--aop-cell)]", act: "bg-[var(--act-cell)]", hi: "bg-[var(--plan-cell)]" };

/** Columns that divide the number of figures, so that no row ends with an empty place. */
const COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "sm:grid-cols-3",
  5: "grid-cols-2 lg:grid-cols-5 max-lg:[&>:last-child]:col-span-2",
  6: "grid-cols-2 md:grid-cols-3 2xl:grid-cols-6",
  12: "grid-cols-2 md:grid-cols-4 2xl:grid-cols-6",
};

/** The headline figures of a page, as on the dashboard: one panel with a thin rule between the figures.
 *  `inset`: the first thing in a card's body, from edge to edge, without a frame of its own. */
export function Stats({ children, className, inset }: { children: ReactNode; className?: string; inset?: boolean }) {
  return (
    <div className={cn(inset ? "-mx-5 -mt-5 mb-5 border-b border-[var(--border-2)]" : "fm-glass overflow-hidden rounded-[10px]", className)}>
      <div className={cn("grid gap-px bg-[var(--border-2)]", COLUMNS[Children.toArray(children).length] ?? "grid-cols-2 lg:grid-cols-4")}>{children}</div>
    </div>
  );
}

/** One headline figure, for use in `Stats`. It shrinks with its place, so that an amount such as
 *  ₹1,40,000.00 L fits five to a row. */
export default function Stat({ label, value, sub, tone, big, mark }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: StatTone; big?: boolean; mark?: Mark }) {
  return (
    <div className={cn("min-w-0 px-4 [container-type:inline-size] sm:px-5", mark ? MARK[mark] : "bg-card", big ? "py-4" : "py-3.5")}>
      <div className="text-[13px] font-medium leading-snug text-ink-muted">{label}</div>
      <div className={cn("mt-1.5 whitespace-nowrap font-mono font-semibold leading-tight", tone === "green" ? "text-edgreen" : tone === "red" ? "text-edred" : "text-ink", big ? "text-[clamp(16px,15cqw,28px)]" : "text-[clamp(15px,15cqw,22px)]")}>{value}</div>
      {sub && <div className="mt-1 text-[12.5px] leading-snug text-ink-subtle">{sub}</div>}
    </div>
  );
}

/** A smaller figure, inside a panel about one thing. */
export function Figure({ label, value, sub, tone, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: StatTone; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-[12.5px] leading-snug text-ink-muted">{label}</div>
      <div className={cn("mt-0.5 font-mono text-[16px] font-semibold leading-snug", tone === "green" ? "text-edgreen" : tone === "red" ? "text-edred" : "text-ink")}>{value}</div>
      {sub && <div className="text-[12.5px] leading-snug text-ink-subtle">{sub}</div>}
    </div>
  );
}
