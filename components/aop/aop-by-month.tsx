import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import type { PhasedUnit } from "@/lib/aop/phasing";

const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

/** The AOP of the company by month, as MIS takes it once it is approved. */
export default function AopByMonth({ units, note }: { units: PhasedUnit[]; note: string }) {
  const at = (f: (u: PhasedUnit) => number[][]) => MONTHS.map((_, i) => units.reduce((t, u) => t + f(u).reduce((s, m) => s + m[i], 0), 0));
  const revenue = at((u) => [u.revenue]), fees = at((u) => u.cost.filter((c) => c.fee).map((c) => c.m)), cost = at((u) => u.cost.filter((c) => !c.fee).map((c) => c.m)), net = revenue.map((r, i) => r - fees[i]), total = (l: number[]) => l.reduce((t, v) => t + v, 0);
  const rows: { label: string; v: number[]; strong?: boolean }[] = [
    { label: "Revenue", v: revenue }, ...(fees.some((v) => v) ? [{ label: "Less distribution fees", v: fees }, { label: "Net Revenue after Distribution Fees", v: net }] : []),
    { label: "Cost", v: cost }, { label: "EBITDA", v: net.map((r, i) => r - cost[i]), strong: true },
  ];
  return (
    <Card className="mt-4">
      <CardHeader title="AOP by month" />
      <div className="overflow-x-auto">
        <table className="fm-table fm-sheet">
          <thead><tr><th className="pin">All verticals</th>{MONTHS.map((m) => <th key={m} className="r">{m}</th>)}<th className="r hi">Full Year</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={r.strong ? "font-semibold" : ""}>
                <td className="pin text-[13px] text-ink">{r.label}</td>
                {r.v.map((v, i) => <td key={MONTHS[i]} className="r whitespace-nowrap"><Money v={v} /></td>)}
                <td className="r hi whitespace-nowrap font-semibold"><Money v={total(r.v)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-5 py-3 text-[12.5px] text-ink-subtle">{note}</p>
    </Card>
  );
}
