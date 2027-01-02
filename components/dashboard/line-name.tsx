"use client";

/** A row that opens its detail takes the click as a whole. */
export const opensRow = "cursor-pointer hover:bg-navy/[0.04]";

/** The name of a line. Where the line has a detail it is a button, for the keyboard. */
export default function LineName({ name, open, children }: { name: string; open?: () => void; children?: React.ReactNode }) {
  return open
    ? <button type="button" onClick={(e) => { e.stopPropagation(); open(); }} title={`Show the detail of ${name}`} className="block w-full text-left hover:text-navy max-sm:leading-tight sm:truncate">{children ?? name}</button>
    : <span className="block max-sm:leading-tight sm:truncate" title={name}>{children ?? name}</span>;
}
