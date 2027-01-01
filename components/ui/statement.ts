// What the lines of every statement share, so the P&L, the balance sheet and the cash flow read alike.

/** The name of a part of a statement, over its lines. */
export const SECTION = "!pb-1.5 !pt-4 text-[13px] font-semibold text-ink";

/** The tint of a total, without transparency: its label stays in view while the figures pass under it. */
export const solid = (tint: number) => (tint ? { background: `color-mix(in srgb, rgb(var(--navy-50-rgb)) ${tint}%, rgb(var(--surface-rgb)))` } : undefined);
