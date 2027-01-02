/** My view: the cards, and the charts of one's own, that a login puts together for the dashboard. They are kept with the login,
 *  so they are there on every device, and in few characters, as they travel with every request. Below that are the
 *  figures of such a chart and of the detail behind a line of the dashboard. */
import { addUp, type Book, type CostYear, type Totals, type UnitYear, type YearMonth } from "@/lib/dashboard-year";
import type { Grouping } from "@/lib/groups";

export type Figure = "rev" | "exp" | "ebitda" | "margin";
export type Form = "columns" | "line" | "bars" | "share" | "table";
/** "month", "unit", "head", "product" or "state", or "g:" and the id of one of the company's groupings. */
export type By = string;
export type Spec = { figure: Figure; by: By; form: Form; /** With the AOP beside it. */ aop: boolean; /** So many of the largest, the others in one line; 0 for all. */ top: number; /** Empty for the usual one. */ title: string };
/** A third of the page on a wide screen, half of it, or all of it. */
export type Size = 1 | 2 | 3;
/** A card of the dashboard by its id, or a chart of one's own. */
export type Item = { key: string; size: Size; spec?: Spec };
/** What is kept: the cards, and whether the dashboard opens on them. */
export type Kept = { cards: Item[] | null; first: boolean };

export const FIGURES: { id: Figure; label: string }[] = [{ id: "rev", label: "Revenue" }, { id: "exp", label: "Cost" }, { id: "ebitda", label: "EBITDA" }, { id: "margin", label: "EBITDA margin" }];
export const FORMS: Record<Form, string> = { columns: "Columns", line: "Line", bars: "Ranking", share: "Shares", table: "Table" };
export const TOPS = [5, 10, 0];
/** So many cards at most, and characters of a title. */
export const MOST = 12, TITLE = 48;

/** The policies give the product line and the state of the revenue. The AOP has neither. */
export const byPolicy = (by: By) => by === "product" || by === "state";
/** What this figure can be divided by. `one`: a single vertical, which has no groups. */
export const waysOf = (figure: Figure, one: boolean, groupings: Grouping[]): { id: By; label: string }[] => [
  { id: "month", label: "Month" }, ...(one ? [] : [{ id: "unit", label: "Vertical" }, ...groupings.map((g) => ({ id: `g:${g.id}`, label: g.name }))]),
  ...(figure === "rev" ? [{ id: "product", label: "Product line" }, { id: "state", label: "State" }] : figure === "exp" ? [{ id: "head", label: "Cost head" }] : []),
];
/** Shares are of a whole, so EBITDA, which can be below zero, and a margin have none. */
export const formsOf = (figure: Figure, by: By): Form[] => (by === "month" ? ["columns", "line", "table"] : figure === "rev" || figure === "exp" ? ["bars", "share", "table"] : ["bars", "table"]);
/** The same chart with choices that go together. */
export function fitting(s: Spec, one: boolean, groupings: Grouping[]): Spec {
  const ways = waysOf(s.figure, one, groupings), by = ways.some((w) => w.id === s.by) ? s.by : one ? (s.figure === "exp" ? "head" : "month") : "unit", forms = formsOf(s.figure, by);
  return { ...s, by, form: forms.includes(s.form) ? s.form : forms[0], aop: s.aop && !byPolicy(by) };
}
export function titleOf(s: Spec, one: boolean, groupings: Grouping[]): string {
  const way = waysOf(s.figure, one, groupings).find((w) => w.id === s.by)?.label ?? "", name = FIGURES.find((f) => f.id === s.figure)!.label;
  // A grouping of the company's own keeps the name it was given.
  return s.title.trim() || `${name} by ${s.by === "head" ? "head" : s.by.startsWith("g:") && s.by !== "g:business" ? way : way.toLowerCase()}`;
}

const own = (n: number, size: Size, s: Partial<Spec>): Item => ({ key: `own${n}`, size, spec: { figure: "rev", by: "month", form: "columns", aop: true, top: 10, title: "", ...s } });
/** What My view begins with: charts that the other views do not have. */
export const suggested = (one: boolean, groupings: Grouping[]): Item[] => one
  ? [own(1, 2, { figure: "ebitda" }), own(2, 2, { by: "product", form: "share", aop: false, top: 5 }), own(3, 2, { figure: "exp", by: "head", form: "table" }), own(4, 2, { by: "state", form: "bars", aop: false })]
  : [own(1, 2, { figure: "ebitda", by: "unit", form: "bars" }), own(2, 2, groupings.some((g) => g.id === "business") ? { by: "g:business", form: "share", aop: false } : { by: "unit", form: "share", aop: false, top: 5 }), own(3, 2, { figure: "exp", by: "head", form: "table" }), own(4, 2, { figure: "ebitda", form: "columns" })];

/** What was kept. Whatever cannot be read is left out, and nothing at all means that nothing was kept yet. */
export function readKept(v: unknown, cards: string[]): Kept {
  const x = v as { cards?: unknown; first?: unknown } | null | undefined, seen = new Set<string>();
  if (!x || typeof x !== "object" || !Array.isArray(x.cards)) return { cards: null, first: false };
  const size = (n: unknown): Size => (n === 1 || n === 3 ? n : 2);
  return { first: x.first === 1, cards: x.cards.slice(0, MOST).flatMap((c: unknown, i): Item[] => {
    if (!Array.isArray(c)) return [];
    if (c.length === 2) { if (!cards.includes(c[0]) || seen.has(c[0])) return []; seen.add(c[0]); return [{ key: c[0], size: size(c[1]) }]; }
    const [figure, by, form, aop, top, title, wide] = c;
    if (!FIGURES.some((f) => f.id === figure) || typeof by !== "string" || !Object.keys(FORMS).includes(form as string)) return [];
    return [{ key: `own${i + 1}`, size: size(wide), spec: { figure, by, form: form as Form, aop: !!aop, top: TOPS.includes(top) ? top : 10, title: typeof title === "string" ? title.slice(0, TITLE) : "" } }];
  }) };
}
export const toKeep = (k: { cards: Item[]; first: boolean }) => ({
  first: k.first ? 1 : 0, cards: k.cards.slice(0, MOST).map(({ key, size, spec: s }) => (s ? [s.figure, s.by, s.form, s.aop ? 1 : 0, s.top, s.title.trim().slice(0, TITLE), size] : [key, size])),
});
/** A key no other card has. */
export const nextKey = (list: Item[]) => `own${1 + Math.max(0, ...list.map((x) => Number(x.key.replace(/^own/, "")) || 0))}`;

/** The chosen months and part of the business, as the dashboard holds them. */
export type World = { months: YearMonth[]; at: number[]; units: UnitYear[]; costs: CostYear[]; /** The policies behind the revenue of those months. */ mix: Book; names: Map<string, string>; groupings: Grouping[] };
/** One line of the dashboard: a cost head, a product line, a state or a vertical. */
export type Only = { unit?: string; head?: string; product?: string; state?: string };
export type Part = { key: string; name: string; t: Totals };
const NONE: Totals = { rev: 0, exp: 0, planRev: 0, planExp: 0 };
export const OTHERS = "|others";

/** The figures divided one way. By month they are those of the whole year, otherwise those of the chosen months. */
export function partsOf(w: World, by: By, only: Only = {}): Part[] {
  const out = new Map<string, Part>(), grouping = by.startsWith("g:") ? w.groupings.find((g) => g.id === by.slice(2)) : undefined;
  const add = (key: string, name: string, t: Partial<Totals>) => { const p = out.get(key); out.set(key, { key, name, t: addUp([p?.t ?? NONE, { ...NONE, ...t }]) }); };
  const place = (id: string | null): [string, string] => {
    const g = grouping?.groups.find((x) => x.units.includes(id ?? ""));
    return !id ? ["", "Not assigned"] : !grouping ? [id, w.names.get(id) ?? "Closed vertical"] : g ? [g.id, g.name] : ["|rest", grouping.rest];
  };
  const spread = (of: (i: number) => Partial<Totals>, at: [string, string]) => (by === "month" ? w.months.forEach((m, i) => add(String(i), m.label, of(i))) : w.at.forEach((i) => add(at[0], at[1], of(i))));
  const mine = (id: string | null) => only.unit === undefined || id === only.unit;
  if (by === "month") w.months.forEach((m, i) => add(String(i), m.label, NONE));

  if (byPolicy(by) || only.product !== undefined || only.state !== undefined) {
    for (const b of w.mix) {
      if (!mine(b.unit) || (only.product !== undefined && b.product !== only.product) || (only.state !== undefined && b.state !== only.state)) continue;
      const at: [string, string] | null = by === "product" ? (b.product ? [b.product, b.product] : null) : by === "state" ? (b.state ? [b.state, b.state] : null) : place(b.unit);
      if (at) add(at[0], at[1], { rev: b.revenue });
    }
  } else if (by === "head" || only.head !== undefined) {
    for (const c of w.costs) if (mine(c.unit) && (only.head === undefined || c.name === only.head)) spread((i) => ({ exp: c.v[i], planExp: c.plan[i] }), by === "head" ? [c.name, c.name] : place(c.unit));
  } else for (const u of w.units) if (mine(u.id)) spread((i) => ({ rev: u.rev[i], exp: u.exp[i], planRev: u.planRev[i], planExp: u.planExp[i] }), place(u.id));
  return [...out.values()].filter((p) => by === "month" || Object.values(p.t).some((v) => Math.abs(v) >= 1));
}

/** The largest first; what is beyond `top` stands in one line at the end. */
export function largest(list: Part[], size: (t: Totals) => number, top: number): Part[] {
  const all = [...list].sort((a, b) => size(b.t) - size(a.t));
  return top && all.length > top + 1 ? [...all.slice(0, top), { key: OTHERS, name: `${all.length - top} others`, t: addUp(all.slice(top).map((p) => p.t)) }] : all;
}
