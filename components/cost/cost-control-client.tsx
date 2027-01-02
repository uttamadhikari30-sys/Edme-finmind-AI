"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardBody } from "@/components/ui/card";
import Choice, { pickCard } from "@/components/ui/choice";
import Money from "@/components/ui/money";
import { Figure } from "@/components/ui/stat";
import MonthTable, { openable } from "@/components/cost/month-table";
import { DEPARTMENTS, DEPT_COST_TITLE, monthsLabel as monthList } from "@/lib/dept-costs/model";
import { aopYears, bothRows, companyCost, CONTROL, controlRows, COST_HEADS, departmentRows, expenseRows, monthsIn, NON_PAYROLL, notFrozen, paySource, payRows, SHARED, sharing, total, type ControlCat, type CostCat, type MonthRow, type OpenPay } from "@/lib/pl/cost-control";
import { PAYROLL_COST } from "@/lib/pl/month-cost";
import { ALL_MONTHS, getHeadValues, hasPay, monthsLabel, planIsEstimate, type CostOverride, type Dataset } from "@/lib/pl/head-data";
import type { CostConfig } from "@/lib/pl/cost-config";
import type { DeptHead } from "@/lib/pl/dept-cost";
import { cn } from "@/lib/utils";

type BU = { id: string; code: string; name: string };
type By = "vertical" | "line" | "head";
const link = "font-semibold text-navy hover:underline";
const button = "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy/20 bg-card text-[12px] font-semibold text-ink-muted hover:text-navy disabled:opacity-50";
const SOURCES = ["admin", "payroll"] as const;

/**
 * Cost Control: one sheet for the AOP and one for the actual MIS, both by month and by vertical. Its figures flow in from two
 * pages, Department wise (Non Payroll Cost) and Payroll Cost; nothing is entered here. The last card leads from them to the P&L.
 */
export default function CostControlClient({ bus, cost: live, heads, incomplete, open: entered, payroll = false }: {
  bus: BU[]; cost: CostConfig; /** May open Payroll Cost. */ payroll?: boolean; /** Payroll entered and not frozen yet, for who may see it. */ open: OpenPay;
  /** The department sheets by expense head, for a reader who may see them, and the months a department still owes. */ heads: DeptHead[]; incomplete: number[];
}) {
  const [side, setSide] = useState<"aop" | "mis">("aop"), [ahead, setAhead] = useState(false), [cat, setCat] = useState<ControlCat>("all"), [by, setBy] = useState<By>("vertical"), [open, setOpen] = useState<Set<string>>(new Set());
  const years = aopYears(live), aop = years[ahead ? years.length - 1 : 0], actual = side === "mis";
  const dataset: Dataset = actual ? "mis_actual" : aop.dataset, fy = actual ? live.books?.fy ?? "" : aop.fy, name = `${actual ? "Actual MIS" : "AOP"} ${fy}`;

  const sheets = useMemo(() => Object.fromEntries(CONTROL.map(({ key }) => [key, controlRows(dataset, key, bus, live, entered)])) as Record<ControlCat, MonthRow[]>, [dataset, bus, live, entered]);
  const company: MonthRow | undefined = sheets[cat][0], label = CONTROL.find((c) => c.key === cat)!.label;
  const ways: { id: By; label: string }[] = [
    { id: "vertical", label: "By Vertical" },
    ...(cat === "all" ? [{ id: "line" as const, label: "By Cost Type" }] : cat === "payroll" ? [{ id: "line" as const, label: "Fixed and Variable" }] : heads.length ? [{ id: "line" as const, label: "By Department" }, { id: "head" as const, label: "By Expense Head" }] : []),
  ], way = ways.some((w) => w.id === by) ? by : "vertical";
  const rows = useMemo(() => {
    if (way === "vertical") return (cat === "all" ? bothRows(dataset, bus, live, entered) : sheets[cat]).slice(1);
    const departments = () => departmentRows(dataset, heads, bus, live), pay = () => payRows(dataset, bus, live, entered);
    if (cat === "payroll") return pay();
    if (cat === "admin") return way === "head" ? expenseRows(departments()) : departments();
    return SOURCES.flatMap((c) => { const [all] = sheets[c]; return all ? [{ ...all, key: `cost-${c}`, name: c === "admin" ? NON_PAYROLL : PAYROLL_COST, rows: c === "payroll" ? pay() : heads.length ? departments() : all.rows }] : []; });
  }, [way, cat, sheets, dataset, heads, bus, live, entered]);

  const months = company ? monthsIn(company) : [], sum = company ? total(company) : 0, done = live.books?.done ?? 0, list = (m: number[]) => monthList(fy, m.map((x) => x + 1));
  const [sheet, pay] = [sheets.admin[0], sheets.payroll[0]], waiting = actual ? notFrozen(sheet, live) : [], from = (s: string) => (actual && pay ? monthsIn(pay).filter((m) => paySource(m, live, entered) === s) : []);
  const typed = from("entered"), booked = from("ledger"), missing = actual ? ALL_MONTHS.filter((m) => m < done && (!sheet || sheet.months[m] === null)) : [];
  // What to know about a month, under its name.
  const notes = ALL_MONTHS.map((m) => {
    const d = waiting.includes(m) ? (incomplete.includes(m) ? "not complete" : "not frozen") : undefined, p = typed.includes(m) ? "not frozen" : booked.includes(m) ? "ledger" : undefined;
    if (!actual || cat !== "all") return cat === "admin" ? d : p;
    const has = [sheet?.months[m] != null, pay?.months[m] != null];
    return has[0] === has[1] ? d ?? (p && "not frozen") : has[1] ? "payroll only" : "no payroll";
  });
  const planned = (c: (typeof SOURCES)[number]) => (actual && sheets[c][0] ? companyCost("mis_aop", c, monthsIn(sheets[c][0]), live) : 0);
  const approved = DEPARTMENTS.filter((d) => heads.some((h) => h.department === d.id && (dataset === "aop_plan" ? h.next : h.aop) > 0)).length;
  const say = (...parts: [number[], string][]) => parts.filter(([m]) => m.length).map(([m, what]) => `${list(m)} ${what}`).join(". ");
  const status: Record<ControlCat, string> = {
    admin: actual ? say([sheet ? monthsIn(sheet).filter((m) => !waiting.includes(m)) : [], "frozen"], [waiting, "not frozen yet"], [missing, "not entered yet"]) || "No month is entered yet" : sheet ? (approved ? `${approved} of ${DEPARTMENTS.length} departments, approved by the CFO` : "Approved by the CFO") : "No department is approved yet",
    payroll: actual ? say([from("frozen"), "frozen"], [typed, "not frozen yet"], [booked, "as in the ledger, until it is entered"]) || "No month is entered yet" : !pay ? "Not entered yet" : dataset === "aop_plan" ? "Present team, and new joiners of AOP Builder" : hasPay(dataset, live) ? "As entered" : `As in the ${fy} AOP in MIS`,
    all: actual ? "To date, as entered" : `Year ${fy}`,
  };
  const every = openable(rows), allOpen = every.length > 0 && every.every((k) => open.has(k));
  const toggle = (key: string) => setOpen((s) => { const n = new Set(s); if (!n.delete(key)) n.add(key); return n; });
  const at = `?view=${actual ? "actual" : "aop"}&year=${fy.slice(3, 7)}`, page = { admin: heads.length ? <Link href={`/department-costs${at}`} className={link}>{DEPT_COST_TITLE}</Link> : DEPT_COST_TITLE, payroll: payroll ? <Link href={`/salary-costs${at}`} className={link}>{PAYROLL_COST}</Link> : PAYROLL_COST };
  const how = [...new Set((cat === "all" ? [...SOURCES] : [cat]).map((c) => { const [mid, support] = (["mid", "support"] as const).map((b) => SHARED[sharing(dataset, c, b, live)]); return mid === support ? `Mid Office and Support cost are ${mid}` : `Mid Office cost is ${mid} and Support cost is ${support}`; }))];

  const tile = (c: ControlCat) => {
    const one = sheets[c][0], v = one ? total(one) : 0, plan = c === "all" ? planned("admin") + planned("payroll") : planned(c);
    return (
      <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={cn(pickCard(cat === c), "min-w-0 flex-1 bg-card")}>
        <span className={cn("text-[14px] font-semibold", cat === c ? "text-navy" : "text-ink-muted")}>{CONTROL.find((x) => x.key === c)!.label}</span>
        <span className="mt-1 font-mono text-[24px] font-semibold leading-tight text-ink">{one ? <Money v={v} /> : "—"}</span>
        {plan >= 1 && <span className="mt-1 text-[13px] text-ink-muted">AOP for these months <Money v={plan} />, <b className={cn("font-semibold", v > plan ? "text-edred" : "text-edgreen")}>{Math.abs((v / plan - 1) * 100).toFixed(1)}% {v > plan ? "above" : "below"}</b></span>}
        <span className="mt-1 text-[12.5px] leading-snug text-ink-subtle">{status[c]}</span>
      </button>
    );
  };
  const sign = (s: string) => <span aria-hidden className="hidden self-center font-serif text-[24px] text-ink-subtle lg:block">{s}</span>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <Choice big label="Sheet" value={side} options={[{ id: "aop", label: "AOP" }, { id: "mis", label: "Actual MIS" }]} onChange={(v) => setSide(v)} />
        {!actual && years.length > 1 && <Choice label="AOP year" value={aop.fy} options={years.map((y) => ({ id: y.fy, label: y.fy }))} onChange={(v) => setAhead(v !== years[0].fy)} />}
        <div className="flex-1" />
        <a href={`/api/export/cost-control-xlsx${ahead && years.length > 1 ? "?aop=next" : ""}`} download title="AOP and Actual MIS by month, with a sheet for each vertical"
          className={button}>
          Excel
        </a>
      </div>

      {/* The two sources and what they come to; each one opens its own sheet below. */}
      <div role="group" aria-label="Cost" className="flex flex-col gap-3 lg:flex-row">{tile("admin")}{sign("+")}{tile("payroll")}{sign("=")}{tile("all")}</div>

      <Card>
        <CardBody className="p-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
            <div className="min-w-[260px] flex-1">
              <h3 className="font-serif text-[17px] font-semibold text-ink">{label} month on month, {name}</h3>
              <p className="mt-0.5 text-[12.5px] text-ink-subtle">From {cat === "all" ? <>{page.admin} and {page.payroll}</> : page[cat]}.{actual ? " A month reaches the P&L once Finance has frozen it." : cat === "payroll" ? "" : " Non payroll cost is spread evenly over the year."}</p>
            </div>
            {company && every.length > 0 && <button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set([...open, ...every]))} className={cn("text-[12.5px]", link)}>{allOpen ? "Close all" : "Open all"}</button>}
            {company && ways.length > 1 && <Choice label="Rows" value={way} options={ways} onChange={(v) => setBy(v)} />}
          </div>
          {company ? <>
            <div className="grid grid-cols-3 gap-x-4 border-t border-[var(--border)] px-5 py-3 sm:gap-x-6">
              {["Direct", "Mid Office", "Support"].map((part, i) => { const v = total(company.rows![i]); return <Figure key={part} label={part} value={<Money v={v} />} sub={`${sum > 0 ? ((v / sum) * 100).toFixed(1) : "0.0"}% of ${label.toLowerCase()}`} />; })}
            </div>
            <MonthTable first={way === "vertical" ? "Vertical" : way === "head" ? "Expense Head" : cat === "admin" ? "Department" : "Cost"} sum={company} rows={rows} totalLabel={actual ? monthsLabel(live, months) : `Total ${fy}`}
              tone={actual ? "full" : years.length > 1 && ahead ? "plan" : "aop"} notes={notes} open={open} onToggle={toggle} />
          </> : (
            <p className="border-t border-[var(--border)] px-5 py-6 text-[13px] text-ink-muted">
              {cat === "payroll" ? <>No payroll has been entered for {name} yet. It is shown here once it is entered on {page.payroll}.</> : cat === "admin" ? <>{actual ? `No month of ${fy} has been entered yet. The cost is shown here once Finance enters it on ` : `No department cost has been approved for the ${fy} AOP yet. It is shown here once the CFO approves a sheet on `}{page.admin}.</> : <>Nothing has been entered for {name} yet. Its cost comes from {page.admin} and {page.payroll}.</>}
            </p>
          )}
        </CardBody>
      </Card>

      <ToThePL dataset={dataset} fy={fy} sheet={sheet} pay={pay} cost={live} />

      {company && <p className="px-2 text-[12.5px] text-ink-subtle">
        Direct cost is with the vertical that incurs it. {how.length > 1 ? `${NON_PAYROLL}: ${how[0]}. ${PAYROLL_COST}: ${how[1]}` : how[0]}, see <Link href="/rule-engine/allocation" className={link}>Allocation Rules</Link>.
      </p>}
    </div>
  );
}

/** From the two pages to the cost of the P&L, over the months the P&L has. */
function ToThePL({ dataset, fy, sheet, pay, cost }: { dataset: Dataset; fy: string; sheet?: MonthRow; pay?: MonthRow; cost: CostOverride }) {
  const actual = dataset === "mis_actual", done = cost.books?.done ?? 0, months = ALL_MONTHS.filter((m) => !actual || m < done);
  if (!months.length) return null;
  const pl = getHeadValues(dataset, months, cost), inPL = (c: CostCat) => COST_HEADS.reduce((t, h) => (h.cat === c ? t + (pl[h.code] ?? 0) : t), 0), on = (r?: MonthRow) => months.reduce((t, m) => t + (r?.months[m] ?? 0), 0);
  const a = on(sheet), p = on(pay), travel = inPL("travel"), other = inPL("admin") - a, rest = inPL("payroll") - p, whole = a + p + travel + other + rest, fees = pl.FEES ?? 0, plan = dataset === "aop_plan", estimated = plan && planIsEstimate(cost);
  if (Math.abs(whole) < 1) return null;
  const ledger = "The P&L has the ledger's cost in the months that Finance has not frozen";
  const rows: [string, string, number][] = ([
    [NON_PAYROLL, `As on ${DEPT_COST_TITLE}`, a],
    [PAYROLL_COST, `As on ${PAYROLL_COST}`, p],
    [other < 0 ? "Non payroll cost not in the P&L" : "Other non payroll cost in the P&L", actual ? ledger : plan ? `Direct cost from AOP Builder${estimated ? ", and an estimate for what is not entered" : ""}` : `In the ${fy} AOP in MIS and not on a department sheet`, other],
    [rest < 0 ? "Payroll not in the P&L" : "Other payroll in the P&L", actual ? ledger : estimated ? "Estimate, until payroll is entered" : "New hiring and what is not entered", rest],
    ["Travel", actual ? "Posted to the ledger" : plan ? "Direct cost from AOP Builder, and the estimate" : `In the ${fy} AOP in MIS`, travel],
  ] as [string, string, number][]).filter(([, , v], i) => i < 2 || Math.abs(v) >= 1);
  return (
    <Card>
      <CardBody className="p-0">
        <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <h3 className="flex-1 font-serif text-[17px] font-semibold text-ink">From here to the P&amp;L, {actual ? monthsLabel(cost, months) : fy}</h3>
          <Link href="/pl" className={cn("text-[12.5px]", link)}>Open P&amp;L Statement</Link>
        </div>
        <div className="overflow-x-auto border-t border-[var(--border)]">
          <table className="fm-table">
            <tbody>
              {rows.map(([label, why, v]) => <tr key={label}><td className="!pl-5 font-semibold text-ink">{label}</td><td className="text-ink-muted">{why}</td><td className="r !pr-5 font-mono font-semibold"><Money v={v} /></td></tr>)}
              <tr className="total font-semibold text-navy"><td className="!pl-5">Cost in the P&amp;L</td><td /><td className="r !pr-5 font-mono"><Money v={whole} /></td></tr>
            </tbody>
          </table>
        </div>
        {fees >= 1 && <p className="px-5 py-3 text-[12.5px] text-ink-subtle">Distribution fees of <Money v={fees} /> are taken from revenue in the P&amp;L, so they are not part of this cost.</p>}
      </CardBody>
    </Card>
  );
}
