import type { ReactNode } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type StatTone = "navy" | "green" | "gold" | "red" | "purple";
const TONE: Record<StatTone, string> = { navy: "text-navy", green: "text-edgreen", gold: "text-gold", red: "text-edred", purple: "text-edpurple" };

/** One headline figure. Every summary row in the app uses this. */
export default function Stat({ label, value, sub, tone = "navy", big }: { label: string; value: ReactNode; sub?: ReactNode; tone?: StatTone; big?: boolean }) {
  return (
    <Card>
      <CardBody className={big ? "py-4" : "py-3"}>
        <div className="text-[11px] font-semibold text-ink-subtle">{label}</div>
        <div className={cn("mt-0.5 font-mono font-bold tabular", TONE[tone], big ? "text-[26px] lg:text-[30px] leading-tight" : "text-[20px]")}>{value}</div>
        {sub && <div className="mt-0.5 text-[11px] text-ink-muted">{sub}</div>}
      </CardBody>
    </Card>
  );
}
