/** The small heading of a part of a card. */
export const HEAD = "text-[13.5px] font-semibold text-ink";

/** Marks a market that insurers in India do not serve yet. */
export const Untapped = ({ children = "Untapped" }: { children?: string }) => <span className="pill pill-plain">{children}</span>;

/** A short text under its heading. */
export function Note({ title, children }: { title: string; children: string }) {
  return <div><h4 className={HEAD}>{title}</h4><p className="mt-1">{children}</p></div>;
}
