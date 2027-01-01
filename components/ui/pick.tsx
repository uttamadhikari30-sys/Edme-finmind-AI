import { ChevronDown } from "lucide-react";
import { picker } from "@/lib/ui/drop";
import { cn } from "@/lib/utils";

/** A list to choose from, as wide as what is chosen. */
export default function Pick({ label, value, onChange, disabled, className, children }: { /** Read out, not shown. */ label: string; value: string; onChange: (v: string) => void; disabled?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className="relative inline-flex min-w-0">
      <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={cn(picker, "min-w-0 max-w-[240px] cursor-pointer appearance-none truncate pr-8 [field-sizing:content]", className)}>{children}</select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
    </span>
  );
}
