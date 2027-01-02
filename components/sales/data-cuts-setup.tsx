"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import UnitName from "@/components/ui/unit-name";
import { LAYER_LABEL, type Basis, type DataCuts, type Layer } from "@/lib/sales/data-cuts";

type Vals = { rm: string; ctc: string; reward: string };
type Row = { code: string; name: string; unit: string; mis: Vals; aop: Vals; demo: boolean; confirmed: boolean };
const show = (v: number | null, div: number, dp: number) => (v === null ? "" : String(Number((v / div).toFixed(dp))));

export default function DataCutsSetup({ dc }: { dc: DataCuts }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const initial = useMemo<Row[]>(() => {
    const vals = (b: Basis, i: number): Vals => { const x = dc.inputs[b][i]; return { rm: show(x.rm, 1, 1), ctc: show(x.ctc, 1e5, 1), reward: show(x.reward, 1e7, 2) }; };
    return dc.dims.heads.map((h, i) => ({
      code: h.code, name: h.name, unit: dc.dims.units.find((u) => u.id === h.unitId)?.code ?? "",
      mis: vals("mis", i), aop: vals("aop", i), demo: dc.inputs.mis[i].demo || dc.inputs.aop[i].demo, confirmed: false,
    }));
  }, [dc]);
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setRows(initial), [initial]);

  const changed = rows.filter((r, i) => JSON.stringify(r) !== JSON.stringify(initial[i]));
  const patch = (code: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.code === code ? { ...r, ...p } : r)));

  async function send(url: string, init: RequestInit) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, init);
      const j = await res.json().catch(() => ({ error: "The server returned an incomplete response. Please try again." }));
      if (!res.ok) setMsg({ ok: false, text: j.error });
      else setMsg({ ok: true, text: j.teams || j.inputs ? `Saved ${j.teams} team change${j.teams === 1 ? "" : "s"} and ${j.inputs} RM / CTC / reward record${j.inputs === 1 ? "" : "s"}.` : "There were no changes to save." });
      if (res.ok || j.teams || j.inputs) router.refresh();
    } catch {
      setMsg({ ok: false, text: "The server could not be reached. Please check your connection and try again." });
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  const save = () => {
    const n = (s: string) => (s.trim() === "" ? null : Number(s));
    const v = (x: Vals) => ({ rm: n(x.rm), ctc: n(x.ctc), reward: n(x.reward) });
    send("/api/data-cuts/setup", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: changed.map((r) => ({ code: r.code, unit: r.unit || null, mis: v(r.mis), aop: v(r.aop), confirmed: r.confirmed })) }),
    });
  };
  const upload = (f?: File) => { if (!f) return; const fd = new FormData(); fd.append("file", f); send("/api/data-cuts/upload", { method: "POST", body: fd }); };

  const input = "w-[84px] rounded-md border border-[var(--border)] bg-card px-2 py-1 text-right font-mono text-[12.5px] text-ink";
  const field = (r: Row, b: Basis, k: keyof Vals, label: string) => (
    <td key={b + k} className="r"><input type="number" min={0} step="any" aria-label={`${r.name} ${b.toUpperCase()} ${label}`} value={r[b][k]} onChange={(e) => patch(r.code, { [b]: { ...r[b], [k]: e.target.value } })} className={input} /></td>
  );

  return (
    <Card>
      <CardBody className="pb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="flex-1 min-w-[260px] text-[12.5px] text-ink-muted">Assign each sales head to a team and enter the number of RMs, average CTC (₹ lakh a year) and reward (₹ Cr, included in revenue: MIS for the months posted so far, AOP for the full year). Updated rows are marked as confirmed.</p>
          <a href="/api/export/data-cuts-template" download className="px-3 py-2 rounded-lg border border-[var(--border)] text-[12.5px] font-semibold text-ink">Download template</a>
          <button disabled={busy} onClick={() => file.current?.click()} className="px-3 py-2 rounded-lg border border-[var(--border)] text-[12.5px] font-semibold text-ink disabled:opacity-50">Upload Excel</button>
          <input ref={file} type="file" accept=".xlsx" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <button disabled={busy || !changed.length} onClick={save} className="px-4 py-2 rounded-lg bg-navy text-[12.5px] font-semibold text-white hover:bg-navy-800 disabled:opacity-50">{busy ? "Saving…" : changed.length ? `Save ${changed.length} change${changed.length === 1 ? "" : "s"}` : "Save"}</button>
        </div>
        {msg && <div role="status" className={`mt-3 rounded-lg border px-3 py-2 text-[12.5px] ${msg.ok ? "border-edgreen/40 text-edgreen" : "border-edred/40 text-edred"}`}>{msg.text}</div>}
      </CardBody>
      <div className="overflow-x-auto">
        <table className="fm-table">
          <thead><tr><th>Sales head</th><th>Team</th>{["MIS RMs", "MIS CTC (₹ L)", "MIS reward (₹ Cr)", "AOP RMs", "AOP CTC (₹ L)", "AOP reward (₹ Cr)"].map((h) => <th key={h} className="r">{h}</th>)}<th>Data</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code}>
                <td className="font-semibold text-ink whitespace-nowrap"><UnitName name={r.name} code={r.code} /></td>
                <td>
                  <select aria-label={`${r.name} team`} value={r.unit} onChange={(e) => patch(r.code, { unit: e.target.value })} className="rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[12.5px] text-ink">
                    <option value="">Unassigned</option>
                    {(["corporate", "reinsurance", "retail"] as Layer[]).map((l) => <optgroup key={l} label={LAYER_LABEL[l]}>{dc.dims.units.filter((u) => u.layer === l).map((u) => <option key={u.id} value={u.code}>{u.name}</option>)}</optgroup>)}
                  </select>
                </td>
                {(["mis", "aop"] as Basis[]).flatMap((b) => [field(r, b, "rm", "RMs"), field(r, b, "ctc", "average CTC in lakh"), field(r, b, "reward", "reward in crore")])}
                <td className="whitespace-nowrap">
                  {r.demo ? <label className="inline-flex items-center gap-1.5 text-[12px] text-gold"><input type="checkbox" checked={r.confirmed} onChange={(e) => patch(r.code, { confirmed: e.target.checked })} />{r.confirmed ? "To be confirmed on saving" : "Demo, confirm?"}</label> : <span className="text-[12px] text-edgreen">Confirmed</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
