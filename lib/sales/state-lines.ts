/**
 * The Sales Map: what each line of business brings in a state, and the lines its own clients could still take. All of it
 * comes from the clients and policies in the policy register, over the months the page covers. No market figure appears
 * here, because none is held.
 */
import { NOT_TAGGED } from "./data-cuts";
import type { PolicyRow } from "./policy-rollups";

/** A line that clients of a state hold less often than clients across India. */
export type Chance = {
  id: string; line: string; /** Clients of the state that hold it. */ holders: number; /** The part of all clients across India that does. */ usual: number;
  /** Clients that are missing to India's level, and the revenue they would bring. */ more: number; worth: number;
  /** The largest clients without it, and what they do hold. */ first: { name: string; holds: string[] }[]; how: string;
};
export type StateLines = { /** Clients with a policy in these months. */ clients: number; /** Those with one line only. */ single: number; chances: Chance[]; worth: number };
/** A line to begin with where there is no client yet. */
export type Opener = { id: string; line: string; /** Revenue of a client on average. */ each: number; how: string };

/** How to bring a line to a client who already buys another one. */
const HOW: [RegExp, string][] = [
  [/cyber/i, "Begin with clients that hold liability cover, and ask what a week without their systems would cost."],
  [/surety|bond/i, "Ask contractors which bank guarantees they have given; a surety bond frees that credit."],
  [/credit/i, "Ask exporters who their five largest buyers are, and quote on those."],
  [/health|mediclaim|medical/i, "Ask HR for last year's claims and the renewal date, and bring two quotes 60 days before it."],
  [/personal accident/i, "Add it to the group health renewal: the same list of members is enough for a quote."],
  [/\blife\b|\bterm\b/i, "Offer it with the group health renewal, on the same list of members."],
  [/workmen|workers|employee.?s? comp/i, "Compare the number of workers and contractors on site with the number that is covered today."],
  [/engineer|contractor|erection/i, "Ask for the projects that begin in the next six months, and quote before the work is awarded."],
  [/marine|cargo|transit/i, "Ask for a year's purchases and sales, and offer one open cover for all shipments."],
  [/motor|fleet|vehicle/i, "Ask for the list of vehicles, and move the whole fleet to one renewal date."],
  [/fire|property/i, "Compare the sum insured with today's cost of rebuilding, and show the difference."],
  [/liabil|d&o|indemnity/i, "Begin with companies that export, bid for tenders or have outside directors; their contracts ask for it."],
  [/travel/i, "Ask HR how many trips abroad the company makes, and offer one yearly cover."],
  [/misc/i, "Go through what is still uninsured: cash, glass, machinery and the honesty of staff."],
];
export const howTo = (line: string) => HOW.find(([is]) => is.test(line))?.[1] ?? "Offer it at the next renewal of a cover the client already holds.";
/** Fewer clients than this say nothing about the usual level of a line. */
const ENOUGH = 3;

type Client = { name: string; state: string; revenue: number; lines: Set<string> };

export function linesByState(rows: PolicyRow[], names: Record<string, string>): { states: Record<string, StateLines>; openers: Opener[] } {
  const clients = new Map<string, Client>(), lines = new Map<string, { holders: Set<string>; revenue: number }>();
  for (const r of rows) {
    if (r.window !== "current" || !r.client_id) continue;
    if (!clients.has(r.client_id)) clients.set(r.client_id, { name: r.client ?? "", state: r.state || NOT_TAGGED, revenue: 0, lines: new Set() });
    const c = clients.get(r.client_id)!, id = r.product_line_id;
    c.revenue += r.brokerage;
    if (!id || !names[id]) continue;
    c.lines.add(id);
    if (!lines.has(id)) lines.set(id, { holders: new Set(), revenue: 0 });
    lines.get(id)!.holders.add(r.client_id);
    lines.get(id)!.revenue += r.brokerage;
  }
  const sold = [...lines].filter(([, l]) => l.holders.size >= ENOUGH && l.revenue > 0).map(([id, l]) => ({ id, line: names[id], usual: l.holders.size / clients.size, each: l.revenue / l.holders.size }));
  const at = new Map<string, Client[]>();
  for (const c of clients.values()) at.set(c.state, [...(at.get(c.state) ?? []), c]);

  const states = Object.fromEntries([...at].filter(([state]) => state !== NOT_TAGGED).map(([state, list]): [string, StateLines] => {
    const chances = sold.flatMap(({ id, line, usual, each }): Chance[] => {
      const without = list.filter((c) => !c.lines.has(id)), holders = list.length - without.length, more = Math.round(usual * list.length - holders);
      if (more < 1) return [];
      const first = without.filter((c) => c.name).sort((a, b) => b.revenue - a.revenue).slice(0, 3).map((c) => ({ name: c.name, holds: [...c.lines].map((l) => names[l]).sort() }));
      return [{ id, line, holders, usual, more, worth: more * each, first, how: howTo(line) }];
    }).sort((a, b) => b.worth - a.worth);
    return [state, { clients: list.length, single: list.filter((c) => c.lines.size === 1).length, chances, worth: chances.reduce((t, c) => t + c.worth, 0) }];
  }));
  return { states, openers: [...sold].sort((a, b) => b.usual * b.each - a.usual * a.each).slice(0, 3).map(({ id, line, each }) => ({ id, line, each, how: howTo(line) })) };
}

/** The place of each row by its figure, 1 for the largest. Rows without one have none, and so has what is not tagged. */
export function placesOf<T extends { key: string }>(rows: T[], by: (r: T) => number): Map<string, number> {
  return new Map(rows.filter((r) => r.key !== NOT_TAGGED && by(r) > 0).sort((a, b) => by(b) - by(a)).map((r, i) => [r.key, i + 1]));
}
