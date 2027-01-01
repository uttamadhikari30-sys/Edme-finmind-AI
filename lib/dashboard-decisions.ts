/** Decisions today: the few actions that move the year, each with its amount, who it
 *  rests with and where to act. Worked out from what the dashboard already holds, for the
 *  part of the business that is chosen; nothing is stored. */
import { clientsOf, type ClientRow, type Renewal } from "@/lib/path-to-aop";
import { addUp, share, type Totals } from "@/lib/dashboard-year";
import type { Task } from "@/lib/tasks";

export type Decision = {
  id: string; title: string; detail?: string; owner?: string; urgent?: boolean;
  amount?: number; /** What the amount is. */ what?: string;
  button: string; href?: string; /** Shows this vertical on the dashboard. */ unit?: string;
};
export type Place = { id: string; name: string; /** Vertical head, where one is named. */ head: string | null; /** Months that have ended, and the full year. */ ytd: Totals; year: Totals };

const some = (list: string[], show = 3) => (list.length <= show ? list.join(", ").replace(/, ([^,]*)$/, " and $1") : `${list.slice(0, show).join(", ")} and ${list.length - show} more`);
const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export function decide({ tasks, places, renewals, today, narrowed, mine, team, gap }: {
  tasks: Task[]; places: Place[]; /** Not yet renewed. */ renewals: Renewal[]; today: string;
  /** A vertical or company is chosen. */ narrowed: boolean; /** A Business Head's own dashboard. */ mine: boolean; /** A Managing Director's, of all their verticals. */ team?: boolean;
  /** Full-year AOP less the outlook; zero or less when the AOP will be met. */ gap: number;
}): Decision[] {
  const own = new Map(places.map((p) => [p.id, p])), here = renewals.filter((r) => r.status === "open" && own.has(r.unit));
  const heads = (ids: string[]) => {
    if (mine) return "You";
    const by = [...new Set(ids)].map((id) => own.get(id)!).map((p) => p.head ?? `Head of ${p.name}`);
    const all = [...new Set(by)];
    return all.length > 2 ? `${all[0]} and ${all.length - 1} others` : all.length ? some(all) : undefined;
  };
  const work: Decision[] = [];

  // Renewals still to come, the clients that add the most first.
  const units = places.map((p) => ({ id: p.id, name: p.name, actual: 0, aop: 0 }));
  const by = new Map<string, ClientRow & { units: string[] }>();
  for (const c of clientsOf(units, here.filter((r) => r.expiry >= today))) { // a client of two verticals is one client
    const had = by.get(c.clientId);
    if (had) { had.adds += c.adds; had.units.push(c.unit); } else by.set(c.clientId, { ...c, units: [c.unit] });
  }
  const next = [...by.values()].filter((c) => c.adds >= 1).sort((a, b) => b.adds - a.adds).slice(0, 5), adds = next.reduce((t, c) => t + c.adds, 0);
  if (next.length) {
    const part = gap > 0 ? share(adds, gap) : 0;
    work.push({
      id: "renew", title: next.length === 1 ? `Secure the renewal of ${next[0].client}` : `Secure the renewal of these ${n(next.length, "client", "clients")}`,
      detail: `${next.length > 1 ? `${some(next.map((c) => c.client))}. ` : ""}${part >= 100 ? "Enough to close the shortfall expected at year end." : part >= 1 ? `Closes ${part.toFixed(0)}% of the shortfall expected at year end.` : "Beyond what the outlook already counts."}`,
      owner: heads(next.flatMap((c) => c.units)), amount: adds, what: "to gain", button: "Open clients", href: "/market-to-target#path",
    });
  }

  // Expired, and nobody has recorded what happened.
  const late = here.filter((r) => r.expiry < today);
  if (late.length) {
    const by = new Map<string, number>();
    for (const r of late) by.set(r.unit, (by.get(r.unit) ?? 0) + r.amount);
    work.push({
      id: "expired", title: `Record the result of ${n(late.length, "expired renewal", "expired renewals")}`, detail: `${late.length === 1 ? "The policy has" : "These policies have"} passed the expiry date and ${late.length === 1 ? "is" : "are"} neither renewed nor lost.`,
      owner: heads([...by].sort((a, b) => b[1] - a[1]).map(([id]) => id)), amount: late.reduce((t, r) => t + r.amount, 0), what: "brokerage unresolved", button: "Open renewals", href: "/renewal-radar",
    });
  }

  // A difference below a tenth of a per cent of the AOP is not worth a decision.
  const now = addUp(places.map((p) => p.ytd)), revPace = share(now.rev, now.planRev), costPace = share(now.exp, now.planExp);
  if (now.planRev > 0 && now.planExp > 0 && costPace - revPace >= 0.1) {
    work.push({ id: "cost", title: "Bring cost back in line with revenue", detail: `Cost is at ${costPace.toFixed(1)}% of its AOP and revenue at ${revPace.toFixed(1)}%.`, owner: narrowed && places.length === 1 ? heads([places[0].id]) : mine || team ? "You" : "CFO", amount: now.exp - (now.planExp * revPace) / 100, what: "cost ahead of revenue", ...(mine || team ? { button: "Open P&L", href: "/pl" } : { button: "Open cost", href: "/cost-bridge" }) });
  }

  const short = places.filter((p) => p.ytd.planRev - p.ytd.rev >= Math.max(1, p.ytd.planRev / 1000)).sort((a, b) => b.ytd.planRev - b.ytd.rev - (a.ytd.planRev - a.ytd.rev))[0];
  if (short && places.length > 1) {
    work.push({ id: "short", title: `Agree a recovery plan for ${short.name}`, detail: `The largest shortfall, at ${share(short.ytd.rev, short.ytd.planRev).toFixed(1)}% of its AOP to date.`, owner: heads([short.id]), amount: short.ytd.planRev - short.ytd.rev, what: "below AOP", button: "Show vertical", unit: short.id });
  }

  // What waits for this person comes first, but never takes all three places. What waits for others comes last.
  const asked: Decision[] = [...tasks].sort((a, b) => Number(!!a.owner) - Number(!!b.owner) || Number(b.urgent) - Number(a.urgent)).map((t) => ({ id: t.id, title: t.title, detail: t.detail, urgent: t.urgent, owner: t.owner ?? "You", amount: t.amount, what: t.what, button: t.owner ? "Open" : "Review", href: t.href }));
  const first = Math.min(2, tasks.filter((t) => !t.owner).length);
  return narrowed ? [...work, ...asked] : [...asked.slice(0, first), ...work, ...asked.slice(first)];
}

export type Cause = { name: string; lost: number; /** Expired without a result. */ late: number };
/** Renewals of the chosen months that did not come through, by client or product. The AOP
 *  is not set by client or product, so these explain part of a shortfall, not all of it. */
export function causes(renewals: Renewal[], unitIds: Set<string>, at: number[], fy: string, today: string, by: "client" | "product"): Cause[] {
  const april = Number(fy.slice(3, 7)), out = new Map<string, Cause>();
  for (const r of renewals) {
    const i = (Number(r.expiry.slice(0, 4)) - april) * 12 + Number(r.expiry.slice(5, 7)) - 4;
    if (!unitIds.has(r.unit) || !at.includes(i) || r.status === "renewed" || (r.status === "open" && r.expiry >= today)) continue;
    const k = by === "client" ? r.clientId : r.product ?? "", c = out.get(k) ?? { name: by === "client" ? r.client : r.product ?? "Product not named", lost: 0, late: 0 };
    c[r.status === "lost" ? "lost" : "late"] += r.amount;
    out.set(k, c);
  }
  return [...out.values()];
}
