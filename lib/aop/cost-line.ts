/** A vertical's own cost, line by line: new hiring, or a direct cost such as rent. Safe for the browser. */
export type CostLine = {
  category: "hiring" | "direct"; label: string; headcount: number;
  /** For one person, a year. */ ctc_fixed: number; ctc_variable: number; ctc_annual: number;
  /** New hiring: the month they join, April being 1. */ start_month: number;
  /** In the AOP year. New hiring costs from the joining month to March. */ amount: number;
};
/** A row of an uploaded cost plan. What was blank is left out. n is the Excel row. */
export type FileCost = { n: number; category: CostLine["category"]; label: string } & Partial<Pick<CostLine, "headcount" | "ctc_fixed" | "ctc_variable" | "start_month" | "amount">>;

export const newCost = (category: CostLine["category"]): CostLine => ({ category, label: "", headcount: category === "hiring" ? 1 : 0, ctc_fixed: 0, ctc_variable: 0, ctc_annual: 0, start_month: 1, amount: 0 });
/** What people cost in the year they join: head count × yearly CTC, for the months from joining to March. */
export const hiringCost = (heads: number, ctc: number, start: number) => Math.round(((heads * ctc * (13 - start)) / 12) * 100) / 100;
/** Hiring is worked out from its CTC and joining month. A direct cost is entered as it is. */
export const costed = (l: CostLine): CostLine => (l.category === "direct" ? l : { ...l, ctc_annual: l.ctc_fixed + l.ctc_variable, amount: hiringCost(l.headcount, l.ctc_fixed + l.ctc_variable, l.start_month) });

const key = (l: Pick<CostLine, "category" | "label">) => `${l.category}|${l.label.toLowerCase().replace(/\s+/g, " ").trim()}`;
/** Puts an uploaded file into the plan. A row changes the line of the same type and name (the second row of
 *  a name the second such line, and so on), and is added when there is none, so the same file twice changes
 *  nothing. A line that is not in the file stays. */
export function mergeCosts(lines: CostLine[], rows: FileCost[]): { lines: CostLine[]; changed: number; added: number } {
  const out = lines.filter((l) => l.label.trim() || l.amount), at = new Map<string, number[]>();
  out.forEach((l, i) => at.set(key(l), [...(at.get(key(l)) ?? []), i]));
  let changed = 0, added = 0;
  for (const { n: _, ...row } of rows) {
    const i = at.get(key(row))?.shift(), was = i === undefined ? newCost(row.category) : out[i], next = costed({ ...was, ...row, label: i === undefined ? row.label : was.label });
    if (i === undefined) { out.push(next); added++; }
    else if ((["headcount", "ctc_fixed", "ctc_variable", "start_month", "amount"] as const).some((k) => next[k] !== was[k])) { out[i] = next; changed++; }
  }
  return { lines: out, changed, added };
}
