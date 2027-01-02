"use client";

import { useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { field, Increase } from "@/components/dept-costs/cost-sheet";
import { expenseAmounts, formatCurrencyLakhs, unitOf as unitName, useCurrency } from "@/lib/currency";
import { ALLOCATED_LABEL, DEPARTMENTS, deptLabel, type DeptId, type Vertical } from "@/lib/dept-costs/model";
import { headings, sumYear, type Sums, type YearRow } from "@/lib/dept-costs/one-sheet";
import { cn } from "@/lib/utils";

type Item = { id: string; name: React.ReactNode; /** Cells between the name and the amounts. */ more?: React.ReactNode[]; s: Sums };

/** The AOP of a year that has begun, with the actual to date and what the year comes to. Nothing is entered here. For Finance, the CFO
 *  and the Owner. */
export default function YearSheet({ fy, department, by, verticals, open }: { fy: string; department: DeptId | null; by: Map<DeptId, YearRow[]>; verticals: Vertical[]; open: (d: DeptId) => void }) {
  const cur = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, cur), { num } = expenseAmounts(cur), [find, setFind] = useState("");
  const all = DEPARTMENTS.flatMap((d) => by.get(d.id) ?? []), rows = department ? by.get(department) ?? [] : all;
  const last = all.reduce((t, r) => r.months.reduce((x, c, i) => (c?.amount ? Math.max(x, i + 1) : x), t), 0), h = headings(fy, "", last);
  const names = new Map(verticals.map((v) => [v.id, v.name])), to = (r: YearRow) => (r.allocation !== "vertical" ? ALLOCATED_LABEL[r.allocation] : names.get(r.business_unit_id ?? "") ?? "Not assigned to a vertical");
  const heads = { h, last }, note = last < 12 ? `${h.rest}: the department's own figure where entered, otherwise ${last ? `estimated at each line's average monthly actual, ${h.notes.ytd}` : "the AOP until an actual is recorded"}. ` : "";

  if (department) {
    const q = find.trim().toLowerCase(), shown = rows.filter((r) => !q || [r.vendor_name, r.before, r.expense_head, r.remarks].some((x) => x?.toLowerCase().includes(q)));
    return (
      <Card><CardBody className="p-0">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3.5">
          <div className="min-w-[240px] flex-1">
            <h3 className="font-serif text-[18px] font-semibold text-ink">{deptLabel(department)} · AOP {fy}</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-subtle">{note}Amounts in {unitName(cur)}.</p>
          </div>
          {rows.length > 12 && <input type="search" aria-label="Find a line" placeholder="Find a vendor or expense" value={find} onChange={(e) => setFind(e.target.value)} className={cn(field, "max-w-[280px] py-1.5")} />}
          <span className="text-[12.5px] text-ink-subtle">{q ? `${shown.length} of ${rows.length} lines` : `${rows.length} lines`}</span>
        </div>
        {!rows.length ? <p className="border-t border-[var(--border)] px-5 py-6 text-[13px] text-ink-muted">No AOP is recorded for {fy}.</p> : (
          <Table {...heads} tall head="Vendor and Expenses Head" more={["Charged To", "Nature of Expenses"]} show={num} total={{ name: q ? "Total, all lines" : "Total", s: sumYear(rows) }} items={shown.map((r) => ({
            id: r.key, s: { ...r, aop: r.aop ?? 0 }, more: [to(r), r.remarks],
            name: <><span className="block text-[13px] font-semibold leading-snug text-ink">{r.vendor_name}</span><span className="block text-[12.5px] leading-snug text-ink-subtle">{r.expense_head}{r.added ? ` · Added in ${fy}` : r.before ? ` · Planned as ${r.before}` : ""}</span></>,
          }))} />
        )}
      </CardBody></Card>
    );
  }

  const groups = [...new Set(all.map(to))].map((name) => { const own = all.filter((r) => to(r) === name); return { name, shared: own[0].allocation !== "vertical", s: sumYear(own) }; }).filter((g) => g.s.aop + g.s.ytd > 0).sort((a, b) => Number(a.shared) - Number(b.shared) || b.s.total - a.s.total);
  return (
    <div className="space-y-4">
      <Card><CardBody className="p-0">
        <div className="px-5 py-3.5">
          <h3 className="font-serif text-[18px] font-semibold text-ink">AOP {fy} by department</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-subtle">{note}Select a department to see its lines.</p>
        </div>
        {!all.length ? <p className="border-t border-[var(--border)] px-5 py-6 text-[13px] text-ink-muted">No AOP is recorded for {fy}. Import it from Excel.</p>
          : <Table {...heads} head="Department" show={C} total={{ name: "Total", s: sumYear(all) }} items={DEPARTMENTS.filter((d) => by.get(d.id)?.length).map((d) => ({ id: d.id, s: sumYear(by.get(d.id)!), name: <button type="button" onClick={() => open(d.id)} className="text-left text-[13px] font-semibold text-navy hover:underline">{d.label}</button> }))} />}
      </CardBody></Card>
      {groups.length > 0 && (
        <Card><CardBody className="p-0">
          <div className="px-5 py-3.5">
            <h3 className="font-serif text-[18px] font-semibold text-ink">AOP {fy} by vertical</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-subtle">Direct cost goes to the vertical it is charged to. Mid Office and Support cost is shared between the verticals by the Allocation Rules.</p>
          </div>
          <Table {...heads} head="Charged To" show={C} total={{ name: "Total", s: sumYear(all) }} items={groups.map((g) => ({ id: g.name, s: g.s, name: <span className="text-[13px] text-ink">{g.name}{g.shared && <span className="block text-[12px] text-ink-subtle">Shared by the Allocation Rules</span>}</span> }))} />
        </CardBody></Card>
      )}
    </div>
  );
}

function Table({ h, last, head, more = [], show, items, total, tall }: { h: ReturnType<typeof headings>; last: number; head: string; more?: string[]; show: (v: number) => string; items: Item[]; total: { name: string; s: Sums }; /** Scrolls in its own frame. */ tall?: boolean }) {
  const cells = (s: Sums) => (
    <>
      <td className="r aop text-ink">{show(s.aop)}</td><td className="r text-ink-muted">{show(s.ytd)}</td>{last < 12 && <td className="r text-ink-subtle">{show(s.rest)}</td>}
      <td className="r full font-semibold text-ink">{show(s.total)}</td><td className="r"><Increase now={s.total} was={s.aop} show={show} fresh={!s.aop} /></td>
    </>
  );
  return (
    <div className={cn("overflow-auto border-t border-[var(--border)]", tall && "max-h-[72vh]")}>
      <table className="fm-table fm-sheet [&_td.r]:whitespace-nowrap">
        <thead><tr><th className="pin min-w-[150px] sm:min-w-[220px]">{head}</th>{more.map((x) => <th key={x} style={{ minWidth: 150 }}>{x}</th>)}<th className="r aop">{h.aop}</th><th className="r">{h.ytd}</th>{last < 12 && <th className="r">{h.rest}</th>}<th className="r full">{h.total}</th><th className="r" title={`${h.total} less ${h.aop}`}>Against AOP</th></tr></thead>
        <tbody>{items.map((r) => <tr key={r.id}><td className="pin">{r.name}</td>{more.map((x, i) => <td key={x} className="text-[12.5px] text-ink-muted">{r.more?.[i]}</td>)}{cells(r.s)}</tr>)}</tbody>
        <tfoot><tr><td className="pin text-[13px] text-ink">{total.name}</td>{more.map((x) => <td key={x} />)}{cells(total.s)}</tr></tfoot>
      </table>
    </div>
  );
}
