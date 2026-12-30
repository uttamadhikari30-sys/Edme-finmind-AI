import { cn } from "@/lib/utils";

export function Card({ className, children, hover }: { className?: string; children: React.ReactNode; hover?: boolean }) {
  return (
    <div className={cn("fm-glass rounded-[10px] overflow-hidden", hover && "fm-glass-hover", className)}>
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
  tag?: { label: React.ReactNode; tone?: "navy" | "green" | "red" | "gold" | "purple" };
  right?: React.ReactNode;
}) {
  const toneCls = {
    navy: "pill-navy",
    green: "pill-green",
    red: "pill-red",
    gold: "pill-gold",
    purple: "pill-navy",
  } as const;
  return (
    <div className="px-5 py-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-2 border-b border-[var(--border-2)]">
      {/* Where there is no room for both, the controls go under the title. */}
      <h3 className="font-serif text-[17px] font-semibold text-ink flex-1 min-w-[11rem]">{title}</h3>
      {tag && <span className={cn("pill", toneCls[tag.tone || "navy"])}>{tag.label}</span>}
      {right}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("p-5", className)}>{children}</div>;
}
