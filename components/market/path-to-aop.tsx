"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { dayLabel } from "@/lib/dept-costs/timeline";
import { clientsOf, pathOf, type PathUnit, type Renewal } from "@/lib/path-to-aop";
import { cn } from "@/lib/utils";

const FIRST = 10;
const pct = (part: number, whole: number) => `${((part / whole) * 100).toFixed(1)}%`;
const mix = (n: number) => `color-mix(in oklab, var(--navy-3) ${n}%, rgb(var(--surface-rgb)))`;
const tab = (on: boolean) => cn("-mb-px border-b-2 px-1 pb-2.5 pt-3 text-[13px] font-semibold", on ? "border-navy text-navy" : "border-transparent text-ink-subtle hover:text-navy");

/** What the year still needs, what the renewals will bring, and the clients that decide it. */
export default function PathToAop({ units, renewals, period, end, today, scoped, team, sample }: {
  units: PathUnit[]; renewals: Renewal[]; /** "Apr 2026 to Nov 2026" */ period: string; /** "Mar 2027" */ end: string; today: string; /** One vertical. */ scoped: boolean; /** Not the company: the verticals of the person reading. */ team?: boolean; sample: boolean;
}) {
  const [unit, setUnit] = useState("");
  const [view, setView] = useState<"clients" | "verticals">("clients");
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const shown = useMemo(() => (unit ? units.filter((u) => u.id === unit) : units), [units, unit]);
  const p = useMemo(() => pathOf(shown, renewals), [shown, renewals]);
  const clients = useMemo(() => clientsOf(shown, renewals), [shown, renewals]);
  const byUnit = useMemo(() => units.map((u) => ({ ...u, path: pathOf([u], renewals) })).filter((u) => u.aop > 0).sort((a, b) => b.path.missing - a.path.missing), [units, renewals]);
  const names = useMemo(() => new Map(units.map((u) => [u.id, u.name])), [units]);
  if (p.aop <= 0 && !unit) return null;

  const chosen = clients.filter((c) => picked.has(c.key)), extra = chosen.reduce((t, c) => t + c.adds, 0);
  const outlook = p.outlook + extra, missing = Math.max(0, p.aop - outlook), whole = Math.max(p.aop, outlook, 1), over = outlook > p.aop;
  const who = unit || scoped ? shown[0]?.name : team ? "Your team" : "Edme", rows = all ? clients : clients.slice(0, FIRST), lists = !scoped && !unit;
  const parts = [
    { name: "Actual to date", v: p.actual, bg: "var(--navy-3)" }, { name: "Renewed", v: p.renewed, bg: mix(68) }, { name: "Likely renewals", v: p.likely, bg: mix(38) },
    ...(extra > 0 ? [{ name: "Selected clients", v: extra, bg: "var(--green)" }] : []),
    { name: "New business required", v: missing, bg: "" },
  ];
  const choose = (id: string) => { setUnit(id); setPicked(new Set()); setAll(false); setView("clients"); };
  const tick = (key: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(key)) n.add(key); return n; });

  return (
    <section id="path" className="mb-4 scroll-mt-20"><Card>
      <CardHeader title="Path to AOP" right={scoped ? undefined : (
        <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-card px-3 py-1.5">
          <span className="text-[12px] font-semibold text-ink-subtle">Vertical</span>
          <select value={unit} onChange={(e) => choose(e.target.value)} className="max-w-[170px] cursor-pointer bg-card text-[12.5px] font-semibold text-navy outline-none">
            <option value="">{team ? "All my verticals" : "All verticals"}</option>
            {[...units].sort((a, b) => a.name.localeCompare(b.name)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
      )} />
      <CardBody>
        {p.aop <= 0 ? <p className="text-[14px] text-ink-muted">No AOP has been entered for {who} this year.</p> : <>
          <p className="max-w-[78ch] text-[15px] text-ink">
            {p.required <= 0 ? <>{who} has already achieved its full-year AOP of <b className="font-semibold"><Money v={p.aop} /></b>.</> : <>
              {who} needs <b className="font-semibold"><Money v={p.required} /></b> more revenue by {end} to achieve its AOP of <Money v={p.aop} />.{" "}
              {missing > 0 ? <>Renewals{chosen.length > 0 && " and the selected clients"} are expected to bring <Money v={p.renewed + p.likely + extra} />, which leaves <b className="font-semibold"><Money v={missing} /></b> to come from new business.</>
                : <>Renewals{chosen.length > 0 && " and the selected clients"} are expected to cover it.</>}</>}
            {sample && <span className="text-ink-subtle"> Sample data.</span>}
          </p>

          <div className="relative mt-5" aria-hidden>
            <div className="flex h-9 gap-[2px]">
              {parts.filter((x) => x.v / whole > 0.0005).map((x) => <div key={x.name} title={x.name} className={cn("min-w-[2px] rounded-[4px] transition-[width] duration-300", !x.bg && "border border-dashed border-ink-subtle")} style={{ width: `${(x.v / whole) * 100}%`, background: x.bg || undefined }} />)}
            </div>
            {over && <i className="absolute -inset-y-1.5 w-[3px] rounded" style={{ left: `calc(${(p.aop / whole) * 100}% - 1px)`, background: "var(--target)" }} />}
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
            {parts.map((x) => (
              <div key={x.name}>
                <dt className="flex items-center gap-1.5 text-[12.5px] text-ink-muted"><i className={cn("h-2.5 w-2.5 rounded-[3px]", !x.bg && "border border-dashed border-ink-subtle")} style={{ background: x.bg || undefined }} />{x.name}</dt>
                <dd className="font-mono text-[18px] font-semibold text-ink"><Money v={x.v} /></dd>
              </div>
            ))}
            <div>
              <dt className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">{over && <i className="h-3 w-[3px] rounded" style={{ background: "var(--target)" }} />}Outlook against AOP</dt>
              <dd className="font-mono text-[18px] font-semibold text-ink" aria-live="polite">{pct(outlook, p.aop)}{extra > 0 && <span className="text-[13px] text-edgreen"> from {pct(p.outlook, p.aop)}</span>}</dd>
            </div>
          </dl>
        </>}
      </CardBody>

      <div className="flex flex-wrap items-center gap-x-5 border-b border-t border-[var(--border-2)] px-5">
        {lists ? <div role="tablist" aria-label="Path to AOP" className="flex gap-5">
          <button type="button" role="tab" aria-selected={view === "clients"} onClick={() => setView("clients")} className={tab(view === "clients")}>Clients to act on</button>
          <button type="button" role="tab" aria-selected={view === "verticals"} onClick={() => setView("verticals")} className={tab(view === "verticals")}>By vertical</button>
        </div> : <h3 className="py-3 text-[13px] font-semibold text-navy">Clients to act on</h3>}
        <span className="flex-1" />
        {chosen.length > 0 && <button type="button" onClick={() => setPicked(new Set())} className="py-2 text-[12.5px] font-semibold text-navy hover:underline">Clear {chosen.length} selected</button>}
        <Link href="/renewal-radar" className="py-2 text-[12.5px] font-semibold text-navy hover:underline">Renewal Radar</Link>
      </div>

      {lists && view === "verticals" ? (
        <div className="overflow-x-auto">
          <table className="fm-table">
            <thead><tr><th>Vertical</th><th className="r">Required by {end}</th><th className="r">Renewed</th><th className="r">Likely renewals</th><th className="r">New business required</th><th className="r">Outlook against AOP</th></tr></thead>
            <tbody>
              {byUnit.map((u) => (
                <tr key={u.id}>
                  <td><button type="button" onClick={() => choose(u.id)} className="text-left text-[13.5px] font-semibold text-ink hover:underline">{u.name}</button></td>
                  <td className="r"><Money v={u.path.required} /></td><td className="r"><Money v={u.path.renewed} /></td><td className="r"><Money v={u.path.likely} /></td>
                  <td className="r font-semibold">{u.path.missing > 0 ? <Money v={u.path.missing} /> : "None"}</td>
                  <td className={cn("r font-semibold", u.path.missing > 0 ? "text-edred" : "text-edgreen")}>{pct(u.path.outlook, u.aop)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : clients.length === 0 ? <p className="px-5 py-6 text-[13.5px] text-ink-muted">No open renewals are due by {end}.</p> : (
        <>
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead><tr><th><span className="sr-only">Select</span></th><th>Client</th>{lists && <th>Vertical</th>}<th>First expiry</th><th className="r">Brokerage</th><th className="r">Chance of renewal</th><th className="r">Adds if renewed</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.key} className={cn(picked.has(c.key) && "bg-navy/[0.07]")}>
                    <td className="w-10"><input type="checkbox" id={`path-${c.key}`} checked={picked.has(c.key)} onChange={() => tick(c.key)} aria-label={`Count ${c.client} as renewed`} className="h-4 w-4 cursor-pointer accent-navy" /></td>
                    <td><label htmlFor={`path-${c.key}`} className="cursor-pointer font-semibold text-ink">{c.client}</label>{c.policies > 1 && <span className="block text-[12px] text-ink-subtle">{c.policies} policies</span>}</td>
                    {lists && <td>{names.get(c.unit)}</td>}
                    <td className="whitespace-nowrap">{dayLabel(c.expiry)}{c.expiry < today && <span className="block text-[12px] font-semibold text-edred">Expired, still open</span>}</td>
                    <td className="r"><Money v={c.amount} /></td>
                    <td className={cn("r font-semibold", c.chance < 0.55 ? "text-edred" : c.chance < 0.75 ? "text-gold" : "text-edgreen")}>{(c.chance * 100).toFixed(0)}%</td>
                    <td className="r font-semibold"><Money v={c.adds} plus /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {clients.length > FIRST && <button type="button" onClick={() => setAll(!all)} className="px-5 py-2.5 text-[12.5px] font-semibold text-navy hover:underline">{all ? `Show the first ${FIRST}` : `Show all ${clients.length} clients`}</button>}
        </>
      )}
      <p className="border-t border-[var(--border-2)] px-5 py-2.5 text-[12.5px] text-ink-subtle">Actual is {period}. Each later renewal counts in full if renewed, or at its chance of renewal while open. {p.lost > 0 && <>Lost renewals of <Money v={p.lost} /> are not counted. </>}{lists && view === "verticals" ? byUnit.reduce((t, u) => t + u.path.missing, 0) - p.missing > 1 && "For all verticals together, new business required is lower than the sum of this list, because a surplus in one vertical offsets a shortfall in another." : "Select clients to see the effect of retaining them."}</p>
    </Card></section>
  );
}
