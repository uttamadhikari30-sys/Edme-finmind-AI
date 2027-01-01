import { cn } from "@/lib/utils";

export function Card({ className, children, hover, style }: { className?: string; children: React.ReactNode; hover?: boolean; style?: React.CSSProperties }) {
  return (
    <div className={cn("fm-glass rounded-[10px] overflow-hidden", hover && "fm-glass-hover", className)} style={style}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  tag,
  right,
}: {
  title: string;
  tag?: { label: React.ReactNode; tone?: "navy" | "green" | "red" | "gold" };
  right?: React.ReactNode;
}) {
  const toneCls = {
    navy: "pill-navy",
    green: "pill-green",
    red: "pill-red",
    gold: "pill-gold",
  } as const;
  return (
    <div className="flex min-h-[54px] flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-[var(--border-2)] px-5 py-2">
      {/* Where there is no room for both, the controls go under the title. */}
      <h3 className="min-w-fit flex-1 font-serif text-[17px] font-semibold leading-snug text-ink">{title}</h3>
      {tag && <span className={cn("pill", toneCls[tag.tone || "navy"])}>{tag.label}</span>}
      {right}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("p-5", className)}>{children}</div>;
}
