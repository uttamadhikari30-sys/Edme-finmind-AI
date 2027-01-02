"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AllocationRulesClient, { type Account, type Rule, type Target } from "@/components/allocation/allocation-rules-client";
import CostCards from "@/components/allocation/cost-cards";
import { ImpactTable, Result } from "@/components/allocation/impact";
import { usePageRefresh, useSharing } from "@/components/allocation/use-sharing";
import { Card, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import UnitName from "@/components/ui/unit-name";
import type { Sharing } from "@/lib/allocation/effect";
import { ALL_COLUMNS, columnsFor, DRIVERS, lastVolumes, volumeColumns, type Purpose, type VolumeRow, type Way } from "@/lib/allocation/model";
import { yearBeside } from "@/lib/aop/plan-year";
import { unitLabel } from "@/lib/scope";
import { sendTo } from "@/lib/ui/send";
import { useUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

type Unit = { id: string; code: string; name: string };
/** The fixed percentage rules of both books. */
type Fixed = { orgId: string; rules: Rule[]; targets: Target[]; accounts: Account[]; bus: Unit[] };
export type Show = "impact" | "volumes" | "fixed";

/** Mid Office and Support: what their cost is made of, what it is shared by, and the result. Until MIS has come to the first
 *  year of these rules there is one rule book, the AOP's; MIS starts with the same one. */
export default function DriverAllocationClient({ books, volumes, show, fixed }: { books: Sharing[]; volumes: VolumeRow[]; /** What is open first. */ show?: Show; fixed: Fixed }) {
  const [purpose, setPurpose] = useState<Purpose>("aop"), d = books.find((b) => b.purpose === purpose) ?? books[0];
  return (
    <div className="space-y-3.5">
      {books.length > 1 && <Choice big label="Rule book" value={purpose} options={books.map((b) => ({ id: b.purpose, label: `${b.purpose === "mis" ? "Latest Estimate and MIS Actual" : "AOP"} ${b.fy}` }))} onChange={(p) => setPurpose(p)} />}
      <Book key={d.purpose} d={d} volumes={volumes} first={show} fixed={fixed} copies={books.length > 1} />
    </div>
  );
}

function Book({ d, volumes, first, fixed, copies }: { d: Sharing; volumes: VolumeRow[]; first?: Show; fixed: Fixed; copies: boolean }) {
  const s = useSharing(d, usePageRefresh()), [show, setShow] = useState<Show>(d.rulesOnly ? "fixed" : first ?? "impact"), rules = fixed.rules.filter((r) => r.purpose === d.purpose);
  return (
    <>
      <CostCards d={d} s={s} heads />
      {!d.rulesOnly && <Result d={d} s={s} />}
      <Card>
        <CardHeader title={{ impact: "Impact on each vertical", volumes: `Driver volumes, ${d.fy}`, fixed: "Fixed percentage rules" }[show]}
          right={<Choice label="Show" value={show} options={[...(d.rulesOnly ? [] : [{ id: "impact" as const, label: "Impact" }, { id: "volumes" as const, label: "Driver volumes" }]), { id: "fixed", label: `Fixed percentages (${rules.length})` }]} onChange={(v) => setShow(v)} />} />
        {show === "impact" && <div className="overflow-x-auto"><ImpactTable d={d} s={s} /></div>}
        {/* What is typed stays while another part is looked at. */}
        <div hidden={show !== "volumes"}><Volumes d={d} volumes={volumes} ways={s.ways} /></div>
        {show === "fixed" && <div className="p-5"><AllocationRulesClient {...fixed} purpose={d.purpose} fy={d.fy} copies={copies} canEdit={d.canEdit} /></div>}
      </Card>
    </>
  );
}

const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink focus:border-navy outline-none disabled:opacity-70";
const button = "rounded-lg border border-[var(--border)] bg-card px-3.5 py-2 text-[12.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy disabled:opacity-50";

/** What each driver goes by, a vertical to a line. */
function Volumes({ d, volumes, ways }: { d: Sharing; volumes: VolumeRow[]; ways: Way[] }) {
  const { fy, purpose, canEdit } = d, units = d.units.filter((u) => u.is_active), router = useRouter(), file = useRef<HTMLInputElement>(null);
  const needed = columnsFor(ways), [all, setAll] = useState(false), cols = all || !needed.length ? ALL_COLUMNS : needed, demo = volumes.some((v) => v.demo && v.fiscal_year === fy);
  const saved = useMemo(() => new Map(volumes.filter((v) => v.fiscal_year === fy).map((v) => [`${v.business_unit_id}|${v.driver}`, v.value])), [volumes, fy]);
  const [edits, setEdits] = useState<Record<string, number>>({}), [busy, setBusy] = useState(false), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const val = (u: string, k: string) => edits[`${u}|${k}`] ?? saved.get(`${u}|${k}`), count = Object.keys(edits).length;
  useUnsaved(count > 0);
  // Last year's figures stand in for a driver until this year has its own. The first one typed takes those of the other verticals along.
  const last = useMemo(() => (purpose === "aop" ? lastVolumes(volumes, fy) : new Map<string, number>()), [volumes, purpose, fy]), stands = (k: string) => units.some((u) => last.has(`${u.id}|${k}`)) && !units.some((u) => edits[`${u.id}|${k}`] !== undefined);
  const type = (u: string, k: string, v: number) => {
    const keys = DRIVERS.map((x) => volumeColumns(x.id).map((c) => c.key)).find((l) => l.includes(k)) ?? [k], along = keys.every(stands) ? units.flatMap((x) => keys.flatMap((c) => { const was = last.get(`${x.id}|${c}`); return was === undefined ? [] : [[`${x.id}|${c}`, was]]; })) : [];
    setEdits({ ...edits, ...Object.fromEntries(along), [`${u}|${k}`]: v }); setNote(null);
  };

  async function post(url: string, body: object | FormData, done: string) {
    setBusy(true); setNote(null);
    const { error } = await sendTo(url, body);
    setBusy(false); setNote({ ok: !error, text: error ?? done });
    if (!error) { setEdits({}); router.refresh(); }
  }
  const save = () => post("/api/allocation", { action: "volumes", purpose, rows: Object.entries(edits).map(([k, value]) => { const [business_unit_id, driver] = k.split("|"); return { business_unit_id, driver, value }; }) }, "Driver volumes saved. Every P&L that is shared by them follows.");
  const upload = (f: File) => { const form = new FormData(); form.append("file", f); form.append("purpose", purpose); return post("/api/allocation/upload", form, "Driver volumes uploaded. Every P&L that is shared by them follows."); };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5 px-5 py-3">
        <p className="min-w-[240px] flex-1 text-[12.5px] text-ink-subtle">Revenue, premium, policies and clients come from the platform; the rest is entered here.{demo && " Demo volumes stand in until Finance enters or uploads the real ones."}{cols.some((c) => stands(c.key)) && ` The figures in grey are those of ${yearBeside(fy, -1)}, which are used until ${fy} has its own.`}</p>
        {needed.length > 0 && <Choice label="Drivers shown" value={all ? "all" : "used"} options={[{ id: "used", label: "Chosen above" }, { id: "all", label: "All drivers" }]} onChange={(v) => setAll(v === "all")} />}
        {canEdit && <>
          <a href={`/api/allocation/template?purpose=${purpose}${cols === needed ? `&drivers=${[...new Set(ways.flatMap((w) => w.map((s) => s.driver)))].join(",")}` : "&all=1"}`} download className={button}>Download Excel</a>
          <button type="button" disabled={busy} onClick={() => file.current?.click()} className={button}>Upload Excel</button>
          <input ref={file} type="file" accept=".xlsx" aria-label="Driver volumes file" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
          <button type="button" disabled={busy || !count} onClick={save} className={count ? "rounded-lg bg-navy px-3.5 py-2 text-[12.5px] font-semibold text-white hover:brightness-110 disabled:opacity-50" : button}>{busy ? "Saving…" : "Save volumes"}</button>
        </>}
      </div>
      {note && <p role="status" className={cn("px-5 pb-3 text-[13px] font-medium", note.ok ? "text-edgreen" : "text-edred")}>{note.text}</p>}
      <div className="overflow-x-auto border-t border-[var(--border-2)]"><table className="fm-table" style={{ minWidth: 220 + cols.length * 130 }}>
        <thead><tr><th style={{ minWidth: 170, left: 0, zIndex: 4 }}>Vertical</th>{cols.map((c) => <th key={c.key} className="r" style={{ whiteSpace: "normal", minWidth: 120 }}>{c.label}</th>)}</tr></thead>
        <tbody>
          {units.map((u) => (
            <tr key={u.id}><td className="sticky left-0 z-[1] bg-card text-[13px] font-semibold text-ink"><UnitName name={u.name} code={u.code} /></td>{cols.map((c) => (
              <td key={c.key}><Num label={`${unitLabel(u)}, ${c.label}`} disabled={!canEdit} value={val(u.id, c.key)} instead={last.get(`${u.id}|${c.key}`)} max={1e15} onChange={(v) => type(u.id, c.key, v)} /></td>
            ))}</tr>
          ))}
          <tr className="font-bold"><td className="sticky left-0 z-[1] bg-card text-navy">Total</td>{cols.map((c) => <td key={c.key} className={cn("r", stands(c.key) && "text-ink-subtle")}>{units.reduce((t, u) => t + (val(u.id, c.key) ?? last.get(`${u.id}|${c.key}`) ?? 0), 0).toLocaleString("en-IN")}</td>)}</tr>
        </tbody>
      </table></div>
    </>
  );
}

/** Number box that groups digits the Indian way when you are not typing in it. */
function Num({ label, value, instead, max, disabled, onChange }: { label: string; value: number | undefined; /** What is used while nothing is entered. */ instead?: number; max: number; disabled?: boolean; onChange: (v: number) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <input
      aria-label={label} inputMode="decimal" disabled={disabled} placeholder={(instead ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 4 })}
      value={typing ?? (value === undefined ? "" : value.toLocaleString("en-IN", { maximumFractionDigits: 4 }))}
      onFocus={() => setTyping(value === undefined ? "" : String(value))}
      onBlur={() => setTyping(null)}
      onChange={(e) => { const t = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"); setTyping(t); onChange(Math.min(max, Number(t) || 0)); }}
      className={cn(field, "text-right font-mono")}
    />
  );
}
