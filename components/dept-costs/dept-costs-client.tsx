"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { DEPARTMENTS, headOf, isHidden, totals, type Actor, type DeptId, type Sheet, type Status, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import CostSheet from "@/components/dept-costs/cost-sheet";

type YearKey = "last" | "current" | "next";
export const statusOf = (s: Status, d: DeptId): { label: string; pill: string } => ({
  draft: { label: "Not submitted", pill: "pill-navy" },
  submitted: { label: `With ${headOf(d)} for approval`, pill: "pill-gold" },
  hod_approved: { label: "With CFO for approval", pill: "pill-gold" },
  returned: { label: "Sent back", pill: "pill-red" },
  approved: { label: "Approved and frozen", pill: "pill-green" },
}[s]);

export default function DeptCostsClient({ actor, years, lines, sheets, verticals }: {
  actor: Actor; years: Record<YearKey, string>; lines: StoredLine[]; sheets: Sheet[]; verticals: Vertical[];
}) {
  const router = useRouter();
  const [year, setYear] = useState<YearKey>("current");
  const [dept, setDept] = useState<DeptId | null>(actor.department);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const leave = (go: () => void) => {
    if (dirty && !confirm("You have changes that are not saved. Leave without saving?")) return;
    setDirty(false); setMsg(null); go();
  };
  const of = (d: DeptId | null, y: YearKey) => lines.filter((l) => l.fiscal_year === years[y] && (!d || l.department === d));
  const sheetOf = (d: DeptId, y: YearKey) => sheets.find((s) => s.department === d && s.fiscal_year === years[y]);
  // The step this person decides: a department's head first, then the CFO.
  const mine: Status = actor.kind === "hod" ? "submitted" : "hod_approved";
  const waiting = (y: YearKey) => sheets.filter((s) => s.fiscal_year === years[y] && s.status === mine).length;
  const depts = DEPARTMENTS.filter((d) => !actor.departments.length || actor.departments.includes(d.id));
  const canUpload = actor.kind === "cfo" || actor.kind === "finance";

  async function upload(f?: File) {
    if (!f) return;
    setBusy(true); setMsg(null);
    try {
      const fd = new FormData(); fd.append("file", f);
      const r = await fetch("/api/dept-costs/upload", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      setMsg(r.ok && j.ok ? { ok: true, text: `${j.lines} expense lines uploaded for ${j.departments.join(", ")}.` } : { ok: false, text: j.error || "The upload did not go through. Try again." });
      if (r.ok && j.ok) router.refresh();
    } catch { setMsg({ ok: false, text: "The upload did not go through. Check your connection and try again." }); }
    finally { setBusy(false); if (file.current) file.current.value = ""; }
  }

  const tabs: { id: YearKey; label: string; sub: string }[] = [
    { id: "last", label: "Last Year", sub: years.last },
    { id: "current", label: "Current Year", sub: `${years.current} · goes to MIS` },
    { id: "next", label: "Next Year", sub: `${years.next} · goes to AOP` },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-stretch gap-3 flex-wrap">
        <div className="inline-flex rounded-xl border border-[var(--border)] bg-card p-1" role="tablist" aria-label="Year">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={year === t.id} onClick={() => year !== t.id && leave(() => setYear(t.id))}
              className={cn("px-4 py-2 rounded-lg text-left transition", year === t.id ? "bg-navy text-white" : "text-ink-muted hover:text-navy")}>
              <span className="block text-[13.5px] font-bold">{t.label}{t.id !== "last" && waiting(t.id) > 0 && actor.kind !== "dept" && <span className="ml-2 pill pill-gold">{waiting(t.id)} to approve</span>}</span>
              <span className={cn("block text-[11.5px]", year === t.id ? "text-white/75" : "text-ink-subtle")}>{t.sub}</span>
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <a href={`/api/export/dept-costs-xlsx?year=${year}${dept ? `&dept=${dept}` : ""}`} download className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-card text-[12.5px] font-semibold text-ink-muted hover:text-navy">
            {year === "last" && canUpload ? "Download template" : "Download Excel"}
          </a>
          {year === "last" && canUpload && (
            <>
              <button disabled={busy} onClick={() => file.current?.click()} className="px-3.5 py-2 rounded-lg bg-navy text-white text-[12.5px] font-semibold disabled:opacity-50">{busy ? "Uploading…" : "Upload last year's expenses"}</button>
              <input ref={file} type="file" accept=".xlsx" hidden onChange={(e) => upload(e.target.files?.[0])} />
            </>
          )}
        </div>
      </div>

      {depts.length > 1 && (
        <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]">
          {[{ id: null, label: "All departments" }, ...depts].map((d) => (
            <button key={d.id ?? "all"} aria-pressed={dept === d.id} onClick={() => dept !== d.id && leave(() => setDept(d.id as DeptId | null))}
              className={cn("whitespace-nowrap px-4 py-2.5 text-[13px] font-semibold border-b-2 -mb-px transition", dept === d.id ? "border-navy text-navy" : "border-transparent text-ink-subtle hover:text-navy")}>
              {d.label}
            </button>
          ))}
        </div>
      )}

      {msg && <Notice ok={msg.ok}>{msg.text}</Notice>}

      {!dept ? (
        <Overview actor={actor} depts={depts} mine={mine} year={year} years={years} of={of} sheetOf={sheetOf} verticals={verticals} open={(d) => leave(() => setDept(d))} />
      ) : (
        <CostSheet
          key={`${dept}-${year}-${sheetOf(dept, year)?.status ?? "new"}-${year === "last" ? of(dept, "last").length : 0}`}
          actor={actor} department={dept} fy={years[year]} history={year === "last"}
          sheet={sheetOf(dept, year)} lines={of(dept, year)} previous={year === "last" ? [] : of(dept, year === "next" ? "current" : "last")}
          previousLabel={year === "next" ? years.current : years.last} verticals={verticals} onDirty={setDirty}
        />
      )}
    </div>
  );
}

export function Notice({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <div role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-medium", ok ? "border-edgreen/40 bg-edgreen/[0.07] text-edgreen" : "border-edred/40 bg-edred/[0.07] text-edred")}>{children}</div>;
}

/** Every department this person looks after, and (for Finance and the CFO) where the money lands. */
function Overview({ actor, depts, mine, year, years, of, sheetOf, verticals, open }: {
  actor: Actor; depts: readonly (typeof DEPARTMENTS)[number][]; mine: Status; year: YearKey; years: Record<YearKey, string>; of: (d: DeptId | null, y: YearKey) => StoredLine[];
  sheetOf: (d: DeptId, y: YearKey) => Sheet | undefined; verticals: Vertical[]; open: (d: DeptId) => void;
}) {
  const cur = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, cur);
  const prevKey: YearKey = year === "next" ? "current" : "last";
  const all = totals(of(null, year));
  const prev = totals(of(null, prevKey)).total;

  // Finance and the CFO total only what heads have approved, so say what is left out.
  const pending = year === "last" ? 0 : depts.filter((d) => { const x = sheetOf(d.id, year); return x && isHidden(actor, d.id, x.status); }).length;

  // A cost is shown landing on a vertical once the department's head approves it.
  const flow = useMemo(() => {
    const live = of(null, year).filter((l) => year === "last" || ["hod_approved", "approved"].includes(sheetOf(l.department, year)?.status ?? "draft"));
    const approved = totals(live.filter((l) => year === "last" || sheetOf(l.department, year)?.status === "approved"));
    const waiting = totals(live.filter((l) => year !== "last" && sheetOf(l.department, year)?.status === "hod_approved"));
    const rows = verticals.map((v) => ({ name: v.name, approved: approved.byVertical[v.id] ?? 0, waiting: waiting.byVertical[v.id] ?? 0 })).filter((r) => r.approved + r.waiting > 0).sort((a, b) => b.approved + b.waiting - a.approved - a.waiting);
    return { rows, common: { approved: approved.common, waiting: waiting.common } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, of, sheetOf, verticals]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: `Total cost · ${years[year]}`, value: C(all.total), sub: year === "last" ? "Uploaded actuals" : pending > 0 ? `Not counting ${pending} department${pending === 1 ? "" : "s"} not yet approved by the head` : prev > 0 ? `${years[prevKey]}: ${C(prev)}` : `${years[prevKey]} has no costs yet` },
          { label: "Common cost", value: C(all.common), sub: "Shared through the Allocation Rules" },
          { label: "Specific verticals", value: C(all.vertical), sub: "Charged straight to the vertical" },
        ].map((k) => (
          <Card key={k.label}><CardBody className="py-4">
            <div className="text-[12px] font-semibold text-ink-subtle">{k.label}</div>
            <div className="mt-1.5 font-mono text-[24px] font-bold text-navy tabular">{k.value}</div>
            <div className="mt-1 text-[12px] text-ink-subtle">{k.sub}</div>
          </CardBody></Card>
        ))}
      </div>

      <Card><CardBody className="p-0 overflow-x-auto">
        <table className="fm-table">
          <thead><tr>
            <th>Department</th>{year !== "last" && <th>Status</th>}<th className="r">Cost lines</th>{year !== "last" && <th className="r">{years[prevKey]}</th>}
            <th className="r">{years[year]}</th><th className="r">Common</th><th className="r">Specific verticals</th><th />
          </tr></thead>
          <tbody>
            {depts.map((d) => {
              const ls = of(d.id, year), t = totals(ls), s = sheetOf(d.id, year), st = statusOf(s?.status ?? "draft", d.id);
              const act = year !== "last" && s?.status === mine, hide = year !== "last" && !!s && isHidden(actor, d.id, s.status);
              return (
                <tr key={d.id}>
                  <td className="text-[13px] font-semibold text-ink"><span className="mr-2">{d.icon}</span>{d.label}</td>
                  {year !== "last" && <td><span className={cn("pill", st.pill)}>{ls.length || s ? st.label : "Not started"}</span>{s?.status === "submitted" && <div className="mt-1 text-[11.5px] text-ink-subtle">Submitted by {s.submitted_by_name}, {when(s.submitted_at)}</div>}{s?.status === "hod_approved" && <div className="mt-1 text-[11.5px] text-ink-subtle">{s.hod_at ? `${headOf(d.id)} approved: ${s.hod_by_name}, ${when(s.hod_at)}` : `Submitted by ${s.submitted_by_name}, ${when(s.submitted_at)}`}</div>}</td>}
                  <td className="r">{hide ? "—" : ls.length}</td>
                  {year !== "last" && <td className="r text-ink-subtle">{C(totals(of(d.id, prevKey)).total)}</td>}
                  {hide ? <td colSpan={3} className="r text-[12px] text-ink-subtle">Shown once the {headOf(d.id) ?? "department"} {headOf(d.id) ? "approves" : "submits"}</td> : <><td className="r font-bold text-navy">{C(t.total)}</td><td className="r">{C(t.common)}</td><td className="r">{C(t.vertical)}</td></>}
                  <td className="text-right"><button onClick={() => open(d.id)} className={cn("px-3 py-1.5 rounded-lg text-[12px] font-semibold", act ? "bg-navy text-white" : "text-navy hover:underline")}>{act ? "Review" : "Open"}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardBody></Card>

      {actor.kind !== "hod" && <Card><CardBody className="p-0 overflow-x-auto">
        <div className="px-5 py-3.5">
          <h3 className="font-serif text-[16px] font-bold text-navy">Where the cost goes</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-subtle">{year === "last" ? "As recorded in the uploaded file." : "Fills in once a department's head approves. The P&L uses a cost once the CFO approves it."}</p>
        </div>
        <table className="fm-table">
          <thead><tr><th>Charged to</th>{year !== "last" && <th className="r">Waiting for CFO</th>}<th className="r">{year === "last" ? years.last : "Approved, in P&L"}</th></tr></thead>
          <tbody>
            {flow.rows.map((r) => <tr key={r.name}><td className="text-[13px] text-ink">{r.name}</td>{year !== "last" && <td className="r text-gold">{C(r.waiting)}</td>}<td className="r font-bold text-navy">{C(r.approved)}</td></tr>)}
            <tr><td className="text-[13px] font-semibold text-ink">Common Cost, through Allocation Rules</td>{year !== "last" && <td className="r text-gold">{C(flow.common.waiting)}</td>}<td className="r font-bold text-navy">{C(flow.common.approved)}</td></tr>
          </tbody>
        </table>
      </CardBody></Card>}
    </div>
  );
}

export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");
