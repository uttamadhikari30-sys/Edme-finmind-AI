"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { percent, quiet, withSign } from "@/components/dashboard/measure";
import { Card, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import UnitName from "@/components/ui/unit-name";
import { byDriver, costBy, poolsOf, POOLS, ruleOf, sameWay, SHARED_COSTS, shareOfWay, sum, wayOf, type Base, type Figures, type Way } from "@/lib/allocation/effect";
import { CATEGORY_LABEL, DRIVERS, driverLabel, inWords, methodName, methodOf, type Basis, type Category, type Driver, type Pool, type StoredPool } from "@/lib/allocation/model";
import { formatCurrencyLakhs, unitOf, useCurrency } from "@/lib/currency";
import { ask } from "@/lib/ui/ask";
import { sendTo } from "@/lib/ui/send";
import { cn } from "@/lib/utils";

type Unit = { id: string; code: string; name: string };
type Order = "code" | "total" | "part" | "change" | "ebitda" | "margin";
const OFFICES: Category[] = ["mid", "support"];
/** Mid Office in one hue and Support in another; payroll in full and non payroll lighter. */
const TINT = ["var(--cost-a)", "var(--cost-b)", "var(--support)", "color-mix(in srgb, var(--support) 50%, rgb(var(--surface-rgb)))"];
const TOTAL = "total border-t-2 border-navy/20 bg-navy-50 font-semibold text-ink", FIRST = "sticky left-0 z-[1]";
const GROUPS: Driver["group"][] = ["Value", "People", "Volume", "Workplace", "Neutral"];
const METHODS = GROUPS.flatMap((g) => DRIVERS.filter((d) => d.group === g));
/** The methods most discussions begin with. */
const QUICK = ["aop_revenue", "revenue", "effort", "headcount", "equal"];
const IN_RUPEES = ["aop_revenue", "premium", "claims_value", "payroll_cost"], PARTS_ONLY = ["revenue", "eb_revenue", "non_eb_revenue", "equal"];
const BASIS: Partial<Record<Basis, string>> = { current: "Uses the volumes of the year before", partial: "One driver has no volumes, so the other one counts", revenue: "No volumes yet, so Actual Revenue is used" };
const part = (v: number, of: number) => (of > 0 ? (v / of) * 100 : 0);
const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] font-semibold text-ink outline-none focus:border-navy";
const main = "rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50";

/** Finance and the CFO choose how each kind of shared cost is divided, see at once whom it hits by how much, and put it into
 *  the P&L. Every figure is worked out here from `base`, so a choice shows without waiting. */
export default function AllocationPLClient({ fy, units, base, figures, pools, frozen, misFrom, canEdit }: {
  fy: string; units: Unit[]; /** In the order of `units`. */ base: Base; figures: Figures; /** The AOP's. */ pools: StoredPool[];
  /** The shared cost is saved with the verticals: no method moves it. */ frozen: boolean; /** When MIS can begin with the same rules; empty once it can. */ misFrom: string; canEdit: boolean;
}) {
  const currency = useCurrency(), router = useRouter(), table = useRef<HTMLDivElement>(null);
  const C = (v: number) => formatCurrencyLakhs(v, currency), signed = (v: number) => withSign(v, C(Math.abs(v)));
  const stored = useMemo(() => SHARED_COSTS.map((k) => wayOf(k, pools)), [pools]);
  const [ways, setWays] = useState<Way[]>(stored);
  const [view, setView] = useState<"impact" | "pl" | "methods">("impact"), [inPart, setInPart] = useState(true), [which, setWhich] = useState("all");
  const [beside, setBeside] = useState<"now" | "plain" | null>(null), [order, setOrder] = useState<{ by: Order; down: boolean }>({ by: "code", down: false }), [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ error?: string; /** What was there before, to take it back. */ undo?: { rules: object[]; ways: Way[] } } | null>(null);

  const used = (c: Category) => { const l = pools.filter((p) => p.cost_category === c); return l.length > 0 && l.every((p) => p.is_active); };
  const live = SHARED_COSTS.map((k, i) => used(k.category) && sameWay(ways[i], stored[i])), isLive = live.every(Boolean), inUse = OFFICES.some(used);
  // Beside what is in the P&L. Once that is this rule itself, beside the cost without any.
  const against = !inUse ? "now" : beside ?? (isLive ? "plain" : "now"), AGAINST = against === "now" ? "In the P&L today" : "Without a rule";

  const shares = useMemo(() => SHARED_COSTS.map((k, i) => shareOfWay(k, ways[i], pools, figures)), [ways, pools, figures]);
  const rows = useMemo(() => {
    const cost = costBy(base, shares.map((s) => s.by));
    return units.map((u, i) => {
      const b = base.units[i], was = b[against], total = sum(cost[i]), before = sum(was);
      return { ...b, ...u, cost: cost[i], was, total, before, change: total - before, ebitda: b.cm1 - total, part: part(total, b.revenue), margin: part(b.cm1 - total, b.revenue) };
    });
  }, [base, shares, units, against]);
  type Row = (typeof rows)[number];
  const all = (f: (r: Row) => number) => sum(rows.map(f)), revenue = all((r) => r.revenue), total = all((r) => r.total), ebitda = all((r) => r.ebitda), lost = all((r) => r.change);
  const sorted = order.by === "code" ? (order.down ? [...rows].reverse() : rows) : [...rows].sort((a, b) => (order.down ? -1 : 1) * (a[order.by as Exclude<Order, "code">] - b[order.by as Exclude<Order, "code">]));
  const kinds = SHARED_COSTS.map((k, i) => ({ ...k, i, amount: all((r) => r.cost[i]), basis: shares[i].basis, top: [...rows].sort((a, b) => b.cost[i] - a.cost[i])[0], demo: [ways[i].driver, ways[i].driver2].some((d) => d && figures[d]?.demo) || (ways[i].driver === POOLS && poolsOf(k, pools).some((p) => figures[p.driver]?.demo || (p.driver2 && figures[p.driver2]?.demo))) }));
  const same = ways.every((w) => sameWay(w, ways[0])) && ways[0].driver2 === null ? ways[0].driver : "";
  const wordsOf = (c: Category, w: Way[]) => inWords(methodOf(ruleOf(c, w, pools).map((p) => ({ part: p.part, by: methodName(p) }))));
  const how = OFFICES.map((c) => wordsOf(c, ways)), words = how[0] === how[1] ? `Mid Office and Support by ${how[0]}` : OFFICES.map((c, i) => `${CATEGORY_LABEL[c]} by ${how[i]}`).join("; ");
  const set = (to: (w: Way, i: number) => Way) => { setWays((l) => l.map(to)); setNote(null); };

  async function save(rules: object[], undo?: { rules: object[]; ways: Way[] }) {
    setBusy(true); setNote(null);
    const { error } = await sendTo("/api/allocation", { action: "pools", purpose: "aop", rules });
    setBusy(false); setNote(error ? { error } : { undo }); router.refresh();
    return !error;
  }
  async function push() {
    const rules = OFFICES.map((category) => ({ category, active: true, pools: ruleOf(category, ways, pools) }));
    const gone = OFFICES.flatMap((c, i) => { const own = pools.filter((p) => p.cost_category === c).length; return own > 1 && rules[i].pools.length < own ? [`${own} cost pools of ${CATEGORY_LABEL[c]}`] : []; });
    if (!(await ask({ title: "Push this allocation to every vertical's P&L?", text: `${words}. The company's cost stays the same; each vertical's part of it changes in every AOP P&L.${gone.length ? ` In the Rule Engine this takes the place of the ${gone.join(" and the ")}.` : ""}`, action: "Push to Vertical P&L" }))) return;
    const before = OFFICES.flatMap((category) => { const l = pools.filter((p) => p.cost_category === category); return l.length ? [{ category, active: used(category), pools: l.map(({ name, part, pool_pct, driver, driver2, mix_pct, band_weights }): Pool => ({ name, part, pool_pct, driver, driver2, mix_pct, band_weights })) }] : []; });
    await save(rules, { rules: before, ways: stored });
  }

  const head = (by: Order, label: string, left?: boolean) => (
    <th className={left ? "left-0" : "r"} aria-sort={order.by === by ? (order.down ? "descending" : "ascending") : undefined}>
      <button type="button" title="Sort by this" onClick={() => setOrder(order.by === by ? { by, down: !order.down } : { by, down: by !== "code" })} className="font-semibold hover:underline">{label}{order.by === by && <ChevronDown aria-hidden className={cn("ml-0.5 inline h-3.5 w-3.5", !order.down && "rotate-180")} />}</button>
    </th>
  );
  const size = (v: number, r: Row) => (inPart ? part(v, r.revenue) : v), most = Math.max(...rows.flatMap((r) => [size(r.total, r), size(r.before, r)]), 1e-9), far = Math.max(...rows.map((r) => Math.abs(size(r.change, r))), 1e-9);
  const up = [...rows].sort((a, b) => b.change - a.change)[0], down = [...rows].sort((a, b) => a.change - b.change)[0], losing = rows.filter((r) => r.ebitda < 0).length, lostBefore = rows.filter((r) => r.cm1 - r.before < 0).length, still = (v?: number) => !v || Math.abs(v) < 5e4;

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {kinds.map((k) => (
          <Method key={k.label} k={k} way={ways[k.i]} amount={C(k.amount)} ofRevenue={percent(part(k.amount, revenue))} figures={figures} pools={poolsOf(k, pools).length} live={live[k.i]} demo={!frozen && k.demo} basis={frozen ? undefined : BASIS[k.basis]} disabled={frozen}
            most={k.top && k.amount > 0 ? <><UnitName name={k.top.name} code={k.top.code} /> bears {percent(part(k.top.cost[k.i], k.amount))}</> : null} onChange={(w) => set((x, i) => (i === k.i ? w : x))} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {!frozen && <><span className="text-[13px] font-medium text-ink-muted">One method for all four</span>
          <Choice label="One method for all four kinds of cost" value={same} options={[...QUICK.filter((d) => figures[d]).map((d) => ({ id: d, label: driverLabel(d) })), { id: POOLS, label: "Cost pools", title: "The cost pools of the Rule Engine, each with its own driver" }]} onChange={(d) => set(() => byDriver(d))} /></>}
        {inUse && !frozen && <div className="flex items-center gap-2"><span className="text-[13px] font-medium text-ink-muted">Compared with</span><Choice label="Compared with" value={against} options={[{ id: "now", label: "P&L today" }, { id: "plain", label: "Without a rule" }]} onChange={(v) => setBeside(v)} /></div>}
        <div className="ml-auto"><ExportButtons reportName={`Allocation wise P&L ${fy}`} containerRef={table} /></div>
      </div>

      <Stats>
        <Stat label="Mid Office and Support cost" value={C(total)} sub={`${percent(part(total, revenue))} of AOP Revenue`} />
        <Stat label="Moves between verticals" value={C(sum(rows.map((r) => Math.max(0, r.change))))} sub={against === "now" ? "Against the P&L today" : "Against no rule"} />
        <Stat label="Largest increase" value={still(up?.change) ? "—" : signed(up.change)} sub={still(up?.change) ? "No vertical" : <UnitName name={up.name} code={up.code} />} />
        <Stat label="Largest decrease" value={still(down?.change) || down.change > 0 ? "—" : signed(down.change)} sub={still(down?.change) || down.change > 0 ? "No vertical" : <UnitName name={down.name} code={down.code} />} />
        <Stat label="Verticals with a loss" value={`${losing} of ${rows.length}`} tone={losing > lostBefore ? "red" : undefined} sub={`${lostBefore} ${against === "now" ? "in the P&L today" : "without a rule"}`} />
      </Stats>

      <Card>
        <CardHeader title={{ impact: "Impact on each vertical", pl: "P&L of each vertical", methods: `Every method beside the others, in ${unitOf(currency)}` }[view]} right={<>
          {view === "impact" && <Choice label="Bars show" value={inPart ? "part" : "amount"} options={[{ id: "part", label: "% of revenue", title: "So that a small vertical can be compared with a large one" }, { id: "amount", label: "Amount" }]} onChange={(v) => setInPart(v === "part")} />}
          {view === "methods" && <Choice label="Cost" value={which} options={[{ id: "all", label: "All four" }, ...SHARED_COSTS.map((k, i) => ({ id: String(i), label: k.label.replace("Support & Common", "Support") }))]} onChange={(v) => setWhich(v)} />}
          <Choice label="View" value={view} options={[{ id: "impact", label: "Impact" }, { id: "pl", label: "P&L" }, ...(frozen ? [] : [{ id: "methods" as const, label: "Compare methods" }])]} onChange={(v) => setView(v)} />
        </>} />
        <div ref={table} className="overflow-x-auto">
          {view === "impact" && (
            <table className="fm-table" style={{ minWidth: 1080 }}>
              <thead><tr>{head("code", "Vertical", true)}<th data-bars style={{ width: "34%" }}><span className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-medium">{SHARED_COSTS.map((k, i) => <span key={k.label} className="inline-flex items-center gap-1.5"><i aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: TINT[i] }} />{k.label.replace("Support & Common", "Support")}</span>)}<span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-3 w-[2px] bg-[var(--text)]" />{AGAINST}</span></span></th>{head("total", "Shared cost")}{head("part", "% of revenue")}<th data-bars style={{ width: 150 }} aria-label="Less or more cost" />{head("change", "Change")}{head("ebitda", "EBITDA")}{head("margin", "Margin")}</tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <Fragment key={r.id}>
                    <tr className={frozen ? undefined : "cursor-pointer"} onClick={frozen ? undefined : () => setOpen(open === r.id ? null : r.id)}>
                      <td className={cn(FIRST, "min-w-[190px] bg-card text-[13px] font-semibold text-ink")}>{frozen ? <UnitName name={r.name} code={r.code} /> : <button type="button" aria-expanded={open === r.id} className="inline-flex items-center gap-1.5 text-left font-semibold"><ChevronDown aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform", open !== r.id && "-rotate-90")} /><UnitName name={r.name} code={r.code} /></button>}</td>
                      <td title={SHARED_COSTS.map((k, i) => `${k.label}: ${C(r.cost[i])}`).join("\n")}>
                        <div className="relative h-3.5"><div className="flex h-full">{r.cost.map((v, i) => <i key={i} className="block h-full border-r-2 border-card transition-[width] duration-500 last:rounded-r-[4px] last:border-r-0 motion-reduce:transition-none" style={{ width: `${(Math.max(0, size(v, r)) / most) * 100}%`, background: TINT[i] }} />)}</div>
                          <i aria-hidden className="absolute -inset-y-[3px] w-[2px] bg-[var(--text)] transition-[left] duration-500 motion-reduce:transition-none" style={{ left: `${(Math.max(0, size(r.before, r)) / most) * 100}%` }} /></div>
                      </td>
                      <td className="r font-semibold text-ink"><Money v={r.total} /></td><td className="r">{percent(r.part)}</td>
                      <td><div className="relative h-3"><i aria-hidden className="absolute -inset-y-[5px] left-1/2 w-px bg-[var(--border)]" /><i aria-hidden className={cn("absolute inset-y-0 transition-[width] duration-500 motion-reduce:transition-none", r.change > 0 ? "left-1/2 rounded-r-[4px]" : "right-1/2 rounded-l-[4px]")} style={{ width: `${(Math.abs(size(r.change, r)) / far) * 50}%`, background: r.change > 0 ? "var(--amber)" : "var(--green)" }} /></div></td>
                      <td className="r text-ink">{still(r.change) ? "—" : <Money v={r.change} plus />}</td>
                      <td className={cn("r font-semibold", r.ebitda < 0 ? "text-edred" : "text-ink")}><Money v={r.ebitda} /></td><td className={cn("r", r.ebitda < 0 && "text-edred")}>{percent(r.margin)}</td>
                    </tr>
                    {open === r.id && <tr data-aside><td colSpan={8} className="!px-5 !pb-4 !pt-1"><Why r={r} ways={ways} shares={shares.map((s) => s.by[r.id] ?? 0)} figures={figures} pools={pools} C={C} AGAINST={AGAINST} /></td></tr>}
                  </Fragment>
                ))}
                <tr className={TOTAL}><td className={cn(FIRST, "bg-navy-50")}>Company</td><td /><td className="r"><Money v={total} /></td><td className="r">{percent(part(total, revenue))}</td><td /><td className="r">{still(lost) ? "—" : <Money v={lost} plus />}</td><td className="r"><Money v={ebitda} /></td><td className="r">{percent(part(ebitda, revenue))}</td></tr>
              </tbody>
            </table>
          )}
          {view === "pl" && <Statement rows={sorted} head={head} AGAINST={AGAINST} fy={fy} still={still} />}
          {view === "methods" && !frozen && <Methods units={units} base={base} pools={pools} figures={figures} ways={ways} which={which === "all" ? [0, 1, 2, 3] : [Number(which)]} C={C} onUse={(d) => set((w, i) => (which === "all" || i === Number(which) ? byDriver(d) : w))} />}
        </div>
      </Card>

      <p className="px-1 text-[12.5px] text-ink-subtle">
        {view === "methods" && "Amber is more cost for the vertical than in the P&L today and teal is less: the deeper the colour, the more of its own revenue. "}
        {frozen ? "Each vertical bears what was saved with its plan when the cost was frozen." : <>The company&apos;s cost is the same by every method; only the part of each vertical changes. {misFrom && `The Latest Estimate and MIS Actual can take the same rule from ${misFrom}. `}
        The volumes of each driver, and cost pools with drivers of their own, are under <Link href="/rule-engine/allocation" className="font-semibold text-navy hover:underline">Allocation Rules</Link>.</>}
      </p>

      <div className="sticky bottom-4 z-10 mr-24 flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--border)] bg-card px-4 py-3 shadow-lift">
        <div role="status" className="min-w-[240px] flex-1 text-[13px] leading-snug text-ink-muted">
          {frozen ? <>The Mid Office and Support cost of this AOP is frozen, so a method no longer moves it. Finance can reopen it under <Link href="/aop-approvals" className="font-semibold text-navy hover:underline">AOP Approvals</Link>.</>
            : note?.error ? <span className="font-semibold text-edred">{note.error}</span>
            : note && isLive ? <><b className="font-semibold text-edgreen">Pushed to the P&L of every vertical.</b> See it in {[["/aop-management-pl", "AOP P&L (Yearly)"], ["/management-pl-mom", "AOP P&L (Monthly)"], ["/pl-builder", "P&L Builder"], ["/aop-approvals", "AOP Approvals"]].map(([href, label], i, l) => <Fragment key={href}>{i === 0 ? "" : i === l.length - 1 ? " and " : ", "}<Link href={href} className="font-semibold text-navy hover:underline">{label}</Link></Fragment>)}.</>
            : <><b className={cn("font-semibold", isLive ? "text-edgreen" : "text-ink")}>{isLive ? "In the P&L of every vertical" : "Not in the P&L yet"}</b>: {words}.{!canEdit && !isLive && " Finance, the CFO or the Owner can push it."}</>}
        </div>
        {note?.undo && canEdit && <button type="button" disabled={busy} className={quiet} onClick={async () => { const u = note.undo!; if (await save(u.rules)) setWays(u.ways); }}>Undo</button>}
        {!frozen && ways.some((w, i) => !sameWay(w, stored[i])) && <button type="button" disabled={busy} className={quiet} onClick={() => set((_, i) => stored[i])}>Reset</button>}
        {canEdit && !frozen && <button type="button" disabled={busy || isLive} className={main} onClick={push}>{busy ? "Saving…" : "Push to Vertical P&L"}</button>}
      </div>
    </div>
  );
}

/** One kind of cost: what it is, what it goes by, and who bears the most of it. */
function Method({ k, way, amount, ofRevenue, figures, pools, live, demo, basis, most, disabled, onChange }: {
  k: { label: string; i: number }; way: Way; amount: string; ofRevenue: string; figures: Figures; pools: number; live: boolean; demo: boolean; basis?: string; most: React.ReactNode; disabled: boolean; onChange: (w: Way) => void;
}) {
  const options = (but?: string | null) => GROUPS.map((g) => <optgroup key={g} label={g}>{DRIVERS.filter((d) => d.group === g && d.id !== but).map((d) => <option key={d.id} value={d.id} title={d.hint}>{d.label}{figures[d.id] ? "" : " (no volumes)"}</option>)}</optgroup>);
  return (
    <section aria-label={k.label} className="fm-glass relative overflow-hidden rounded-[10px] px-4 pb-3.5 pt-4">
      <i aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: TINT[k.i] }} />
      <div className="flex items-start justify-between gap-2"><h3 className="text-[13.5px] font-semibold leading-snug text-ink">{k.label}</h3>{!disabled && <span className={cn("pill shrink-0", live ? "pill-green" : "pill-navy")}>{live ? "In the P&L" : "Not in the P&L"}</span>}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2"><span className="font-mono text-[20px] font-semibold text-ink">{amount}</span><span className="text-[12.5px] text-ink-subtle">{ofRevenue} of AOP Revenue</span></div>
      <div className="mt-2.5 flex items-baseline justify-between gap-2 text-[12.5px] font-medium text-ink-muted"><span>{disabled ? "Frozen with the plan of each vertical" : "Shared by"}</span>
        {!disabled && way.driver !== POOLS && <button type="button" className="font-semibold text-navy hover:underline" onClick={() => onChange(way.driver2 === null ? { ...way, driver2: way.driver === "headcount" ? "aop_revenue" : "headcount", mix_pct: 50 } : { ...way, driver2: null, mix_pct: 100 })}>{way.driver2 === null ? "Add a second driver" : "Remove the second driver"}</button>}
      </div>
      {!disabled && <select aria-label={`${k.label}: shared by`} value={way.driver} title={DRIVERS.find((d) => d.id === way.driver)?.hint} onChange={(e) => onChange(byDriver(e.target.value))} className={cn(field, "mt-1")}>
        <option value={POOLS}>{pools} cost pools, each by its own driver</option>{options()}
      </select>}
      {!disabled && way.driver2 !== null && (
        <div className="mt-2 flex items-center gap-2 text-[12.5px] text-ink-muted">
          <input type="number" min={0} max={100} aria-label={`${k.label}: % by ${driverLabel(way.driver)}`} value={way.mix_pct} onChange={(e) => onChange({ ...way, mix_pct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} className={cn(field, "w-[68px] text-right font-mono")} />
          <span className="whitespace-nowrap">% and {+(100 - way.mix_pct).toFixed(2)}%</span>
          <select aria-label={`${k.label}: second driver`} value={way.driver2} onChange={(e) => onChange({ ...way, driver2: e.target.value })} className={field}>{options(way.driver)}</select>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] leading-snug text-ink-subtle">
        {most && <span>{most}</span>}{demo && <span className="pill pill-gold">Demo volumes</span>}
      </div>
      {basis && <p className="mt-1.5 text-[12.5px] font-medium text-gold">{basis}</p>}
    </section>
  );
}

type Row = Unit & Base["units"][number] & { cost: number[]; was: number[]; total: number; before: number; change: number; ebitda: number; part: number; margin: number };

/** Why a vertical bears what it does: its share of each driver. */
function Why({ r, ways, shares, figures, pools, C, AGAINST }: { r: Row; ways: Way[]; shares: number[]; figures: Figures; pools: StoredPool[]; C: (v: number) => string; AGAINST: string }) {
  const goes = (w: Way) => [w.driver, w.driver2].flatMap((d) => { const f = d ? figures[d] : undefined; if (!d || !f || PARTS_ONLY.includes(d)) return []; const show = IN_RUPEES.includes(d) ? C : (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 1 }); return [`${show(f.by[r.id] ?? 0)} of ${show(sum(Object.values(f.by)))}`]; }).join(", ");
  return (
    <table className="fm-table rounded-lg bg-card-alt">
      <thead><tr><th>Cost</th><th>Shared by</th><th className="r">Its share</th><th className="r">Volume</th><th className="r">{AGAINST}</th><th className="r">By this method</th><th className="r">Change</th></tr></thead>
      <tbody>{SHARED_COSTS.map((k, i) => (
        <tr key={k.label}>
          <td className="text-ink"><span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: TINT[i] }} />{k.label}</span></td>
          <td className="text-ink-muted">{ways[i].driver === POOLS ? poolsOf(k, pools).map((p) => `${p.name} by ${methodName(p)}`).join("; ") : methodName(ways[i])}</td>
          <td className="r">{percent(shares[i] * 100)}</td><td className="r whitespace-nowrap text-ink-muted">{goes(ways[i]) || "—"}</td>
          <td className="r"><Money v={r.was[i]} /></td><td className="r font-semibold text-ink"><Money v={r.cost[i]} /></td><td className="r">{Math.abs(r.cost[i] - r.was[i]) < 5e4 ? "—" : <Money v={r.cost[i] - r.was[i]} plus />}</td>
        </tr>))}</tbody>
    </table>
  );
}

/** From revenue to EBITDA, a vertical to a line. */
function Statement({ rows, head, AGAINST, fy, still }: { rows: Row[]; head: (by: Order, label: string, left?: boolean) => React.ReactNode; AGAINST: string; fy: string; still: (v?: number) => boolean }) {
  const fees = rows.some((r) => r.fees > 0), all = (f: (r: Row) => number) => sum(rows.map(f)), revenue = all((r) => r.revenue);
  const line = (r: { revenue: number; fees: number; cm1: number; cost: number[]; ebitda: number; before: number; change: number }) => <>
    <td className="r font-semibold text-ink"><Money v={r.revenue} /></td>{fees && <><td className="r">{r.fees ? <Money v={r.fees} /> : "—"}</td><td className="r"><Money v={r.revenue - r.fees} /></td></>}
    <td className="r"><Money v={r.revenue - r.fees - r.cm1} /></td><td className="r font-semibold text-ink"><Money v={r.cm1} /></td><td className="r"><Money v={r.cost[0]} /></td><td className="r"><Money v={r.cost[1]} /></td><td className="r font-semibold text-ink"><Money v={r.cm1 - r.cost[0] - r.cost[1]} /></td><td className="r"><Money v={r.cost[2]} /></td><td className="r"><Money v={r.cost[3]} /></td>
    <td className={cn("r font-semibold", r.ebitda < 0 ? "text-edred" : "text-ink")}><Money v={r.ebitda} /></td><td className={cn("r", r.ebitda < 0 && "text-edred")}>{percent(part(r.ebitda, r.revenue))}</td><td className="r"><Money v={r.cm1 - r.before} /></td><td className="r">{still(r.change) ? "—" : <Money v={-r.change} plus />}</td></>;
  const dot = (i: number, label: string) => <th className="r !whitespace-normal"><i aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: TINT[i] }} />{label}</th>;
  return (
    <table className="fm-table" style={{ minWidth: fees ? 1640 : 1420 }}>
      <thead><tr>{head("code", "Vertical", true)}<th className="r hi !whitespace-normal">AOP Revenue <span className="whitespace-nowrap">{fy}</span></th>{fees && <><th className="r !whitespace-normal">Distribution fees</th><th className="r !whitespace-normal">Net Revenue</th></>}<th className="r !whitespace-normal">Direct cost</th><th className="r !whitespace-normal">Contribution Margin 1</th>{dot(0, "Mid Office Payroll")}{dot(1, "Mid Office Non Payroll")}<th className="r !whitespace-normal">Contribution Margin 2</th>{dot(2, "Support Payroll")}{dot(3, "Support Non Payroll")}{head("ebitda", "EBITDA")}{head("margin", "Margin")}<th className="r !whitespace-normal">EBITDA {AGAINST.charAt(0).toLowerCase() + AGAINST.slice(1)}</th><th className="r !whitespace-normal">EBITDA change</th></tr></thead>
      <tbody>
        {rows.map((r) => <tr key={r.id}><td className={cn(FIRST, "min-w-[190px] bg-card text-[13px] font-semibold text-ink")}><UnitName name={r.name} code={r.code} /></td>{line(r)}</tr>)}
        <tr className={TOTAL}><td className={cn(FIRST, "bg-navy-50")}>Company</td>{line({ revenue, fees: all((r) => r.fees), cm1: all((r) => r.cm1), cost: SHARED_COSTS.map((_, i) => all((r) => r.cost[i])), ebitda: all((r) => r.ebitda), before: all((r) => r.before), change: all((r) => r.change) })}</tr>
      </tbody>
    </table>
  );
}

/** What each vertical would bear by every method that has figures. The headings name the unit, so that all verticals fit. */
function Methods({ units, base, pools, figures, ways, which, C, onUse }: { units: Unit[]; base: Base; pools: StoredPool[]; figures: Figures; ways: Way[]; which: number[]; C: (v: number) => string; onUse: (driver: string) => void }) {
  const list = useMemo(() => [POOLS, ...METHODS.filter((d) => figures[d.id]).map((d) => d.id)].map((id) => ({ id, cost: costBy(base, SHARED_COSTS.map((k) => shareOfWay(k, byDriver(id), pools, figures).by)) })), [base, pools, figures]);
  const of = (c: number[]) => sum(which.map((i) => c[i])), now = base.units.map((u) => of(u.now)), label = (id: string) => (id === POOLS ? "Cost pools of the Rule Engine" : driverLabel(id));
  const ends = units.map((_, u) => { const l = [...list].sort((a, b) => of(a.cost[u]) - of(b.cost[u])); return [l[0].id, l[l.length - 1].id]; });
  const tint = (v: number, u: number) => { const move = part(v - now[u], base.units[u].revenue), deep = Math.round(Math.min(1, Math.abs(move) / 30) * 40); return deep < 2 ? undefined : { background: `color-mix(in srgb, var(${move > 0 ? "--amber" : "--teal"}) ${deep}%, rgb(var(--surface-rgb)))` }; };
  const beside = (v: number, u: number) => `${units[u].name}: ${Math.abs(v - now[u]) < 5e4 ? "as" : `${C(Math.abs(v - now[u]))} ${v > now[u] ? "more" : "less"} than`} in the P&L today`, cell = "r !px-2";
  return (
    <table className="fm-table table-fixed" style={{ minWidth: 244 + units.length * 81 }}>
      <thead><tr><th className="left-0" style={{ width: 244 }}>Shared by</th>{units.map((u) => <th key={u.id} className="r !whitespace-normal !px-2 align-bottom leading-tight"><UnitName name={u.name} code={u.code} below /></th>)}</tr></thead>
      <tbody>
        <tr className={TOTAL}><td className={cn(FIRST, "bg-navy-50")}>In the P&L today</td>{now.map((v, u) => <td key={units[u].id} className={cell}><Money v={v} bare /></td>)}</tr>
        {list.map((m) => {
          const on = which.every((i) => sameWay(ways[i], byDriver(m.id)));
          return (
            <tr key={m.id}>
              <td data-text={label(m.id)} className={cn(FIRST, on ? "bg-navy-50" : "bg-card")}><span className="flex items-center justify-between gap-2"><span className={cn("text-ink", on && "font-semibold")}>{label(m.id)}</span>{on ? <span className="pill pill-navy">Chosen</span> : <button type="button" className="text-[12.5px] font-semibold text-navy hover:underline" aria-label={`Use ${label(m.id)}`} onClick={() => onUse(m.id)}>Use</button>}</span></td>
              {m.cost.map((c, u) => <td key={units[u].id} className={cn(cell, "text-ink", on && "font-semibold")} style={tint(of(c), u)} title={beside(of(c), u)}><Money v={of(c)} bare /></td>)}
            </tr>
          );
        })}
        {["Lowest by", "Highest by"].map((name, i) => <tr key={name} className={i ? undefined : "border-t-2 border-navy/20"}><td className={cn(FIRST, "bg-card font-semibold text-ink")}>{name}</td>{ends.map((e, u) => <td key={units[u].id} className="!px-2 text-right align-top text-[12.5px] leading-snug text-ink-muted">{label(e[i])}</td>)}</tr>)}
      </tbody>
    </table>
  );
}
