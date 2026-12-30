import { OTHERS, total, type BookLine } from "@/lib/aop/book";
import { followsPaper, paperPct } from "@/lib/aop/paper-caps";
import type { FileLine } from "@/lib/aop/plan-file";

/** One line of a vertical's revenue plan: a client and a product. Amounts are premium in rupees. */
export type PlanLine = {
  /** null: the smaller clients of the product, planned together. "new:" and the name: a client that is added to the client list when the plan is saved. */
  client_id: string | null; client: string; product_line_id: string; product: string;
  basis: "renewal" | "new";
  /** The year before this one. */ last_year_premium: number;
  /** This year: April to November, then each month to March. */ ytd_actual: number; est_dec: number; est_jan: number; est_feb: number; est_mar: number;
  planned_premium: number; brokerage_pct: number;
  /** Change in the brokerage rate under the consultation paper, in percent of the rate. */ irdai_pct: number;
  conversion_pct: number;
  /** In the policy list, which then gives the figures of this year and the last. They are typed only for a client that is not in it. */ listed?: boolean;
  /** From the policy list: premium of this year that will not renew, and how many clients an "Other clients" line holds. */ lost?: number; clients?: number;
};
/** The figures that come from the policy list. */
export const FROM_LIST = ["last_year_premium", "ytd_actual", "est_dec", "est_jan", "est_feb", "est_mar"] as const;
export const MONTHS_LEFT = [["est_dec", "Dec"], ["est_jan", "Jan"], ["est_feb", "Feb"], ["est_mar", "Mar"]] as const;
export const NEW = "new:";
export const lineKey = (l: Pick<PlanLine, "client_id" | "product_line_id">) => `${l.client_id}|${l.product_line_id}`;
/** Names are compared without case and extra spaces. */
export const sameName = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** This year's premium in full, and the part of it that can renew. */
export const yearPremium = (l: PlanLine) => l.ytd_actual + l.est_dec + l.est_jan + l.est_feb + l.est_mar;
export const renewable = (l: PlanLine) => Math.max(0, yearPremium(l) - (l.lost ?? 0));
/** Three figures are enough for a plan: 48,37,291 becomes 48,40,000. */
export const tidy = (v: number) => { const step = v >= 1000 ? 10 ** (Math.floor(Math.log10(v)) - 2) : 1; return Math.round(v / step) * step; };
/** Growth put on this year's renewals until the Business Head decides. */
export const CARRY_GROWTH = 10;
/** Conversion assumed for new business until it is entered. */
export const NEW_CONVERSION = 70;

/** This year's business of a client as the first draft of next year. One that has nothing left
 *  to renew has to be won again: it starts as new business at no conversion. */
export function carryForward(b: BookLine, usualRate = 0): PlanLine {
  const year = total(b.months), base = year || b.last, again = year - b.lost <= 0;
  const l: PlanLine = {
    client_id: b.client_id, client: b.client, product_line_id: b.product_line_id, product: b.product, basis: again ? "new" : "renewal", listed: true, last_year_premium: Math.round(b.last),
    ytd_actual: Math.round(total(b.months.slice(0, 8))), est_dec: Math.round(b.months[8]), est_jan: Math.round(b.months[9]), est_feb: Math.round(b.months[10]), est_mar: Math.round(b.months[11]),
    planned_premium: tidy(again ? base : (year - b.lost) * (1 + CARRY_GROWTH / 100)), brokerage_pct: b.brokerage > 0 ? Math.round((b.brokerage / base) * 10000) / 100 : usualRate,
    irdai_pct: 0, conversion_pct: again ? 0 : 100, lost: Math.round(b.lost) || undefined, clients: b.client_id === null ? b.clients : undefined,
  };
  return { ...l, irdai_pct: paperPct(l) };
}

/** A line with a change made to it. One that follows the consultation paper keeps following it, and a renewal always counts in full. */
export function change(l: PlanLine, patch: Partial<PlanLine>): PlanLine {
  const next = { ...l, ...patch };
  if (next.basis === "renewal") next.conversion_pct = 100;
  else if (l.basis === "renewal" && patch.conversion_pct === undefined) next.conversion_pct = NEW_CONVERSION;
  if (patch.irdai_pct === undefined && followsPaper(l)) next.irdai_pct = paperPct(next);
  return next;
}

/** A client that is in neither the plan nor the policy list. */
export function newLine(client: string, product: { id: string; code: string }, rate: number, id: string | null = NEW + client): PlanLine {
  const l: PlanLine = { client_id: id, client, product_line_id: product.id, product: product.code, basis: "new", last_year_premium: 0, ytd_actual: 0, est_dec: 0, est_jan: 0, est_feb: 0, est_mar: 0, planned_premium: 0, brokerage_pct: rate, irdai_pct: 0, conversion_pct: NEW_CONVERSION };
  return { ...l, irdai_pct: paperPct(l) };
}

/** Two clients of one name would look the same on screen and in Excel, so the second is numbered. */
export function tellApart(lines: PlanLine[]): PlanLine[] {
  const seen = new Map<string, string[]>();
  return lines.map((l) => {
    const name = sameName(l.client), ids = seen.get(name) ?? [], id = String(l.client_id);
    if (!ids.includes(id)) seen.set(name, [...ids, id]);
    const n = seen.get(name)!.indexOf(id);
    return n ? { ...l, client: `${l.client} (${n + 1})` } : l;
  });
}

/** An uploaded file put into the plan. A row is matched by client and product; one that is not in the
 *  plan is taken from `spare`, this year's clients left out of it, or added as new. Lines the file does not have stay. */
export function applyFile(lines: PlanLine[], spare: PlanLine[], rows: FileLine[], rateOf: (product: string) => number): { lines: PlanLine[]; added: number; changed: number } {
  const key = (l: { client: string; product_line_id: string }) => `${sameName(l.client)}|${l.product_line_id}`, next = [...lines], first: PlanLine[] = [];
  const at = new Map(lines.map((l, i) => [key(l), i])), left = new Map(spare.map((l) => [key(l), l])), ids = new Map([...spare, ...lines].map((l) => [sameName(l.client), l.client_id]));
  let changed = 0;
  for (const { n: _, client, product_line_id, product, ...given } of rows) {
    const i = at.get(key({ client, product_line_id })), old = i === undefined ? left.get(key({ client, product_line_id })) : lines[i], known = ids.get(sameName(client));
    const was = old ?? newLine(client, { id: product_line_id, code: product }, rateOf(product_line_id), sameName(client) === sameName(OTHERS) ? null : known === undefined ? NEW + client : known);
    const patch: Partial<PlanLine> = { ...given };
    if (was.listed) for (const k of FROM_LIST) delete patch[k];
    // The file shows the paper's percentage. Left as it was, the line goes on following the paper.
    if (patch.irdai_pct === was.irdai_pct && followsPaper(was)) delete patch.irdai_pct;
    // A client typed into the file is new business unless the file says otherwise; one that had premium this year renews.
    if (!old && !patch.basis && FROM_LIST.some((k) => k !== "last_year_premium" && (patch[k] ?? 0) > 0)) patch.basis = "renewal";
    const line = change(was, patch);
    if (i === undefined) first.push(line);
    else if ((Object.keys(patch) as (keyof PlanLine)[]).some((k) => line[k] !== was[k])) { next[i] = line; changed++; }
  }
  return { lines: [...first, ...next], added: first.length, changed };
}
