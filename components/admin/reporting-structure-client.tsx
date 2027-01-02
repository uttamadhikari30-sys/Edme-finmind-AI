"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import UnitName from "@/components/ui/unit-name";
import type { ReportingSetup } from "@/lib/aop/managing-directors";
import { LAYERS, problemIn, type OwnGrouping } from "@/lib/groups";
import { unitLabel } from "@/lib/scope";
import { useUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

type Person = { user_id: string; full_name: string | null; email: string; role: string };
type Fresh = { id: string; name: string; unit: string | null };
type Props = { data: ReportingSetup; people: Person[]; canEdit: boolean };
const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink outline-none focus:border-navy disabled:opacity-70";
const QUIET = "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:border-navy";
const shortId = () => crypto.randomUUID().slice(0, 8);
const blank = () => ({ id: shortId(), name: "", units: [] });

/** Starts again from what is stored after every save; the word that it was saved stays. */
export default function ReportingStructureClient(p: Props) {
  const [saved, setSaved] = useState(false);
  return <Structure key={JSON.stringify(p.data)} {...p} saved={saved} setSaved={setSaved} />;
}

/** The Owner or CFO names the Managing Directors, says who reports to them, and puts the verticals together for the P&L. */
function Structure({ data, people, canEdit, saved, setSaved }: Props & { saved: boolean; setSaved: (v: boolean) => void }) {
  const router = useRouter(), { ready } = data;
  const [mds, setMds] = useState(data.mds);
  const [units, setUnits] = useState<Record<string, string | null>>(Object.fromEntries(data.units.map((u) => [u.id, u.md])));
  const [branches, setBranches] = useState<Record<string, string | null>>(Object.fromEntries(data.branches.map((b) => [b.id, b.unit])));
  const [teams, setTeams] = useState<Record<string, string | null>>(Object.fromEntries(data.units.map((u) => [u.id, u.team])));
  const [own, setOwn] = useState<OwnGrouping[]>(data.groupings);
  const [fresh, setFresh] = useState<Fresh[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useUnsaved(dirty);
  const edit = (f: () => void) => { f(); setDirty(true); setError(""); setSaved(false); };
  const change = (id: string, f: (g: OwnGrouping) => OwnGrouping) => edit(() => setOwn(own.map((g) => (g.id === id ? f(g) : g))));
  /** A vertical leaves the group it is in and joins another; "" is none. */
  const put = (id: string, unit: string, to: string) => change(id, (g) => ({ ...g, groups: g.groups.map((x) => ({ ...x, units: [...x.units.filter((u) => u !== unit), ...(x.id === to ? [unit] : [])] })) }));
  const here = new Set(data.units.map((u) => u.id)), count = (units: string[]) => units.filter((u) => here.has(u)).length;

  const loose = data.units.filter((u) => !units[u.id]);
  const remove = (id: string) => edit(() => { setMds(mds.filter((m) => m.id !== id)); setUnits(Object.fromEntries(Object.entries(units).map(([k, v]) => [k, v === id ? null : v]))); });

  async function save() {
    const wrong = mds.some((m) => !m.name.trim()) ? "Enter a name for every Managing Director." : problemIn(own) ?? (fresh.some((b) => !b.name.trim()) ? "Enter a name for every new branch." : "");
    if (wrong) return setError(wrong);
    setBusy(true);
    const res = await fetch("/api/reporting", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mds: mds.map(({ id, name, user_id }) => ({ id, name: name.trim(), user_id })), units, branches, ...(ready && { teams, groupings: own, new_branches: fresh.map(({ name, unit }) => ({ name: name.trim(), unit })) }) }) }).catch(() => null);
    const out = res ? await res.json().catch(() => ({ error: "The server did not respond. Please try again." })) : { error: "The server could not be reached. Please check the connection and try again." };
    setBusy(false);
    if (!res?.ok) return setError(out.error);
    setDirty(false);
    setSaved(true);
    router.refresh();
  }
  const directorOf = (label: string, value: string | null, set: (v: string | null) => void) => (
    <select aria-label={label} value={value ?? ""} disabled={!canEdit} onChange={(e) => edit(() => set(e.target.value || null))} className={field}>
      <option value="">Not assigned</option>
      {data.units.map((u) => <option key={u.id} value={u.id}>{unitLabel(u)}</option>)}
    </select>
  );

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Managing Directors" right={canEdit && <button onClick={() => edit(() => setMds([...mds, { id: crypto.randomUUID(), name: "", user_id: null }]))} className={QUIET}><Plus className="h-4 w-4" aria-hidden />Add Managing Director</button>} />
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
            {canEdit && data.mds.some((m) => !m.user_id) && (
              <p className="px-5 py-3 text-[12.5px] text-ink-muted">To create a login, add a user with the role Managing Director on <Link href="/users" className="font-semibold text-navy hover:underline">Users &amp; Roles</Link>.</p>
            )}
          </div>
        )}
      </Card>

      {ready && (
        <Card>
          <CardHeader title="P&L Groupings" right={canEdit && <button onClick={() => edit(() => setOwn([...own, { id: shortId(), name: "", groups: [blank(), blank()] }]))} className={QUIET}><Plus className="h-4 w-4" aria-hidden />Add grouping</button>} />
          {own.length === 0 ? (
            <CardBody className="text-[13.5px] text-ink-muted">None added. A grouping such as Asset, with Asset 1, Asset 2 and New Teams, gives a total for each of them on every P&amp;L. Main Business and Managing Director are always there.</CardBody>
          ) : (
            <CardBody className="space-y-5">
              {own.map((g) => {
                const left = data.units.length - count(g.groups.flatMap((x) => x.units));
                return (
                  <div key={g.id} role="group" aria-label={g.name || "New grouping"} className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <input aria-label="Name of the grouping" value={g.name} maxLength={60} disabled={!canEdit} placeholder="Name, such as Asset" onChange={(e) => change(g.id, (x) => ({ ...x, name: e.target.value }))} className={cn(field, "max-w-[240px] font-semibold")} />
                      <span className="text-[12.5px] text-ink-muted">{left ? `${left} ${left === 1 ? "vertical is" : "verticals are"} in none of the groups` : "Every vertical is in a group"}</span>
                      {canEdit && <button onClick={() => edit(() => setOwn(own.filter((x) => x.id !== g.id)))} className="ml-auto text-[12.5px] font-semibold text-ink-muted hover:text-edred">Remove grouping</button>}
                    </div>
                    <div className="flex flex-wrap items-stretch gap-2.5">
                      {g.groups.map((x) => (
                        <div key={x.id} className="flex w-[230px] items-center gap-1 rounded-lg border border-[var(--border)] bg-card py-1 pl-1 pr-1.5 focus-within:border-navy">
                          <input aria-label={`Name of a group of ${g.name || "the new grouping"}`} value={x.name} maxLength={60} disabled={!canEdit} placeholder="Name, such as Asset 1" onChange={(e) => change(g.id, (a) => ({ ...a, groups: a.groups.map((b) => (b.id === x.id ? { ...b, name: e.target.value } : b)) }))} className="min-w-0 flex-1 bg-transparent px-2 py-1 text-[13px] text-ink outline-none" />
                          <span className="shrink-0 text-[12.5px] text-ink-subtle" title="Verticals in this group">{count(x.units)}</span>
                          {canEdit && <button onClick={() => change(g.id, (a) => ({ ...a, groups: a.groups.filter((b) => b.id !== x.id) }))} aria-label={`Remove ${x.name || "this group"}`} className="rounded p-1 text-ink-subtle hover:text-edred"><X className="h-3.5 w-3.5" aria-hidden /></button>}
                        </div>
                      ))}
                      {canEdit && <button onClick={() => change(g.id, (a) => ({ ...a, groups: [...a.groups, blank()] }))} className={QUIET}><Plus className="h-4 w-4" aria-hidden />Add group</button>}
                    </div>
                  </div>
                );
              })}
            </CardBody>
          )}
        </Card>
      )}

      <div className={cn("grid items-start gap-5", !ready && "xl:grid-cols-2")}>
        <Card>
          <CardHeader title="Directors" right={loose.length > 0 && mds.length > 0 ? <span className="text-[12.5px] text-ink-subtle">{loose.length} without a Managing Director</span> : undefined} />
          <div className="overflow-x-auto">
          <table className="fm-table">
            <thead><tr><th>Director or vertical</th><th>Reports to</th>{ready && <th>Main Business</th>}{ready && own.map((g) => <th key={g.id}>{g.name || "New grouping"}</th>)}</tr></thead>
            <tbody>
              {data.units.map((u) => (
                <tr key={u.id}>
                  <td className="text-[13.5px] font-semibold text-ink" style={{ minWidth: 150 }}><UnitName name={u.name} code={u.code} /></td>
                  <td style={{ minWidth: 210 }}>
                    <select aria-label={`${u.name} reports to`} value={units[u.id] ?? ""} disabled={!canEdit || !mds.length} onChange={(e) => edit(() => setUnits({ ...units, [u.id]: e.target.value || null }))} className={field}>
                      <option value="">None (routed directly to Finance)</option>
                      {mds.map((m) => <option key={m.id} value={m.id}>{m.name || "New Managing Director"}</option>)}
                    </select>
                    {ready && u.head && mds.some((m) => m.id === units[u.id] && m.user_id === u.head) && <span className="mt-1 block text-[12.5px] text-ink-subtle">Heads this vertical, so its AOP goes directly to Finance</span>}
                  </td>
                  {ready && (
                    <td style={{ minWidth: 190 }}>
                      <select aria-label={`Main business of ${u.name}`} value={teams[u.id] ?? ""} disabled={!canEdit} onChange={(e) => edit(() => setTeams({ ...teams, [u.id]: e.target.value || null }))} className={field}>
                        <option value="">Corporate</option>
                        {LAYERS.flatMap(([layer, name]) => data.teams.filter((t) => t.layer === layer).map((t) => <option key={t.id} value={t.id}>{t.name === name ? name : `${name} · ${t.name}`}</option>))}
                      </select>
                    </td>
                  )}
                  {ready && own.map((g) => (
                    <td key={g.id} style={{ minWidth: 160 }}>
                      <select aria-label={`${g.name || "New grouping"} of ${u.name}`} value={g.groups.find((x) => x.units.includes(u.id))?.id ?? ""} disabled={!canEdit} onChange={(e) => put(g.id, u.id, e.target.value)} className={field}>
                        <option value="">Not assigned</option>
                        {g.groups.map((x) => <option key={x.id} value={x.id}>{x.name || "New group"}</option>)}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
        <Card>
          <CardHeader title="Branches" right={ready && canEdit && <button onClick={() => edit(() => setFresh([...fresh, { id: shortId(), name: "", unit: null }]))} className={QUIET}><Plus className="h-4 w-4" aria-hidden />Add branch</button>} />
          <table className="fm-table">
            <thead><tr><th>Branch</th><th>Director</th></tr></thead>
            <tbody>
              {data.branches.map((b) => (
                <tr key={b.id}>
                  <td className="text-[13.5px] font-semibold text-ink">{b.name}</td>
                  <td>{directorOf(`Director of ${b.name}`, branches[b.id], (v) => setBranches({ ...branches, [b.id]: v }))}</td>
                </tr>
              ))}
              {fresh.map((b) => (
                <tr key={b.id}>
                  <td>
                    <span className="flex items-center gap-1">
                      <input aria-label="Name of the new branch" value={b.name} maxLength={120} placeholder="Name of the branch" onChange={(e) => edit(() => setFresh(fresh.map((x) => (x.id === b.id ? { ...x, name: e.target.value } : x))))} className={field} />
                      <button onClick={() => edit(() => setFresh(fresh.filter((x) => x.id !== b.id)))} aria-label={`Remove ${b.name || "this new branch"}`} className="rounded p-1 text-ink-subtle hover:text-edred"><X className="h-4 w-4" aria-hidden /></button>
                    </span>
                  </td>
                  <td>{directorOf(`Director of ${b.name || "the new branch"}`, b.unit, (v) => setFresh(fresh.map((x) => (x.id === b.id ? { ...x, unit: v } : x))))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      {canEdit && (
        <div className="sticky bottom-4 z-10 mr-24 flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--border)] bg-card px-4 py-3 shadow-lift">
          <button onClick={save} disabled={!dirty || busy} className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save structure"}</button>
          <span role="status" className={`text-[13px] ${error ? "text-edred" : saved ? "text-edgreen" : "text-ink-muted"}`}>{error || (saved ? "Saved." : dirty ? "You have unsaved changes." : "A plan already submitted moves to the right Managing Director when you save.")}</span>
        </div>
      )}
    </div>
  );
}
