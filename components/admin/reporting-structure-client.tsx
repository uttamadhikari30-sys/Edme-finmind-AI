"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { Reporting } from "@/lib/aop/managing-directors";
import { useUnsaved } from "@/lib/ui/unsaved";

type Person = { user_id: string; full_name: string | null; email: string; role: string };
const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink outline-none focus:border-navy disabled:opacity-70";

/** The Owner or CFO names the Managing Directors and says who reports to them. */
export default function ReportingStructureClient({ data, people, canEdit }: { data: Reporting; people: Person[]; canEdit: boolean }) {
  const router = useRouter();
  const [mds, setMds] = useState(data.mds);
  const [units, setUnits] = useState<Record<string, string | null>>(Object.fromEntries(data.units.map((u) => [u.id, u.md])));
  const [branches, setBranches] = useState<Record<string, string | null>>(Object.fromEntries(data.branches.map((b) => [b.id, b.unit])));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useUnsaved(dirty);
  const edit = (f: () => void) => { f(); setDirty(true); setMsg(null); };

  if (!data.ready) return <Card><CardBody className="py-10 text-center text-[14px] text-ink-muted">This screen opens once the database update for Managing Directors has been applied.</CardBody></Card>;

  const loose = data.units.filter((u) => !units[u.id]);
  const remove = (id: string) => edit(() => { setMds(mds.filter((m) => m.id !== id)); setUnits(Object.fromEntries(Object.entries(units).map(([k, v]) => [k, v === id ? null : v]))); });

  async function save() {
    if (mds.some((m) => !m.name.trim())) return setMsg({ ok: false, text: "Enter a name for every Managing Director." });
    setBusy(true);
    const res = await fetch("/api/reporting", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mds: mds.map(({ id, name, user_id }) => ({ id, name: name.trim(), user_id })), units, branches }) });
    const out = await res.json().catch(() => ({ error: "The server did not respond. Please try again." }));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: out.error });
    setDirty(false);
    setMsg({ ok: true, text: "Saved." });
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Managing Directors" right={canEdit && <button onClick={() => edit(() => setMds([...mds, { id: crypto.randomUUID(), name: "", user_id: null }]))} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:border-navy"><Plus className="h-4 w-4" aria-hidden />Add Managing Director</button>} />
        {mds.length === 0 ? (
          <CardBody className="text-[13.5px] text-ink-muted">None added. Until a director is assigned to a Managing Director, their AOP is routed directly to Finance.</CardBody>
        ) : (
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead><tr><th>Name</th><th>Login</th><th className="r">Directors</th><th><span className="sr-only">Remove</span></th></tr></thead>
              <tbody>
                {mds.map((m) => (
                  <tr key={m.id}>
                    <td style={{ minWidth: 200 }}><input aria-label="Name of the Managing Director" value={m.name} disabled={!canEdit} placeholder="Name" onChange={(e) => edit(() => setMds(mds.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x))))} className={field} /></td>
                    <td style={{ minWidth: 240 }}>
                      <select aria-label={`Login of ${m.name || "this Managing Director"}`} value={m.user_id ?? ""} disabled={!canEdit} onChange={(e) => edit(() => setMds(mds.map((x) => (x.id === m.id ? { ...x, user_id: e.target.value || null } : x))))} className={field}>
                        <option value="">No login. The Owner approves on their behalf</option>
                        {people.map((p) => <option key={p.user_id} value={p.user_id} disabled={mds.some((x) => x.id !== m.id && x.user_id === p.user_id)}>{p.full_name || p.email} · {p.email}</option>)}
                      </select>
                    </td>
                    <td className="r">{Object.values(units).filter((v) => v === m.id).length}</td>
                    <td className="r">{canEdit && <button onClick={() => remove(m.id)} aria-label={`Remove ${m.name || "this Managing Director"}`} className="rounded p-1 text-ink-subtle hover:text-edred"><X className="h-4 w-4" aria-hidden /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Directors" right={loose.length > 0 && mds.length > 0 ? <span className="text-[12.5px] text-ink-subtle">{loose.length} without a Managing Director</span> : undefined} />
          <table className="fm-table">
            <thead><tr><th>Director or vertical</th><th>Reports to</th></tr></thead>
            <tbody>
              {data.units.map((u) => (
                <tr key={u.id}>
                  <td className="text-[13.5px] font-semibold text-ink">{u.name}</td>
                  <td>
                    <select aria-label={`${u.name} reports to`} value={units[u.id] ?? ""} disabled={!canEdit || !mds.length} onChange={(e) => edit(() => setUnits({ ...units, [u.id]: e.target.value || null }))} className={field}>
                      <option value="">None (routed directly to Finance)</option>
                      {mds.map((m) => <option key={m.id} value={m.id}>{m.name || "New Managing Director"}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card>
          <CardHeader title="Branches" />
          <table className="fm-table">
            <thead><tr><th>Branch</th><th>Director</th></tr></thead>
            <tbody>
              {data.branches.map((b) => (
                <tr key={b.id}>
                  <td className="text-[13.5px] font-semibold text-ink">{b.name}</td>
                  <td>
                    <select aria-label={`Director of ${b.name}`} value={branches[b.id] ?? ""} disabled={!canEdit} onChange={(e) => edit(() => setBranches({ ...branches, [b.id]: e.target.value || null }))} className={field}>
                      <option value="">Not assigned</option>
                      {data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      {canEdit && (
        <div className="sticky bottom-4 z-10 mr-24 flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--border)] bg-card px-4 py-3 shadow-lift">
          <button onClick={save} disabled={!dirty || busy} className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save structure"}</button>
          <span role="status" className={`text-[13px] ${msg ? (msg.ok ? "text-edgreen" : "text-edred") : "text-ink-muted"}`}>{msg?.text ?? (dirty ? "You have unsaved changes." : "A plan already submitted moves to the right Managing Director when you save.")}</span>
        </div>
      )}
    </div>
  );
}
