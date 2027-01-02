/** The kinds of revenue and cost that the P&L tells apart. */
export const KINDS = ["sales", "consult", "fees", "pay", "travel", "other"] as const;
export type Kind = (typeof KINDS)[number];
/** What a vertical spends. Distribution fees are not among it: they come off its revenue (lib/pl/fees.ts). */
export type CostKind = Exclude<Kind, "sales" | "consult" | "fees">;
/** What every P&L calls the fees Retail pays its distributors. */
export const FEES = "Distribution Fees";
/** What people are paid. Together it is the Total CTC. */
export type Pay = { fixed: number; variable: number };

/** What is spent on distributors, such as a meet or a training, is a cost like any other and no fee. */
const ON_THEM = /meet|event|conferen|train|travel|convey|gift|market|salar|wage|staff|team|software|portal/i;

/** The kind an account belongs to, by its name. */
export function kindOf(name: string, type: string): Kind | null {
  if (type === "revenue") return /advis|consult/i.test(name) ? "consult" : "sales";
  if (type !== "expense") return null;
  if (/distribut/i.test(name) && !ON_THEM.test(name)) return "fees";
  if (/travel|convey/i.test(name)) return "travel";
  return /salar|wage|payroll|bonus|incentive|gratuity|provident|\bpf\b|\besic?\b|staff|employee|ltip/i.test(name) ? "pay" : "other";
}
