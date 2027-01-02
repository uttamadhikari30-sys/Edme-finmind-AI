"use client";

import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import type { Line } from "@/components/dashboard/detail";
import LineName, { opensRow } from "@/components/dashboard/line-name";
import { unitOf, useCurrency } from "@/lib/currency";
import { NO_NAME } from "@/lib/board";
import { share, type Book } from "@/lib/dashboard-year";

/** Revenue by product line, by state or by vertical, the largest first. */
export const added = (book: Book, k: "product" | "state" | "unit") => {
  const m = new Map<string, number>();
  for (const b of book) if (b[k]) m.set(b[k]!, (m.get(b[k]!) ?? 0) + b.revenue);
  return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
};
/** A name without what it has in brackets, where the others still differ from it. */
export const brief = (name: string, all: string[]) => { const cut = (t: string) => t.replace(/\s*\(.*\)\s*$/, "") || t; return all.filter((t) => cut(t) === cut(name)).length > 1 ? name : cut(name); };
/** The first `n`, with the others as one line. */
export const few = (all: [string, number][], n: number, rest: string): [string, number][] => (all.length > n ? [...all.slice(0, n - 1), [rest, all.slice(n - 1).reduce((t, [, v]) => t + v, 0)]] : all);

/** One colour for each part of a whole, in this order. */
export const TONES = ["var(--actual)", "var(--amber)", "var(--teal)", "var(--purple)", "var(--green)", "var(--orange)"], REST = "Other lines";

/** Revenue by product line, each line with a colour of its own. */
export function ProductMix({ book, note, open }: { book: Book; /** What the policies are, when they are not those of the period. */ note?: string; /** Shows what is behind a line. */ open: (line: Line) => void }) {
  const cur = useCurrency(), all = added(book, "product"), none = book.reduce((t, b) => t + (b.product ? 0 : b.revenue), 0), total = all.reduce((t, [, v]) => t + v, none), named = few(all, none >= 1 ? 6 : 7, REST), rows: [string, number][] = none >= 1 ? [...named, [NO_NAME, none]] : named, most = Math.max(...rows.map(([, v]) => v), 1e-9), names = rows.map(([t]) => t);
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="Product mix" right={<span className="text-[12.5px] text-ink-subtle">{note ?? `${unitOf(cur)} and share`}</span>} />
      {!rows.length ? <p className="px-5 py-4 text-[13.5px] text-ink-muted">No policies are recorded for this selection.</p> : (
        <table className="w-full flex-1 text-[13.5px] text-ink">
          <tbody>
            {rows.map(([name, v], i) => { const show = i < named.length ? () => open({ name, figure: "rev", products: all.length > named.length && i === named.length - 1 ? all.slice(i).map(([p]) => p) : [name] }) : undefined; return (
              <tr key={name} onClick={show} className={`border-b border-[var(--border-2)] ${show ? opensRow : ""}`}>
                <td className="w-[34%] max-w-0 py-1.5 pl-5 pr-3"><LineName name={name} open={show}>{brief(name, names)}</LineName></td>
                <td className="w-[40%] py-1.5" aria-hidden><i className="block h-3 rounded-full" style={{ width: `${Math.max(2, (v / most) * 100)}%`, background: name === REST || i >= named.length ? "var(--text-3)" : TONES[i % TONES.length] }} /></td>
                <td className="whitespace-nowrap py-1.5 pl-3 text-right font-mono font-medium"><Money v={v} bare /></td>
                <td className="whitespace-nowrap py-1.5 pl-3 pr-5 text-right font-mono text-ink-subtle">{share(v, total).toFixed(0)}%</td>
              </tr>
            ); })}
          </tbody>
          <tfoot><tr className="font-semibold"><td className="py-2 pl-5" colSpan={2}>Total</td><td className="whitespace-nowrap py-2 pl-3 text-right font-mono"><Money v={total} bare /></td><td className="py-2 pl-3 pr-5 text-right font-mono">100%</td></tr></tfoot>
        </table>
      )}
    </Card>
  );
}
