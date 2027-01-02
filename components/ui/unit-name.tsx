import { labelParts } from "@/lib/scope";
import { cn } from "@/lib/utils";

/** A vertical in a table or on a card: its name with its code beside it, or below it in a narrow column. A label that holds
 *  both already ("Retail (EIBLCC017)") is shown the same way; any other name stays as it is. In a sentence or a list to
 *  choose from, use unitLabel (lib/scope.ts). */
export default function UnitName({ name, code, below, className }: { name: string; code?: string | null; below?: boolean; className?: string }) {
  const p = code === undefined ? labelParts(name) : { name, code };
  return (
    <span className={className}>
      {p.name}
      {p.code && p.code !== p.name && <>{" "}<span className={cn("whitespace-nowrap font-mono text-[11.5px] font-medium text-ink-subtle", below ? "block" : "ml-0.5")}>{p.code}</span></>}
    </span>
  );
}
