"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { costBy, inUse, ruleOf, sameWay, SHARED_COSTS, shareBy, startOf, storedRule, sum, type OfficeRule, type Sharing, type VerticalBase } from "@/lib/allocation/effect";
import { hasRule, type Way } from "@/lib/allocation/model";
import { sendTo } from "@/lib/ui/send";

/** A vertical by the rule that is chosen. The sums are of the kinds of cost that are looked at. */
export type Row = Sharing["units"][number] & VerticalBase & { /** Each kind by this rule, and as it is compared. */ cost: number[]; was: number[]; total: number; before: number; change: number; ebitda: number; ebitdaWas: number };
/** What a change left behind: the cost before it, and what to send to take it back. */
type Done = { was: Record<string, number[]>; undo: OfficeRule[]; ways: Way[] };

/** The rule being chosen, what it does to every vertical, and putting it into the P&L: the same on the allocation tab, in the
 *  Rule Engine and on the two cost pages. Every figure is worked out here, so a choice shows at once. `kind`: one kind of
 *  cost only (SHARED_COSTS); the others then stay as they are in the P&L. `refresh` brings the new figures after a change. */
export function useSharing(d: Sharing, refresh: () => unknown, kind?: number) {
  const now = useMemo(() => SHARED_COSTS.map((k) => inUse(k, d.pools)), [d.pools]);
  const first = () => SHARED_COSTS.map((k, i) => (kind === undefined || kind === i ? startOf(k, d.pools) : now[i]));
  const [ways, setWays] = useState<Way[]>(first), [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState<Done | null>(null);

  const live = ways.map((w, i) => sameWay(w, now[i])), isLive = live.every(Boolean), some = now.some(hasRule);
  /** Beside the P&L as it stands; once this rule is in it, beside what was there before, or beside the cost without any rule. */
  const against = !isLive ? "today" : done ? "before" : some ? "none" : "today";
  const rows = useMemo(() => {
    const cost = d.rulesOnly ? d.base.units.map((u) => u.now) : costBy(d.base, ways.map((w) => shareBy(w, d.figures))), of = (c: number[]) => (kind === undefined ? sum(c) : c[kind]);
    return d.units.map((u, i): Row => {
      const b = d.base.units[i], was = against === "before" ? done!.was[u.id] ?? b.now : against === "none" ? b.plain : b.now, total = of(cost[i]), before = of(was);
      return { ...u, ...b, cost: cost[i], was, total, before, change: total - before, ebitda: b.cm1 - sum(cost[i]), ebitdaWas: b.cm1 - sum(was) };
    });
  }, [d, ways, against, done, kind]);

  const choose = (to: (w: Way, i: number) => Way) => { setWays((l) => l.map(to)); setError(""); };
  /** `then`: what this change left behind; or the drivers to go back to, when one is taken back. */
  async function send(rules: OfficeRule[], then: Done | Way[]) {
    setBusy(true); setError("");
    const { error: bad } = await sendTo("/api/allocation", { action: "pools", purpose: d.purpose, rules }), back = Array.isArray(then);
    if (bad) { setError(bad); setBusy(false); return; }
    if (!back) setDone(then);
    try { await refresh(); } catch { setError("The rule is saved. The new figures could not be read, so please reload the page."); }
    if (back) { setDone(null); setWays(then); }
    setBusy(false);
  }
  const offices = [...new Set(SHARED_COSTS.filter((_, i) => !live[i]).map((k) => k.category))];
  const push = () => send(offices.map((c) => ruleOf(c, ways)), { was: Object.fromEntries(d.base.units.map((u) => [u.id, u.now])), undo: offices.flatMap((c) => storedRule(c, d.pools) ?? []), ways: first() });
  const undo = () => done && send(done.undo, done.ways);

  return {
    ways, rows, /** In the P&L today. */ now, live, isLive, against, busy, error, choose, push,
    /** Just put into the P&L by this person. */ pushed: !!done && isLive, undo: done?.undo.length ? undo : undefined,
    /** Back to where the choice began. */ reset: ways.some((w, i) => !sameWay(w, first()[i])) ? () => choose((_, i) => first()[i]) : undefined,
  };
}
export type Chosen = ReturnType<typeof useSharing>;

/** Reads the page again, and is done once its new figures are on the screen. */
export function usePageRefresh() {
  const router = useRouter(), [pending, start] = useTransition(), wait = useRef<(() => void)[]>([]);
  useEffect(() => { if (!pending) wait.current.splice(0).forEach((done) => done()); }, [pending]);
  return () => new Promise<void>((done) => { wait.current.push(done); start(() => router.refresh()); });
}

/** What the figures of a rule stand beside, and the rule's own figures, in words. */
export const BESIDE = { today: "In the P&L today", before: "Before this change", none: "Without a rule" } as const;
export const BY_THIS = (s: Pick<Chosen, "isLive">) => (s.isLive ? "In the P&L now" : "By this rule");
/** A change too small to show. */
export const still = (v?: number) => !v || Math.abs(v) < 5e4;
/** Mid Office in one hue and Support in another; payroll in full and non payroll lighter. */
export const TINT = ["var(--cost-a)", "var(--cost-b)", "var(--support)", "color-mix(in srgb, var(--support) 50%, rgb(var(--surface-rgb)))"];
export const MAIN = "rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50";
