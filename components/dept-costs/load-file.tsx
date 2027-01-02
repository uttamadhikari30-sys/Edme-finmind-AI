"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { DEPARTMENTS, deptLabel, monthsLabel, upToLabel, type DeptId } from "@/lib/dept-costs/model";
import type { Loaded } from "@/lib/dept-costs/import-file";
import { Notice } from "@/components/dept-costs/dept-costs-client";
import { Btn } from "@/components/dept-costs/cost-sheet";
import { expenseAmounts, unitOf, useCurrency } from "@/lib/currency";

type Summary = Omit<Loaded, "aop" | "actual">;
const and = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Finance or the CFO loads the year's cost sheet: check first, then store. `own`: departments that entered this
 *  year's AOP in this system. */
export default function LoadFile({ fy, own, onClose }: { fy: string; own: DeptId[]; onClose: () => void }) {
  const router = useRouter(), { C, fine } = expenseAmounts(useCurrency());
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [sum, setSum] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function send(f: File, confirm: boolean) {
    setBusy(true); setErr(null);
    try {
      const fd = new FormData(); fd.append("file", f); if (confirm) fd.append("confirm", "yes");
      const r = await fetch("/api/dept-costs/load", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { setErr(j.error || "The file could not be uploaded. Please try again."); if (!confirm) setSum(null); }
      else { setSum(j.summary); if (j.loaded) { setDone(true); router.refresh(); } }
    } catch { setErr("The file could not be uploaded. Please check your connection and try again."); }
    setBusy(false);
    if (pick.current) pick.current.value = "";
  }
  const add = (l: { aop: number; actual: number }[], k: "aop" | "actual") => l.reduce((t, x) => t + x[k], 0);
  const { open, frozen, typed, gone } = sum?.months ?? { open: [], frozen: [], typed: [], gone: [] }, label = (m: number[]) => monthsLabel(fy, m);
  // An AOP that was entered in this system is not replaced: the file gives its actual, and its AOP is only compared.
  const kept = sum?.kept ?? [], stays = kept.filter((k) => k.file > 0), others = stays.filter((k) => Math.abs(k.file - k.aop) >= 1), keeps = (d: DeptId) => kept.some((k) => k.department === d);
  const withAop = !!sum?.departments.some((d) => !keeps(d.department)), every = own.length === DEPARTMENTS.length;

  return (
    <Card><CardBody className="py-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[240px] flex-1">
          <h3 className="font-serif text-[17px] font-semibold text-ink">Import the {fy} cost sheet from Excel</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-subtle">Updates the {fy} {every ? "actual" : "AOP and actual"} of every department, without approval.{own.length > 0 && " An AOP that was entered in this system stays as it is."} The actual of a month is included in the P&amp;L once the month is frozen. Totals are displayed for review before saving.</p>
        </div>
        {!done && <Btn main={!sum} busy={busy} onClick={() => pick.current?.click()}>{busy && !sum ? "Reading…" : sum ? "Choose another file" : "Choose file"}</Btn>}
        <Btn onClick={onClose}>Close</Btn>
        <input ref={pick} type="file" accept=".xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setSum(null); send(f, false); } }} />
      </div>
      {err && <div className="mt-3"><Notice ok={false}>{err}</Notice></div>}
      {done && sum && <div className="mt-3"><Notice ok>Import complete. {withAop ? `AOP ${C(add(sum.departments, "aop"))} and actual ${C(add(sum.departments, "actual"))} are` : `Actual ${C(add(sum.departments, "actual"))} is`} recorded. Departments can prepare the next AOP on the same lines. Review and freeze the months under Month on Month.</Notice></div>}
      {sum && !done && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Table title="By department" head="Department" upTo={upToLabel(sum.fy, sum.upTo)} aop={withAop} rows={sum.departments.map((d) => ({ name: deptLabel(d.department), sub: `${d.lines} lines`, ...d, keeps: keeps(d.department) }))} total />
            <Table title="Cost centre mapping" head="In your file" upTo={upToLabel(sum.fy, sum.upTo)} aop={withAop} rows={sum.centres.map((c) => ({ ...c, sub: c.to }))} />
          </div>
          {stays.length > 0 && (
            <p className="text-[13px] text-ink">
              <b>The {sum.fy} AOP{withAop && ` of ${and(stays.map((k) => deptLabel(k.department)))}`} was entered in this system and stays as it is.</b> {withAop ? "From the file, only the actual is imported for it." : "Only the actual is imported."}
              {others.length > 0 && ` The file has another AOP for ${and(others.map((k) => `${deptLabel(k.department)} (file ${fine(k.file)}, system ${fine(k.aop)})`))}.`}
            </p>
          )}
          {sum.leftOut.map((x) => <p key={x.reason} className="text-[13px] text-ink"><b>Excluded:</b> {x.lines} lines, AOP {C(x.aop)}, actual {C(x.actual)}. {x.reason}.</p>)}
          <p className="text-[13px] text-ink-muted">
            {!frozen.length ? `The file has one actual figure per vendor, so it is distributed evenly over ${upToLabel(sum.fy, sum.upTo)}.` : open.length ? `${label(frozen)} is frozen and stays as it is. The rest of each vendor's actual is recorded in ${label(open)}.` : `${label(frozen)} is frozen and stays as it is. Only the AOP is updated.`} To correct it, update the file and import it again; this replaces the earlier import. Vendor names changed on screen and expenses added on screen are not replaced.
          </p>
          {typed.length > 0 && <p className="text-[13px] text-ink"><b>Figures edited on screen in {label(typed)} will be replaced by the file.</b> To keep them, close this and freeze the month first.</p>}
          {gone.length > 0 && <p className="text-[13px] text-ink"><b>{label(gone)} is not in this file, so its imported expenses will be removed.</b></p>}
          <div className="flex gap-2"><Btn main busy={busy} onClick={() => file && send(file, true)}>{busy ? "Importing…" : "Import"}</Btn><Btn onClick={onClose}>Cancel</Btn></div>
        </div>
      )}
    </CardBody></Card>
  );
}

function Table({ title, head, upTo, aop, rows, total }: { title: string; head: string; upTo: string; /** Whether any AOP is imported. */ aop: boolean; rows: { name: string; sub: string; aop: number; actual: number; keeps?: boolean }[]; total?: boolean }) {
  const cur = useCurrency(), { num: n } = expenseAmounts(cur), unit = unitOf(cur);
  return (
    <div className="min-w-0">
      <h4 className="mb-1.5 text-[13px] font-semibold text-ink">{title}</h4>
      <div className="max-h-[340px] overflow-auto rounded-lg border border-[var(--border)]">
        <table className="fm-table">
          <thead><tr><th>{head}</th>{aop && <th className="r aop">AOP ({unit})</th>}<th className="r act">{upTo} ({unit})</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.name}><td className="text-[13px] text-ink">{r.name}<div className="text-[12px] text-ink-subtle">{r.sub}</div></td>{aop && <td className="r">{r.keeps ? "—" : n(r.aop)}</td>}<td className="r">{n(r.actual)}</td></tr>)}
            {total && <tr className="total font-bold"><td className="text-[13px] text-ink">Total</td>{aop && <td className="r">{n(rows.reduce((t, r) => t + r.aop, 0))}</td>}<td className="r">{n(rows.reduce((t, r) => t + r.actual, 0))}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
