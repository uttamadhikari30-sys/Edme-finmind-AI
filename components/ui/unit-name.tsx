/** A vertical in a table or on a card: its name with its code beside it. In a sentence or a list to choose from,
 *  use unitLabel (lib/scope.ts). */
export default function UnitName({ name, code, className }: { name: string; code?: string | null; className?: string }) {
  return (
    <span className={className}>
      {name}
      {code && code !== name && <span className="ml-1.5 whitespace-nowrap font-mono text-[11.5px] font-medium text-ink-subtle">{code}</span>}
    </span>
  );
}
