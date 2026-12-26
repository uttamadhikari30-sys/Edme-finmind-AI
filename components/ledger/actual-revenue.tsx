"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import Money from "@/components/ui/money";

type Check = { total: number; sample: number; earlier: number; kept: number; months: { label: string; total: number; verticals: number; blank: string[] }[] };
const main = "inline-flex items-center rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-60";
const quiet = "inline-flex items-center rounded-lg border border-[var(--border)] bg-card px-4 py-2 text-[13px] font-semibold text-ink hover:border-navy hover:text-navy disabled:opacity-60";

/** Actual revenue for the year from one Excel: checked on screen first, then booked. */
export default function ActualRevenue() {
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");

  async function send(f: File, save: boolean) {
    setBusy(true); setErr(""); setDone("");
    try {
      const fd = new FormData();
      fd.append("file", f);
      if (save) fd.append("save", "1");
      const r = await fetch("/api/ledger/revenue", { method: "POST", body: fd }), j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { setErr(j.error || "The file could not be uploaded. Please try again."); if (!save) setCheck(null); }
      else if (j.saved) { setDone(j.months.join(", ")); setCheck(null); setFile(null); router.refresh(); }
      else setCheck(j);
    } catch { setErr("The file could not be uploaded. Please check your connection and try again."); }
    setBusy(false);
    if (pick.current) pick.current.value = "";
  }

  return (
    <div id="actual-revenue" className="scroll-mt-20"><Card>
      <CardBody className="py-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-[260px] flex-1">
            <h2 className="font-serif text-[18px] font-bold text-navy">Import actual revenue</h2>
            <p className="mt-1 max-w-[72ch] text-[13.5px] text-ink-muted">A single workbook for the year, with one row for each vertical and one column for each month. Completed months replace the sample revenue in every report. Blank months are not changed.</p>
          </div>
          <a href="/api/ledger/revenue" download className={quiet}>Download template</a>
          <button type="button" className={check ? quiet : main} disabled={busy} onClick={() => pick.current?.click()}>{busy && !check ? "Reading…" : check ? "Choose another file" : "Upload completed template"}</button>
          <input ref={pick} type="file" accept=".xlsx" hidden aria-label="Actual revenue Excel" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setCheck(null); send(f, false); } }} />
        </div>
        {err && <p role="alert" className="mt-4 rounded-lg border border-edred/25 bg-edred-50 px-3.5 py-2.5 text-[13px] font-medium text-edred">{err}</p>}
        {done && <p role="status" className="mt-4 rounded-lg border border-edgreen/25 bg-edgreen-50 px-3.5 py-2.5 text-[13px] font-medium text-edgreen">Actual revenue has been imported for {done}. <Link href="/dashboard" className="underline">Open the dashboard</Link></p>}
        {check && (
          <div className="mt-5">
            <p className="text-[13px] text-ink-muted">Total revenue in the file</p>
            <p className="font-mono text-[26px] font-semibold text-navy"><Money v={check.total} /></p>
            <div className="mt-3 overflow-x-auto rounded-lg border border-[var(--border)]">
              <table className="fm-table">
                <thead><tr><th>Month</th><th className="r">Actual revenue</th><th className="r">Verticals</th><th>Left blank</th></tr></thead>
                <tbody>{check.months.map((m) => <tr key={m.label}><td className="font-semibold text-ink">{m.label}</td><td className="r font-semibold"><Money v={m.total} /></td><td className="r">{m.verticals}</td><td className="text-[12.5px] text-ink-muted">{m.blank.length ? `${m.blank.join(", ")}: counted as nil` : "None"}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="mt-3 max-w-[80ch] text-[13px] text-ink-muted">
              {check.sample > 0 && "Sample revenue for these months will be excluded. "}
              {check.earlier > 0 && "Revenue imported earlier for these months will be replaced. "}
              {check.kept > 0 && `${check.kept} journal ${check.kept === 1 ? "entry" : "entries"} posted manually ${check.kept === 1 ? "stays" : "stay"} in addition. `}
              Please confirm that the file is in rupees, not lakh.
            </p>
            <div className="mt-4 flex gap-2"><button type="button" className={main} disabled={busy} onClick={() => file && send(file, true)}>{busy ? "Saving…" : "Confirm and post"}</button><button type="button" className={quiet} disabled={busy} onClick={() => { setCheck(null); setFile(null); }}>Cancel</button></div>
          </div>
        )}
      </CardBody>
    </Card></div>
  );
}
