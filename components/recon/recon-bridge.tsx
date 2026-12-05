import { Card, CardBody, CardHeader } from "@/components/ui/card";

export type BridgeRow = { label: string; aop: number; actual: number; sub?: string };

const L = (v: number) => `${v < 0 ? "−" : ""}₹${Math.abs(v / 1e5).toFixed(1)}L`;

// A plan→actual reconciliation bridge: opening (AOP) walks through each line's
// variance to the closing (Actual). `goodWhenUp` flips favourable colouring
// (true for revenue, false for cost).
export default function ReconBridge({
  title,
  tag,
  openingLabel,
  closingLabel,
  rows,
  goodWhenUp = true,
}: {
  title: string;
  tag?: { label: string; tone?: "navy" | "green" | "gold" | "red" };
  openingLabel: string;
  closingLabel: string;
  rows: BridgeRow[];
  goodWhenUp?: boolean;
}) {
  const opening = rows.reduce((s, r) => s + r.aop, 0);
  const closing = rows.reduce((s, r) => s + r.actual, 0);
  const sorted = [...rows].sort((a, b) => Math.abs(b.actual - b.aop) - Math.abs(a.actual - a.aop));
  const maxAbs = Math.max(...sorted.map((r) => Math.abs(r.actual - r.aop)), 1);

  let running = opening;
  const walk = sorted.map((r) => {
    const variance = r.actual - r.aop;
    running += variance;
    return { ...r, variance, running };
  });

  const net = closing - opening;
  const favorable = goodWhenUp ? net >= 0 : net <= 0;

  return (
    <Card>
      <CardHeader title={title} tag={tag} />
      <CardBody className="p-0">
        <div className="overflow-x-auto">
          <table className="fm-table">
            <thead>
              <tr>
                <th>Line</th>
                <th className="r">AOP</th>
                <th className="r">Actual</th>
                <th className="r">Variance</th>
                <th className="r">Running</th>
                <th style={{ width: 160 }}>Movement</th>
              </tr>
            </thead>
            <tbody>
              <tr className="font-bold">
                <td>Opening — {openingLabel}</td>
                <td className="r">{L(opening)}</td>
                <td className="r text-ink-muted">—</td>
                <td className="r text-ink-muted">—</td>
                <td className="r">{L(opening)}</td>
                <td></td>
              </tr>
              {walk.map((r) => {
                const good = goodWhenUp ? r.variance >= 0 : r.variance <= 0;
                const w = (Math.abs(r.variance) / maxAbs) * 100;
                return (
                  <tr key={r.label}>
                    <td className="font-semibold">
                      {r.label}
                      {r.sub && <span className="block text-[10px] text-ink-muted font-normal">{r.sub}</span>}
                    </td>
                    <td className="r text-ink-subtle">{L(r.aop)}</td>
                    <td className="r">{L(r.actual)}</td>
                    <td className={`r font-semibold ${r.variance === 0 ? "text-ink-muted" : good ? "text-edgreen" : "text-edred"}`}>
                      {r.variance >= 0 ? "+" : ""}{L(r.variance)}
                    </td>
                    <td className="r text-ink-subtle">{L(r.running)}</td>
                    <td>
                      <div className="flex items-center h-3" style={{ position: "relative" }}>
                        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, background: "var(--border)" }} />
                        <div
                          style={{
                            position: "absolute",
                            height: 8,
                            borderRadius: 3,
                            width: `${w / 2}%`,
                            [r.variance >= 0 ? "left" : "right"]: "50%",
                            background: good ? "var(--edgreen, #1a7f47)" : "var(--edred, #c0392b)",
                            opacity: 0.85,
                          } as React.CSSProperties}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-bold border-t-2 border-[var(--border)]">
                <td>Closing — {closingLabel}</td>
                <td className="r text-ink-subtle">{L(opening)}</td>
                <td className="r">{L(closing)}</td>
                <td className={`r ${favorable ? "text-edgreen" : "text-edred"}`}>{net >= 0 ? "+" : ""}{L(net)}</td>
                <td className="r">{L(closing)}</td>
                <td className="text-[11px] text-edgreen font-semibold">Reconciles ✓</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}
