/** The kinds of revenue and cost that the P&L tells apart. */
export const KINDS = ["sales", "consult", "pay", "travel", "other"] as const;
export type Kind = (typeof KINDS)[number];
export type CostKind = Exclude<Kind, "sales" | "consult">;
/** What people are paid. Together it is the Total CTC. */
export type Pay = { fixed: number; variable: number };

/** The kind an account belongs to, by its name. */
export function kindOf(name: string, type: string): Kind | null {
  if (type === "revenue") return /advis|consult/i.test(name) ? "consult" : "sales";
  if (type !== "expense") return null;
  if (/travel|convey/i.test(name)) return "travel";
  return /salar|wage|payroll|bonus|incentive|gratuity|provident|\bpf\b|\besic?\b|staff|employee|ltip/i.test(name) ? "pay" : "other";
}
