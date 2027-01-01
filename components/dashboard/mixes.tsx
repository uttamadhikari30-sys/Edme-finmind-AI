"use client";

import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { unitOf, useCurrency } from "@/lib/currency";
import { share, type Book } from "@/lib/dashboard-year";

/** Revenue by product line or by state, the largest first. */
export const added = (book: Book, k: "product" | "state") => {
  const m = new Map<string, number>();
  for (const b of book) if (b[k]) m.set(b[k]!, (m.get(b[k]!) ?? 0) + b.revenue);
  return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
};
/** A name without what it has in brackets, where the others still differ from it. */
const brief = (name: string, all: string[]) => { const cut = (t: string) => t.replace(/\s*\(.*\)\s*$/, "") || t; return all.filter((t) => cut(t) === cut(name)).length > 1 ? name : cut(name); };
/** The first `n`, with the others as one line. */
const few = (all: [string, number][], n: number, rest: string): [string, number][] => (all.length > n ? [...all.slice(0, n - 1), [rest, all.slice(n - 1).reduce((t, [, v]) => t + v, 0)]] : all);

export function ProductMix({ book, note }: { book: Book; /** What the policies are, when they are not those of the period. */ note?: string }) {
  const cur = useCurrency(), all = added(book, "product"), total = all.reduce((t, [, v]) => t + v, 0);
  return <Lines title="Product mix" note={note ? note : `${unitOf(cur)} and share`} rows={few(all, 7, "Other lines")} whole={total} tone="var(--actual)" foot={[["Total", total]]} unit="%" digits={0} none="No policies are recorded for this selection." />;
}

/** Cost by head, and what is left of every ₹100 of revenue. */
export function CostHeads({ costs, revenue, plan }: { costs: [string, number][]; revenue: number; /** The AOP: the months have not commenced. */ plan: boolean }) {
  const cur = useCurrency(), all = costs.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), cost = costs.reduce((t, [, v]) => t + v, 0);
  return <Lines title={plan ? "AOP cost by head" : "Cost by head"} note={revenue > 0 ? `${unitOf(cur)} and % of revenue` : unitOf(cur)} rows={few(all, 6, "Other costs")} whole={revenue} tone="color-mix(in srgb, var(--actual) 45%, var(--text-3))" foot={[["Total cost", cost], ["EBITDA", revenue - cost]]} digits={1} none="No cost is recorded for this selection." />;
}

function Lines({ title, note, rows, whole, tone, foot, unit = "", digits, none }: { title: string; note: string; rows: [string, number][]; /** What the last column is a share of. */ whole: number; tone: string; foot: [string, number][]; unit?: string; digits: number; none: string }) {
  const most = Math.max(...rows.map(([, v]) => v), 1e-9), names = rows.map(([t]) => t), part = (v: number) => (whole > 0 ? `${v < 0 ? "−" : ""}${share(Math.abs(v), whole).toFixed(digits)}${unit}` : "—");
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title={title} right={<span className="text-[12.5px] text-ink-subtle">{note}</span>} />
      {!rows.length ? <p className="px-5 py-4 text-[13.5px] text-ink-muted">{none}</p> : (
        <table className="w-full flex-1 text-[13.5px] text-ink">
          <tbody>
            {rows.map(([name, v]) => (
              <tr key={name} className="border-b border-[var(--border-2)]">
                <td className="w-full max-w-0 py-1 pl-5 pr-2 max-sm:leading-tight sm:truncate" title={name}>{brief(name, names)}</td>
                <td className="py-1" aria-hidden><i className="block h-[5px] w-[72px] xl:w-[40px]"><i className="block h-full" style={{ width: `${Math.max(2, (v / most) * 100)}%`, background: name.startsWith("Other ") ? "var(--text-3)" : tone }} /></i></td>
                <td className="whitespace-nowrap py-1 pl-2.5 text-right font-mono font-medium"><Money v={v} bare /></td>
                <td className="whitespace-nowrap py-1 pl-2.5 pr-5 text-right font-mono text-ink-subtle">{part(v)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {foot.map(([name, v], i) => (
              <tr key={name} className={i ? "border-t border-[var(--border-2)] font-semibold" : "border-t border-[var(--text-3)] font-semibold"}>
                <td className="py-1 pl-5" colSpan={2}>{name}</td>
                <td className="whitespace-nowrap py-1 pl-2.5 text-right font-mono"><Money v={v} bare /></td>
                <td className="whitespace-nowrap py-1 pl-2.5 pr-5 text-right font-mono">{part(v)}</td>
              </tr>
            ))}
          </tfoot>
        </table>
      )}
    </Card>
  );
}
