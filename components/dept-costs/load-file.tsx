"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { deptLabel, monthsLabel, upToLabel } from "@/lib/dept-costs/model";
import type { Loaded } from "@/lib/dept-costs/import-file";
import { Notice } from "@/components/dept-costs/dept-costs-client";
import { Btn, rs } from "@/components/dept-costs/cost-sheet";

type Summary = Omit<Loaded, "aop" | "actual">;

/** Finance or the CFO loads the year's cost sheet: check first, then store. */
export default function LoadFile({ fy, onClose }: { fy: string; onClose: () => void }) {
  const router = useRouter();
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

  return (
    <Card><CardBody className="py-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[240px] flex-1">
          <h3 className="font-serif text-[16px] font-bold text-navy">Import the {fy} cost sheet from Excel</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-subtle">Updates the {fy} AOP and actual of every department, without approval. The actual of a month is included in the P&amp;L once the month is frozen. Totals are displayed for review before saving.</p>
        </div>
        {!done && <Btn main={!sum} busy={busy} onClick={() => pick.current?.click()}>{busy && !sum ? "Reading…" : sum ? "Choose another file" : "Choose file"}</Btn>}
        <Btn onClick={onClose}>Close</Btn>
        <input ref={pick} type="file" accept=".xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setSum(null); send(f, false); } }} />
      </div>
      {err && <div className="mt-3"><Notice ok={false}>{err}</Notice></div>}
      {done && sum && <div className="mt-3"><Notice ok>Import complete. AOP {rs(add(sum.departments, "aop"))} and actual {rs(add(sum.departments, "actual"))} are recorded. Departments can prepare the next AOP on the same lines. Review and freeze the months under Month on Month.</Notice></div>}
      {sum && !done && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Table title="By department" head="Department" upTo={upToLabel(sum.fy, sum.upTo)} rows={sum.departments.map((d) => ({ name: deptLabel(d.department), sub: `${d.lines} lines`, ...d }))} total />
            <Table title="Cost centre mapping" head="In your file" upTo={upToLabel(sum.fy, sum.upTo)} rows={sum.centres.map((c) => ({ ...c, sub: c.to }))} />
          </div>
          {sum.leftOut.map((x) => <p key={x.reason} className="text-[13px] text-ink"><b>Excluded:</b> {x.lines} lines, AOP {rs(x.aop)}, actual {rs(x.actual)}. {x.reason}.</p>)}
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

function Table({ title, head, upTo, rows, total }: { title: string; head: string; upTo: string; rows: { name: string; sub: string; aop: number; actual: number }[]; total?: boolean }) {
  const n = (v: number) => Math.round(v).toLocaleString("en-IN");
  return (
    <div className="min-w-0">
      <h4 className="mb-1.5 text-[13px] font-semibold text-ink">{title}</h4>
      <div className="max-h-[340px] overflow-auto rounded-lg border border-[var(--border)]">
        <table className="fm-table">
          <thead><tr><th>{head}</th><th className="r">AOP (₹)</th><th className="r">{upTo} (₹)</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.name}><td className="text-[13px] text-ink">{r.name}<div className="text-[11.5px] text-ink-subtle">{r.sub}</div></td><td className="r">{n(r.aop)}</td><td className="r">{n(r.actual)}</td></tr>)}
            {total && <tr className="font-bold"><td className="text-[13px] text-navy">Total</td><td className="r text-navy">{n(rows.reduce((t, r) => t + r.aop, 0))}</td><td className="r text-navy">{n(rows.reduce((t, r) => t + r.actual, 0))}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
