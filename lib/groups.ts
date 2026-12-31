/** The ways in which the verticals are put together: by main business, by the company's own groupings such as Asset,
 *  by Managing Director, by company. A vertical is in one group of each at most, and what is in none keeps a place of
 *  its own, so the groups always add up to the company. They are kept on Reporting Structure. */

export type Group = { id: string; name: string; units: string[] };
export type Grouping = { id: string; name: string; groups: Group[]; /** What the verticals in none of the groups are called. */ rest: string };
export type Vertical = { id: string; code: string; name: string; company_id: string | null; /** Its team in the main business, such as Fac. */ team?: string; branches: string[] };
export type Structure = { verticals: Vertical[]; groupings: Grouping[]; /** A Managing Director's name: these are their verticals and not the company. */ only?: string };
/** A grouping of the company's own, as Reporting Structure saves it. */
export type OwnGrouping = { id: string; name: string; groups: Group[] };
export type Team = { id: string; layer: string; code: string; name: string };

/** The main businesses, by the layer of a vertical's team. A vertical without a team is Corporate, as on Data Cuts. */
export const LAYERS: [string, string][] = [["retail", "Retail"], ["reinsurance", "Reinsurance"], ["corporate", "Corporate"]];
const NONE = "Not assigned";

/** What is saved, without verticals that are gone and with each vertical in one group only. */
export function readOwn(saved: unknown, known: Set<string>): OwnGrouping[] {
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((g: any) => {
    if (typeof g?.id !== "string" || typeof g?.name !== "string" || !Array.isArray(g.groups)) return [];
    const taken = new Set<string>();
    const groups = g.groups.filter((x: any) => typeof x?.id === "string" && typeof x?.name === "string").map((x: any): Group => ({
      id: x.id, name: x.name, units: (Array.isArray(x.units) ? x.units : []).filter((u: string) => known.has(u) && !taken.has(u) && taken.add(u)),
    }));
    return [{ id: g.id, name: g.name, groups }];
  });
}

/** What is wrong with these groupings, in the words of the screen; null when they can be saved. */
export function problemIn(own: OwnGrouping[]): string | null {
  const key = (t: string) => t.trim().toLowerCase(), seen = new Set<string>();
  if (own.length > MOST.groupings) return `There can be ${MOST.groupings} groupings at most.`;
  for (const g of own) {
    const name = g.name.trim(), names = new Set<string>(), units = new Set<string>();
    if (!name) return "Enter a name for every grouping.";
    if (OURS.includes(key(name))) return `${name} is already a way to view the P&L. Choose another name for the grouping.`;
    if (seen.has(key(name))) return `Two groupings are called ${name}.`;
    seen.add(key(name));
    if (!g.groups.length) return `Add at least one group to ${name}.`;
    if (g.groups.length > MOST.groups) return `${name} can have ${MOST.groups} groups at most.`;
    for (const x of g.groups) {
      if (!x.name.trim()) return `Enter a name for every group of ${name}.`;
      if (names.has(key(x.name))) return `${name} has two groups called ${x.name.trim()}.`;
      names.add(key(x.name));
      for (const u of x.units) { if (units.has(u)) return `A vertical can be in only one group of ${name}.`; units.add(u); }
    }
  }
  const ids = own.flatMap((g) => [g.id, ...g.groups.map((x) => `${g.id}/${x.id}`)]);
  return new Set(ids).size < ids.length || own.some((g) => KEPT.includes(g.id)) ? "The groupings could not be read. Please reload the page and try again." : null;
}
const MOST = { groupings: 10, groups: 30 };
/** Names and ids of the ways to view a P&L that are always there. */
const OURS = ["main business", "managing director", "company", "company total", "vertical", "team", "branch"], KEPT = ["business", "md", "company", "vertical", "total", "team"];

type Rows = { units: any[]; teams: Team[]; mds: { id: string; name: string }[]; companies: { id: string; name: string }[]; branches: any[]; own: unknown };
export function structureFrom(r: Rows): Structure {
  const team = new Map(r.teams.map((t) => [t.id, t])), layer = (u: any) => team.get(u.reporting_unit_id)?.layer ?? "corporate";
  const verticals = r.units.map((u): Vertical => {
    const t = team.get(u.reporting_unit_id)?.name;
    return { id: u.id, code: u.code, name: u.name, company_id: u.company_id ?? null, team: t && t !== u.name ? t : undefined, branches: r.branches.filter((b) => b.business_unit_id === u.id).map((b) => b.name) };
  });
  const by = (id: string, name: string, list: { id: string; name: string }[], of: (u: any) => string | null, rest = NONE): Grouping[] =>
    list.length ? [{ id, name, rest, groups: list.map((g) => ({ id: g.id, name: g.name, units: r.units.filter((u) => of(u) === g.id).map((u) => u.id) })) }] : [];
  const companies = r.companies.filter((c) => r.units.some((u) => u.company_id === c.id));
  return {
    verticals,
    groupings: [
      ...by("business", "Main Business", r.teams.length ? LAYERS.map(([id, name]) => ({ id, name })) : [], layer),
      ...readOwn(r.own, new Set(r.units.map((u) => u.id))).map((g) => ({ ...g, rest: NONE })),
      ...by("md", "Managing Director", r.mds, (u) => u.managing_director_id, "No Managing Director"),
      ...by("company", "Company", companies.length > 1 ? companies : [], (u) => u.company_id),
    ],
  };
}

/** The structure of a Managing Director: their verticals, and the groupings that divide them. */
export function partOf(s: Structure, ids: string[], only: string): Structure {
  const verticals = s.verticals.filter((v) => ids.includes(v.id)), all = verticals.map((v) => v.id);
  const groupings = s.groupings.map((g) => ({ ...g, groups: g.groups.map((x) => ({ ...x, units: x.units.filter((u) => ids.includes(u)) })).filter((x) => x.units.length) }))
    .filter((g) => g.id !== "company" && g.groups.length + (restOf(g, all).length ? 1 : 0) > 1);
  return { verticals, groupings, only };
}
/** What all their verticals are called together. */
export const totalName = (s?: Structure) => (s?.only ? `${s.only} Total` : undefined);

/** The verticals of a grouping that are in none of its groups. */
export const restOf = (g: Grouping, all: string[]) => { const used = new Set(g.groups.flatMap((x) => x.units)); return all.filter((u) => !used.has(u)); };

/** A group chosen in the Vertical list, where a plain id is a vertical. */
export const groupValue = (grouping: string, group: string) => `g:${grouping}/${group}`;
export function groupAt(groupings: Grouping[], value: string): Group | undefined {
  if (!value.startsWith("g:")) return undefined;
  const cut = value.indexOf("/");
  return groupings.find((g) => g.id === value.slice(2, cut))?.groups.find((x) => x.id === value.slice(cut + 1));
}
