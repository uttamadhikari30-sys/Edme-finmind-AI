import type { ReactNode } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type StatTone = "navy" | "green" | "gold" | "red" | "purple";
const TONE: Record<StatTone, string> = { navy: "text-navy", green: "text-edgreen", gold: "text-gold", red: "text-edred", purple: "text-edpurple" };

/** Five figures to a row. On a narrow screen two to a row, the last one across both. */
export const FIVE = "grid grid-cols-2 gap-3 lg:grid-cols-5 [&>:last-child]:col-span-2 lg:[&>:last-child]:col-span-1";

/** One headline figure. Every summary row in the app uses this. The figure shrinks with
 *  its tile, so that an amount such as ₹1,40,000.00 L fits five to a row. */
export default function Stat({ label, value, sub, tone = "navy", big }: { label: string; value: ReactNode; sub?: ReactNode; tone?: StatTone; big?: boolean }) {
  return (
    <Card>
      <CardBody className={cn("[container-type:inline-size]", big ? "py-4" : "py-3")}>
        <div className="text-[11px] font-semibold text-ink-subtle">{label}</div>
        <div className={cn("mt-0.5 whitespace-nowrap font-mono font-semibold", TONE[tone], big ? "text-[clamp(16px,15cqw,30px)] leading-tight" : "text-[clamp(14px,15cqw,20px)]")}>{value}</div>
        {sub && <div className="mt-0.5 text-[11px] text-ink-muted">{sub}</div>}
      </CardBody>
    </Card>
  );
}
