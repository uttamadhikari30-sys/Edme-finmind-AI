"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import ExportButtons from "@/components/ui/export-buttons";
import Pick from "@/components/ui/pick";
import Money from "@/components/ui/money";
import UnitName from "@/components/ui/unit-name";
import AopVerticalDetail from "@/components/aop/aop-vertical-detail";
import { combine, type PL } from "@/lib/aop/combine";
import { firstView, NO_PAPER, PlViewSelect, type PlView } from "@/components/aop/pl-view";
import { awaitsCost, beforeCost, CLEARED, planStatus } from "@/lib/aop/status";
import { shortOf } from "@/lib/aop/targets";
import { EMPTY_DETAIL, type AopDetail } from "@/lib/aop-details";
import { cn } from "@/lib/utils";

export type TeamUnit = { id: string; name: string; status: string; note: string | null; growth: number | null; /** The revenue it was asked to plan for. */ target: number | null; /** Why it is planned below that. */ gapNote: string | null; branches: string[]; detail: AopDetail | null };
export type Team = { id: string; name: string; canDecide: boolean; forThem: boolean; units: TeamUnit[] };

const cleared = (u: TeamUnit) => CLEARED.includes(u.status);
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "");

/** What is left of the brokerage after distribution fees, and after the verticals' own cost. */
const net = (p: PL) => p.brokerage - p.fees, cm1 = (p: PL) => net(p) - p.ownCost, cm2 = (p: PL) => cm1(p) - p.midOffice;
const ROWS: { label: string; of: (p: PL) => number; strong?: boolean; less?: boolean; /** Only when there is an amount of this. */ when?: (p: PL) => number }[] = [
  { label: "Committed brokerage", of: (p) => p.brokerage, strong: true },
  { label: "Distribution fees", of: (p) => p.fees, less: true, when: (p) => p.fees },
  { label: "Net Revenue after Distribution Fees", of: net, strong: true, when: (p) => p.fees },
  { label: "Payroll of the present team", of: (p) => p.team, less: true, when: (p) => p.team },
  { label: "Hiring and direct cost", of: (p) => p.ownCost - p.team - p.dept, less: true },
  { label: "Direct cost from departments", of: (p) => p.dept, less: true },
  { label: "Contribution Margin 1", of: cm1, strong: true },
  { label: "Mid office cost", of: (p) => p.midOffice, less: true },
  { label: "Contribution Margin 2", of: cm2, strong: true },
  { label: "Support expenses", of: (p) => p.support, less: true },
  { label: "EBITDA", of: (p) => cm2(p) - p.support, strong: true },
];
const profit = ROWS[ROWS.length - 1].of;
/** Shown above committed brokerage in the consultation paper view. */
const PAPER_ROWS: typeof ROWS = [
  { label: "Normal brokerage", of: (p) => p.brokerage - p.paper },
  { label: "Consultation paper impact", of: (p) => p.paper },
];
/** A plan before the consultation paper. Its distribution fees follow the brokerage. */
const without = (p: PL): PL => ({ ...p, brokerage: p.brokerage - p.paper, paper: 0, fees: p.brokerage > 0 ? (p.fees * (p.brokerage - p.paper)) / p.brokerage : 0 });

/** A Managing Director approves their directors' plans here. Only approved plans
 *  are added into the combined P&L; the rest stand beside it until then. */
export default function MdReviewClient({ fiscalYear, locked, partCost, teams, loose, canMap }: { fiscalYear: string; /** The whole AOP is frozen or approved. */ locked: boolean;
  /** A Managing Director sees the shared cost of departments and payroll only once Finance has frozen it. */ partCost: boolean; teams: Team[]; loose: string[]; canMap: boolean }) {
  const router = useRouter();
  const [pick, setPick] = useState(teams.length === 1 ? teams[0].id : "");
  const [open, setOpen] = useState<TeamUnit | null>(null);
  const [back, setBack] = useState<{ id: string; note: string } | null>(null);
  const [picked, setView] = useState<PlView | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const table = useRef<HTMLDivElement>(null);
  const team = teams.find((t) => t.id === pick);

  if (!teams.length) {
    return (
      <Card><CardBody className="py-12 text-center">
        <p className="text-[15px] font-semibold text-ink">No Managing Directors added</p>
        <p className="mx-auto mt-1 max-w-[52ch] text-[13.5px] text-ink-muted">Add Managing Directors and assign their directors. Until then, every AOP is routed directly to Finance.</p>
        {canMap && <Link href="/reporting-structure" className="mt-4 inline-block rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white">Open Reporting Structure</Link>}
      </CardBody></Card>
    );
  }

  async function decide(u: TeamUnit, approve: boolean, note?: string) {
    setBusy(u.id); setMsg(null);
    const res = await fetch("/api/aop/md-decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, business_unit_id: u.id, approve, note }) }).catch(() => null);
    const out = res ? await res.json().catch(() => null) : null;
    setBusy("");
    if (!res?.ok) return setMsg({ ok: false, text: out?.error ?? "The server did not respond. Please try again." });
    setBack(null);
    setMsg({ ok: true, text: approve ? `${u.name} is approved and has been forwarded to Finance. It is included in the combined P&L.` : `${u.name} was returned for revision.` });
    router.refresh();
  }

  const impact = teams.reduce((t, x) => t + x.units.reduce((s, u) => s + (u.detail?.paper ?? 0), 0), 0), view = picked ?? firstView(impact);
  const pl = (list: Parameters<typeof combine>[0]) => combine(view === "normal" ? list.map((p) => p && without(p)) : list);

  // Columns: one team's directors, or every Managing Director's combined P&L.
  const cols = team
    ? team.units.map((u) => ({ id: u.id, name: u.name, sub: u.branches.join(", "), pl: pl([u.detail]), counted: cleared(u), target: u.target, unit: u as TeamUnit | null }))
    : teams.map((t) => ({ id: t.id, name: t.name, sub: `${t.units.filter(cleared).length} of ${t.units.length} approved`, pl: pl(t.units.filter(cleared).map((u) => u.detail)), counted: true, target: t.units.some((u) => u.target !== null) ? t.units.filter(cleared).reduce((s, u) => s + (u.target ?? 0), 0) : null, unit: null }));
  const all = combine(cols.filter((c) => c.counted).map((c) => c.pl)), withTarget = cols.some((c) => c.target !== null), asked = cols.reduce((t, c) => t + (c.counted ? c.target ?? 0 : 0), 0);
  const units = team ? team.units : teams.flatMap((t) => t.units), done = units.filter(cleared).length;
  const uncosted = units.filter((u) => cleared(u) && u.detail && awaitsCost(u.detail)).length;
  const waiting = (team ? [team] : teams).flatMap((t) => t.units.filter((u) => u.status === "md_review").map((u) => ({ t, u })));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {teams.length > 1 && (
          <Pick label="Managing Director" value={pick} onChange={(v) => { setPick(v); setBack(null); }}>
            <option value="">All Managing Directors</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Pick>
        )}
        <PlViewSelect value={view} onChange={setView} />
        <div className="flex-1" />
        <ExportButtons reportName={`${team?.name ?? "All Managing Directors"} combined P&L ${fiscalYear}`} containerRef={table} />
      </div>

      <section className="fm-glass rounded-[10px] p-5">
        <p className="text-[13.5px] font-medium text-ink-muted">{team ? `${team.name}, combined P&L` : "All Managing Directors, combined P&L"}</p>
        <h2 className="mt-1 max-w-[48ch] font-serif text-[23px] font-semibold leading-[1.2] text-ink sm:text-[28px]">
          {done === 0 ? (units.length ? "No AOP has been approved" : "No directors assigned") : <><Money v={all.brokerage} /> brokerage, <span className={profit(all) < 0 ? "text-edred" : ""}><Money v={profit(all)} /></span> EBITDA</>}
        </h2>
        <p className="mt-2 text-[13.5px] text-ink-muted">{done} of {units.length} directors approved. {done < units.length ? "Remaining AOPs are added on approval." : units.length && !uncosted && !partCost ? "The combined P&L is complete." : ""}{partCost ? done > 0 && " EBITDA is before shared mid office and support cost, until Finance freezes it." : uncosted > 0 && ` EBITDA is ${beforeCost(uncosted).toLowerCase()}, which Finance has not added yet.`}</p>
        {units.length > 0 && <div className="mt-4 flex max-w-[520px] gap-[3px]" aria-hidden>{units.map((u) => <i key={u.id} className="h-1.5 flex-1 rounded-[2px]" style={{ background: cleared(u) ? "var(--actual)" : u.status === "md_review" ? "var(--actual-2)" : "var(--border)" }} />)}</div>}
      </section>

      {msg && <p role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-semibold", msg.ok ? "border-edgreen/20 bg-edgreen-50 text-edgreen" : "border-edred/20 bg-edred-50 text-edred")}>{msg.text}</p>}

      {waiting.length > 0 && (
        <Card>
          <CardHeader title="Pending with the Managing Director" />
          {locked && <p className="border-b border-[var(--border-2)] px-5 py-3 text-[13px] text-ink-muted">The {fiscalYear} AOP is locked, so these plans can no longer be approved or returned.</p>}
          <ul className="divide-y divide-[var(--border-2)]">
            {waiting.map(({ t, u }) => {
              const p = combine([u.detail]);
              return (
                <li key={u.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    <div className="min-w-[180px] flex-1">
                      <button onClick={() => setOpen(u)} className="text-left text-[15px] font-semibold text-ink hover:underline"><UnitName name={u.name} /></button>
                      <span className="block text-[12.5px] text-ink-subtle">{team ? (u.branches.length ? list(u.branches) : "No branch assigned") : `Reports to ${t.name}`}</span>
                      {u.gapNote && <span className="mt-1 block max-w-[60ch] text-[12.5px] text-ink-muted"><b>Below target:</b> {u.gapNote}</span>}
                    </div>
                    <Figure label="Brokerage"><Money v={p.brokerage} /></Figure>
                    {u.target !== null && <Figure label="Target"><span className={shortOf(u.target, p.brokerage) ? "text-edred" : ""}><Money v={u.target} /></span></Figure>}
                    <Figure label="Contribution Margin 1"><Money v={cm1(p)} /></Figure>
                    <Figure label="Growth">{u.growth === null ? "—" : `${u.growth >= 0 ? "+" : ""}${u.growth.toFixed(1)}%`}</Figure>
                    {t.canDecide ? (
                      <div className="flex items-center gap-2">
                        <button onClick={() => decide(u, true)} disabled={!!busy} className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60">{busy === u.id ? "Saving…" : t.forThem ? `Approve for ${t.name.split(" ")[0]}` : "Approve"}</button>
                        <button onClick={() => setBack(back?.id === u.id ? null : { id: u.id, note: "" })} disabled={!!busy} className="rounded-lg border border-[var(--border)] bg-card px-4 py-2 text-[13px] font-semibold text-ink hover:border-edred hover:text-edred">Return for revision</button>
                      </div>
                    ) : <span className="text-[13px] text-ink-muted">With {t.name}</span>}
                  </div>
                  {back?.id === u.id && (
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      <label className="min-w-[240px] flex-1 text-[12.5px] font-semibold text-ink-muted">Changes required
                        <textarea autoFocus rows={2} maxLength={1000} value={back.note} onChange={(e) => setBack({ id: u.id, note: e.target.value })} className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-card px-3 py-2 text-[13px] font-normal text-ink outline-none focus:border-navy" />
                      </label>
                      <button onClick={() => decide(u, false, back.note)} disabled={!!busy || !back.note.trim()} className="rounded-lg bg-edred px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">Return to {u.name}</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title={team ? "Directors and combined P&L" : "Combined P&L by Managing Director"} />
        <div ref={table} className="overflow-x-auto">
          <table className="fm-table">
            <thead>
              <tr>
                <th className="left-0" style={{ minWidth: 190 }}>{fiscalYear} AOP</th>
                <th className="r hi" style={{ minWidth: 130 }}>Combined</th>
                {cols.map((c) => (
                  <th key={c.id} className="r" style={{ minWidth: 140 }}>
                    <button onClick={() => (c.unit ? setOpen(c.unit) : setPick(c.id))} className="hover:underline"><UnitName name={c.name} below /></button>
                    {c.sub && <span className="block text-[12px] font-normal text-ink-subtle">{c.sub}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {team && (
                <tr>
                  <td className="sticky left-0 z-[1] bg-card text-[13px] text-ink">Status</td>
                  <td className="r text-ink-muted">{done} of {units.length}</td>
                  {team.units.map((u) => <td key={u.id} className="r"><span className={`pill ${planStatus(u.status).pill}`}>{planStatus(u.status).label}</span></td>)}
                </tr>
              )}
              {[...(view === "paper" ? PAPER_ROWS : []), ...ROWS].filter((r) => !r.when || cols.some((c) => r.when!(c.pl))).map((r) => (
                <tr key={r.label} className={r.strong ? "font-semibold" : ""}>
                  <td className={cn("sticky left-0 z-[1] whitespace-nowrap bg-card text-[13px] text-ink", r.less && "!pl-7 text-ink-muted")}>{r.less ? `Less ${r.label.toLowerCase()}` : r.label}</td>
                  <td className="r"><Money v={r.of(all)} /></td>
                  {cols.map((c) => <td key={c.id} className={cn("r", !c.counted && "opacity-55")}><Money v={r.of(c.pl)} /></td>)}
                </tr>
              ))}
              <tr>
                <td className="sticky left-0 z-[1] bg-card text-[13px] text-ink">EBITDA margin</td>
                {[{ id: "all", pl: all, counted: true }, ...cols].map((c) => <td key={c.id} className={cn("r", !c.counted && "opacity-55")}>{c.pl.brokerage > 0 ? `${((profit(c.pl) / c.pl.brokerage) * 100).toFixed(1)}%` : "—"}</td>)}
              </tr>
              {withTarget && (["Revenue target", "Plan against target"] as const).map((label, k) => (
                <tr key={label}>
                  <td className="sticky left-0 z-[1] whitespace-nowrap bg-card text-[13px] text-ink">{label}</td>
                  {[{ id: "all", pl: all, target: asked || null, counted: true }, ...cols].map((c) => {
                    const gap = c.target === null || !c.pl.brokerage ? null : c.pl.brokerage - c.target;
                    return <td key={c.id} className={cn("r", !c.counted && "opacity-55")}>{k === 0 ? (c.target === null ? "—" : <Money v={c.target} />) : gap === null ? "—" : <span className={shortOf(c.target, c.pl.brokerage) ? "text-edred" : "text-edgreen"}><Money v={gap} plus /></span>}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-[12.5px] text-ink-subtle">{team ? "Shaded columns are pending approval and are excluded from Combined. " : ""}{view === "paper" && !impact ? `${NO_PAPER} ` : ""}Finance adds mid office and support cost after the Managing Director approves.</p>
      </Card>

      {loose.length > 0 && <p className="text-[13px] text-ink-muted">{list(loose)} {loose.length > 1 ? "have" : "has"} no Managing Director, so {loose.length > 1 ? "their plans go" : "that plan goes"} directly to Finance. {canMap && <Link href="/reporting-structure" className="font-semibold text-navy hover:underline">Change this in Reporting Structure</Link>}</p>}

      <AopVerticalDetail title={open?.name ?? ""} subtitle={`${fiscalYear} AOP`} detail={open ? open.detail ?? EMPTY_DETAIL : null} onClose={() => setOpen(null)} />
    </div>
  );
}

const Figure = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="min-w-[96px]"><div className="text-[12.5px] text-ink-subtle">{label}</div><div className="font-mono text-[16px] font-semibold text-ink">{children}</div></div>;
