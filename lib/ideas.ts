/** What can be done to raise revenue and EBITDA, worked out from the figures the dashboard already holds, with what each
 *  step is worth. A new line is suggested only while the policy register has none of it, and its worth rests on your own
 *  clients and your own average brokerage. No market figure appears here, because none is held. */
import { addUp, ebitda, share, spanLabel, type CostYear, type Totals, type UnitYear, type YearMonth } from "@/lib/dashboard-year";
import { NO_CLIENT, type Renewal } from "@/lib/path-to-aop";
import { FEES } from "@/lib/pl/kinds";

export type Idea = {
  id: string; kind: "Revenue" | "EBITDA" | "New line"; title: string; why: string;
  amount?: number; /** What the amount is. */ what?: string; href?: string; /** Shows this vertical on the dashboard. */ unit?: string;
};

/** Who holds what among the policies of this year. */
type Held = { policies: number; clients: number; /** Clients with one line only. */ single: number; /** Lines held, client by client, and their brokerage. */ lines: number; brokerage: number; /** The smallest policies that together bring a tenth of the brokerage. */ small: number; /** Clients by product line. */ by: Record<string, number> };
/** By vertical; "" is all that this person sees. */
export type Reach = Record<string, Held>;

function held(rows: Renewal[]): Held {
  const named = rows.filter((r) => r.client !== NO_CLIENT), clients = new Map<string, Set<string>>(), by: Record<string, number> = {};
  for (const r of named) { if (!clients.has(r.clientId)) clients.set(r.clientId, new Set()); clients.get(r.clientId)!.add(r.product ?? ""); }
  for (const lines of clients.values()) for (const p of lines) if (p) by[p] = (by[p] ?? 0) + 1;
  const amounts = rows.map((r) => r.amount).sort((a, b) => a - b), all = amounts.reduce((t, v) => t + v, 0);
  let small = 0, sum = 0;
  for (const v of amounts) { if ((sum += v) > all / 10) break; small++; }
  return { policies: rows.length, clients: clients.size, single: [...clients.values()].filter((l) => l.size === 1).length, lines: [...clients.values()].reduce((t, l) => t + l.size, 0), brokerage: named.reduce((t, r) => t + r.amount, 0), small, by };
}
export function reachOf(policies: Renewal[]): Reach {
  const live = policies.filter((r) => r.status !== "lost");
  return Object.fromEntries(["", ...new Set(live.map((r) => r.unit))].map((u) => [u, held(u ? live.filter((r) => r.unit === u) : live)]));
}
/** Several verticals together. A client of two of them counts in both. */
function together(reach: Reach, ids: string[] | null): Held {
  const parts: Held[] = (ids ?? [""]).flatMap((id) => (reach[id] ? [reach[id]] : [])), sum = (k: Exclude<keyof Held, "by">) => parts.reduce((t, p) => t + p[k], 0), by: Record<string, number> = {};
  for (const p of parts) for (const [k, v] of Object.entries(p.by)) by[k] = (by[k] ?? 0) + v;
  return { policies: sum("policies"), clients: sum("clients"), single: sum("single"), lines: sum("lines"), brokerage: sum("brokerage"), small: sum("small"), by };
}

/** Lines a broker can add. `has`: it is there already. `from`: the clients who need it first. */
const LINES = [
  { id: "cyber", title: "Start cyber insurance", has: /cyber/i, from: /liabil/i, who: "buy liability cover through you" },
  { id: "surety", title: "Start surety bonds", has: /surety|bond/i, from: /engineer/i, who: "buy engineering cover through you" },
  { id: "credit", title: "Start trade credit insurance", has: /credit/i, from: /marine/i, who: "ship goods under your marine cover" },
  { id: "term", title: "Add group term life to employee benefits", has: /\blife\b|\bterm\b/i, from: /health|mediclaim|medical/i, who: "buy group health through you" },
  { id: "weather", title: "Start parametric weather cover", has: /parametric|weather/i, from: /fire|property/i, who: "insure property through you" },
];
/** One in ten, and at least one. */
const tenth = (n: number) => Math.max(1, Math.round(n / 10));
const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

export function ideasFor({ months, done, units, names, costs, open, reach, ids, states, today, full }: {
  months: YearMonth[]; /** Months that have ended. */ done: number; units: UnitYear[]; names: Map<string, string>; costs: CostYear[];
  /** The months to come by the Latest Estimate. */ open: Totals | null; reach: Reach; /** The verticals chosen; null for all. */ ids: string[] | null;
  /** Revenue by state, the largest first. */ states: [string, number][]; today: string; /** This login opens every page. */ full: boolean;
}): Idea[] {
  const sum = (v: number[], from = 0, to = done) => v.slice(from, to).reduce((t, x) => t + x, 0), pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const ebit: Idea[] = [], rev: Idea[] = [], all: Totals = addUp(units.map((u) => ({ rev: sum(u.rev), exp: sum(u.exp), planRev: 0, planExp: 0 }))), last = months.at(-1)?.label ?? "";

  if (done && all.rev > 0) {
    // The vertical whose margin costs the most against that of all of them.
    const whole = ebitda(all) / all.rev;
    const low = units.flatMap((u) => { const r = sum(u.rev), m = r > 0 ? (r - sum(u.exp)) / r : 0; return u.id && names.has(u.id) && r >= all.rev / 100 && whole - m >= 0.005 ? [{ id: u.id, m, more: (whole - m) * r }] : []; }).sort((a, b) => b.more - a.more)[0];
    if (low && units.length > 1) ebit.push({ id: "margin", kind: "EBITDA", title: `Raise the margin of ${names.get(low.id)}`, why: low.m < 0 ? `Its cost is above its revenue, while the verticals together keep ${pct(whole)}. At that level it would hold this much more.` : `It keeps ${pct(low.m)} of its revenue as EBITDA, the verticals together ${pct(whole)}. At that level it would hold this much more.`, amount: low.more, what: "EBITDA to date", unit: low.id });

    const ratio = Array.from({ length: done }, (_, i) => { const r = units.reduce((t, u) => t + u.rev[i], 0); return r > 0 ? units.reduce((t, u) => t + u.exp[i], 0) / r : Infinity; }), least = Math.min(...ratio), best = ratio.indexOf(least), usual = all.exp / all.rev;
    if (done > 2 && open && open.rev > 0 && open.exp / open.rev - least >= 0.005 && usual > least) ebit.push({ id: "best", kind: "EBITDA", title: `Repeat the cost level of ${months[best].label}`, why: `Cost took ${pct(least)} of revenue in that month and ${pct(usual)} to date. At that level the months to come keep this much more.`, amount: open.exp - open.rev * least, what: `EBITDA by ${last}`, href: "/pl" });

    // The cost whose share of revenue has grown most in the last three months. Distribution fees only follow the revenue of Retail.
    if (done > 5) {
      const near = units.reduce((t, u) => t + sum(u.rev, done - 3), 0), far = units.reduce((t, u) => t + sum(u.rev, 0, done - 3), 0), heads = new Map<string, [number, number]>();
      for (const c of costs) if (c.name !== FEES) { const h = heads.get(c.name) ?? [0, 0]; h[0] += sum(c.v, done - 3); h[1] += sum(c.v, 0, done - 3); heads.set(c.name, h); }
      const grown = near > 0 && far > 0 ? [...heads].map(([name, [a, b]]) => ({ name, now: a / near, was: b / far, more: a - (b / far) * near })).filter((h) => h.was > 0 && h.more >= near / 1000).sort((a, b) => b.more - a.more)[0] : undefined;
      if (grown) ebit.push({ id: "head", kind: "EBITDA", title: `Bring ${grown.name} back to its earlier level`, why: `It took ${pct(grown.now)} of revenue from ${spanLabel(months, [done - 3, done - 1])} and ${pct(grown.was)} before. At the earlier level, these three months would have cost this much less.`, amount: grown.more, what: "cost in three months", href: full ? "/cost-control" : "/pl" });
    }
  }

  const h = together(reach, ids), line = h.lines ? h.brokerage / h.lines : 0;
  if (h.single && line) rev.push({ id: "second", kind: "Revenue", title: "Offer a second line to clients who hold one", why: `${h.single.toLocaleString("en-IN")} of ${count(h.clients, "client", "clients")} ${h.single === 1 ? "holds" : "hold"} a single line. A second one for ${tenth(h.single)} of them, at your average brokerage, brings this.`, amount: tenth(h.single) * line, what: "revenue a year", href: "/clients" });
  if (h.policies >= 50 && h.small / h.policies >= 0.2) ebit.push({ id: "small", kind: "EBITDA", title: "Move small renewals to self-service", why: `The ${count(h.small, "smallest policy", "smallest policies")}, ${share(h.small, h.policies).toFixed(0)}% of all, bring a tenth of the brokerage. Renewed online, they leave the team free for the larger ones.`, href: "/renewal-radar" });
  const earned = states.reduce((t, [, v]) => t + v, 0), three = states.slice(0, 3);
  if (states.length > 5) rev.push({ id: "states", kind: "Revenue", title: `Grow outside ${three[0][0]}, ${three[1][0]} and ${three[2][0]}`, why: `These three states bring ${share(three.reduce((t, [, v]) => t + v, 0), earned).toFixed(0)}% of the revenue, the other ${states.length - 3} the rest. One more state at the level of ${states[3][0]} brings this.`, amount: states[3][1], what: "revenue to date", ...(full && { href: "/market-opportunity" }) });

  const sold = Object.keys(h.by).join(" | "), fresh: Idea[] = LINES.flatMap((l) => {
    const n = Object.entries(h.by).filter(([p]) => l.from.test(p)).reduce((t, [, v]) => t + v, 0);
    return n && !l.has.test(sold) ? [{ id: l.id, kind: "New line" as const, title: l.title, why: `Your policies show none yet. ${count(n, "client", "clients")} ${l.who}; ${tenth(n)} of them at your average brokerage ${tenth(n) === 1 ? "brings" : "bring"} this.`, amount: tenth(n) * line, what: "revenue a year", ...(full && { href: "/market-opportunity/product-lab" }) }] : [];
  });
  // Another new line leads every day.
  const day = fresh.length ? Math.floor(Date.parse(today) / 864e5) % fresh.length : 0, by = (a: Idea, b: Idea) => (b.amount ?? 0) - (a.amount ?? 0);
  const kinds = [ebit.sort(by), rev.sort(by), [...fresh.slice(day), ...fresh.slice(0, day)]], most = Math.max(...kinds.map((k) => k.length));
  return Array.from({ length: most }, (_, i) => kinds.flatMap((k) => k[i] ?? [])).flat();
}
