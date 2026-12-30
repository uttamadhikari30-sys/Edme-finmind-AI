/** A vertical's own cost, line by line: new hiring, or a direct cost such as rent. Safe for the browser. */
export type CostLine = {
  category: "hiring" | "direct"; label: string; headcount: number;
  /** For one person, a year. */ ctc_fixed: number; ctc_variable: number; ctc_annual: number;
  /** For the whole year. */ amount: number;
};
/** A row of an uploaded cost plan. What was blank is left out. n is the Excel row. */
export type FileCost = { n: number; category: CostLine["category"]; label: string } & Partial<Pick<CostLine, "headcount" | "ctc_fixed" | "ctc_variable" | "amount">>;

export const newCost = (category: CostLine["category"]): CostLine => ({ category, label: "", headcount: category === "hiring" ? 1 : 0, ctc_fixed: 0, ctc_variable: 0, ctc_annual: 0, amount: 0 });
/** Hiring costs head count × (fixed + variable CTC). A direct cost is entered as it is. */
export const costed = (l: CostLine): CostLine => (l.category === "direct" ? l : { ...l, ctc_annual: l.ctc_fixed + l.ctc_variable, amount: l.headcount * (l.ctc_fixed + l.ctc_variable) });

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
    else if ((["headcount", "ctc_fixed", "ctc_variable", "amount"] as const).some((k) => next[k] !== was[k])) { out[i] = next; changed++; }
  }
  return { lines: out, changed, added };
}
