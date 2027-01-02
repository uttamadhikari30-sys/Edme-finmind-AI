"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Btn } from "@/components/dept-costs/cost-sheet";
import { Notice } from "@/components/dept-costs/dept-costs-client";
import type { ActualRead, Mentioned } from "@/lib/dept-costs/actual-file";
import { deptLabel, monthLabel, monthsLabel, uploadFrom } from "@/lib/dept-costs/model";
import { expenseAmounts, useCurrency } from "@/lib/currency";
import { sendTo } from "@/lib/ui/send";

type Summary = Omit<ActualRead, "work"> & { /** Figures that differ from what is recorded. */ changes: number; /** Non payroll cost in the ledger. */ ledger: number[] };
type Answer = { summary: Summary; saved: boolean; frozen: number[] };
const ROOM = 6, add = (l: number[]) => l.reduce((t, v) => t + v, 0);

/** A file of the actual: what is in it and what it changes. Nothing is stored until it is saved here. */
export default function ActualUpload({ fy, file, another, onClose }: { fy: string; file: File; another: () => void; onClose: () => void }) {
  const router = useRouter(), { C } = expenseAmounts(useCurrency());
  const [s, setS] = useState<Summary | null>(null), [err, setErr] = useState<string | null>(null), [done, setDone] = useState<string | null>(null), [busy, setBusy] = useState<"read" | "save" | "freeze" | "">("read");
  const send = (how: string[]) => { const f = new FormData(); f.append("file", file); f.append("fy", fy); how.forEach((x) => f.append(x, "yes")); return sendTo<Answer>("/api/dept-costs/actual", f); };

  useEffect(() => {
    let on = true;
    setBusy("read"); setErr(null); setS(null); setDone(null);
    send([]).then((r) => { if (!on) return; setBusy(""); if (r.error) setErr(r.error); else setS(r.summary!); });
    return () => { on = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new file is read once
  }, [file, fy]);

  const label = s ? monthsLabel(fy, s.months) : "", one = s?.months.length === 1;
  async function save(freeze: boolean) {
    setBusy(freeze ? "freeze" : "save"); setErr(null);
    const r = await send(freeze ? ["save", "freeze"] : ["save"]);
    setBusy("");
    if (r.error) setErr(r.error); else setDone(freeze ? `${label} saved and frozen. The cost is in every vertical's month-wise P&L.` : `${label} saved. It is included in the P&L once the month is frozen.`);
    router.refresh();
  }
  const line = (x: Mentioned) => `${x.vendor}, ${x.head} (${deptLabel(x.department)}) ${C(x.amount)}`, few = <T,>(l: T[], f: (x: T) => string) => `${l.slice(0, ROOM).map(f).join("; ")}${l.length > ROOM ? `; and ${l.length - ROOM} more` : ""}.`;
  const notes: [string, string][] = !s ? [] : [
    [`${s.fresh.length} new ${s.fresh.length === 1 ? "expense" : "expenses"}, not on the sheets of ${fy} yet.`, s.fresh.length ? few(s.fresh, line) : ""],
    [`${s.gone.length} recorded ${s.gone.length === 1 ? "expense is" : "expenses are"} not in the file and will be nil in ${label}.`, s.gone.length ? few(s.gone, line) : ""],
    ["Vendor names stay as they are on the sheets.", s.renamed.length ? few(s.renamed, (x) => `${x.vendor}, in the file ${x.file}`) : ""],
    ["No cost for a department that has cost this year.", s.owes.length ? few(s.owes, (x) => `${deptLabel(x.department)} (${monthsLabel(fy, x.months)})`) : ""],
    [`${monthsLabel(fy, s.kept)} ${s.kept.length > 1 ? "stay" : "stays"} as recorded.`, s.kept.length ? "The month is frozen or closed. The CFO or the Owner can unfreeze it." : ""],
    [`${monthsLabel(fy, s.ahead)} ${s.ahead.length > 1 ? "are" : "is"} left out.`, s.ahead.length ? `The month has not ended yet. ${monthLabel(fy, s.ahead[0])} can be uploaded from ${uploadFrom(fy, s.ahead[0])}.` : ""],
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-start gap-3 px-5 py-4">
        <div className="min-w-[240px] flex-1">
          <h3 className="font-serif text-[18px] font-semibold text-ink">{s ? `Actual of ${label}` : "Upload Actual"}</h3>
          <p className="mt-0.5 break-words text-[12.5px] text-ink-subtle">{file.name}{s && !done && `. ${s.changes ? "Nothing is saved yet. Check the figures, then save." : "The file holds what is recorded already."}`}</p>
        </div>
        {!busy && !done && <Btn onClick={another}>Choose another file</Btn>}
        <Btn onClick={onClose}>{done || err ? "Close" : "Cancel"}</Btn>
      </div>
      {busy === "read" && <p className="px-5 pb-4 text-[13px] text-ink-muted">Reading the file…</p>}
      {(err || done) && <div className="px-5 pb-4"><Notice ok={!err}>{err ?? done}</Notice></div>}
      {s && !done && (
        <>
          <div className="overflow-x-auto border-t border-[var(--border)]">
            <table className="fm-table fm-sheet [&_td.r]:whitespace-nowrap">
              <thead><tr><th className="pin min-w-[150px] sm:min-w-[220px]">Department</th>{s.months.map((m) => <th key={m} className="r" style={{ minWidth: 92 }}>{monthLabel(fy, m)}</th>)}{!one && <th className="r full" style={{ minWidth: 104 }}>{label}</th>}</tr></thead>
              <tbody>
                {s.departments.map((d) => (
                  <tr key={d.department}>
                    <td className="pin text-[13px] font-semibold text-ink">{deptLabel(d.department)}<span className="ml-2 text-[12px] font-medium text-ink-subtle">{d.lines} {d.lines === 1 ? "line" : "lines"}</span></td>
                    {s.months.map((m, i) => <td key={m} className="r text-ink">{d.now[i] ? C(d.now[i]) : "—"}{d.was[i] > 0 && Math.abs(d.was[i] - d.now[i]) >= 1 && <span className="block text-[12px] text-ink-subtle">recorded {C(d.was[i])}</span>}</td>)}
                    {!one && <td className="r full font-semibold text-ink">{C(add(d.now))}</td>}
                  </tr>
                ))}
                {add(s.total) - add(s.departments.flatMap((d) => d.now)) >= 1 && <tr><td className="pin text-[13px] text-ink-muted">Not in the file, as recorded</td>{s.months.map((m, i) => <td key={m} className="r text-ink-muted">{C(s.total[i] - add(s.departments.map((d) => d.now[i])))}</td>)}{!one && <td className="r full text-ink">{C(add(s.total) - add(s.departments.flatMap((d) => d.now)))}</td>}</tr>}
                <tr className="sum text-navy"><td className="pin text-[13px]">Total</td>{s.months.map((m, i) => <td key={m} className="r">{C(s.total[i])}</td>)}{!one && <td className="r full">{C(add(s.total))}</td>}</tr>
                <tr className="text-ink-subtle"><td className="pin text-[12.5px]">Non payroll cost in the ledger</td>{s.months.map((m, i) => <td key={m} className="r">{C(s.ledger[i])}</td>)}{!one && <td className="r full">{C(add(s.ledger))}</td>}</tr>
              </tbody>
            </table>
          </div>
          <div className="space-y-1.5 border-t border-[var(--border)] px-5 py-4">
            {notes.filter(([, text]) => text).map(([what, text]) => <p key={what} className="text-[13px] leading-snug text-ink-muted"><b className="font-semibold text-ink">{what}</b> {text}</p>)}
            <p className="text-[13px] leading-snug text-ink-muted">Once frozen, {label} {one ? "shows" : "show"} this cost in the P&amp;L in place of the ledger&apos;s. Direct cost goes to its vertical; Mid Office and Support are shared by the Allocation Rules. Only the CFO or the Owner can unfreeze a month.</p>
            <div className="flex flex-wrap gap-2 pt-2">
              <Btn main busy={!!busy} onClick={() => save(true)}>{busy === "freeze" ? "Saving…" : `${s.changes ? "Save and Freeze" : "Freeze"} ${label}`}</Btn>
              {s.changes > 0 && <Btn busy={!!busy} onClick={() => save(false)}>{busy === "save" ? "Saving…" : "Save without freezing"}</Btn>}
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
