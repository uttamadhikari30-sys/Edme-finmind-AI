"use client";

import { ASSISTANT } from "@/lib/ui/assistant";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { costControlMatrix, COST_CATS, headsForCat, BUCKET_LABEL, type CostCat, type Bucket } from "@/lib/pl/cost-control";
import { scopedValues, getHeadValues, deptTotal, planIsEstimate, profileBasis, monthsLabel, DEPT_COMMON_LEAF, DEPT_DIRECT_LEAF, DEPT_MID_LEAF, type Dataset, type CostOverride } from "@/lib/pl/head-data";
import { fyFor } from "@/lib/dept-costs/model";
import { headAmounts, rupeesToPct, defaultCostConfig, type CostConfig, type CostProfile } from "@/lib/pl/cost-config";

type BU = { id: string; code: string; name: string };
const CR = 1e7;

/**
 * Cost Control — payroll, travel and admin cost of the ledger as Direct / Mid / Support.
 * For this year the ledger sets each total and Finance sets how it is split between the
 * heads; for next year, until its AOP is approved, the heads set the total. A save flows
 * to every P&L and the assistant — edit once, changes everywhere.
 */
export default function CostControlClient({
  bus,
  cost,
  canEdit = false,
}: {
  bus: BU[];
  cost?: CostConfig;
  canEdit?: boolean;
}) {
  const currency = useCurrency();
  const router = useRouter();
  const [cat, setCat] = useState<CostCat>("payroll");
  const [dataset, setDataset] = useState<Dataset>("mis_actual");
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Live config — starts from the server prop, updated optimistically on save so
  // the KPIs / vertical split refresh instantly; router.refresh() syncs the rest.
  const [liveCost, setLiveCost] = useState<CostConfig>(cost ?? defaultCostConfig());
  useEffect(() => {
    if (cost) setLiveCost(cost);
  }, [cost]);

  const profile: CostProfile = dataset === "aop_plan" ? "plan" : "actual";
  const override = liveCost as CostOverride;
  const { months } = useMemo(() => profileBasis(profile, override), [profile, override]);
  // The total of these heads is given (ledger or approved AOP), or Finance sets it.
  const fixed = profile === "actual" || !planIsEstimate(override);

  // CFO-approved department costs sit inside the admin heads.
  const dept = liveCost.dept?.[profile === "plan" ? "next" : "actual"] ? deptTotal(dataset, months, override) : undefined;
  const inPL = getHeadValues(dataset, months, override);
  const deptRows = dept
    ? [
        { code: DEPT_DIRECT_LEAF, label: "Charged to the chosen vertical", approved: dept.direct },
        ...(dept.mid > 0 ? [{ code: DEPT_MID_LEAF, label: "Common cost: Mid Office", approved: dept.mid }] : []),
        { code: DEPT_COMMON_LEAF, label: "Common cost: Support", approved: dept.common },
      ].map((r) => ({ ...r, estimate: Math.max(0, inPL[r.code] - r.approved) }))
    : [];

  const [viewMode, setViewMode] = useState<"vertical" | "head">("vertical");
  const [openHeads, setOpenHeads] = useState<Set<string>>(new Set());
  const toggleHead = (code: string) =>
    setOpenHeads((s) => {
      const n = new Set(s);
      n.has(code) ? n.delete(code) : n.add(code);
      return n;
    });

  const scopes = useMemo(
    () => [
      { name: "Edme Platform", isTotal: true },
      ...bus.map((b) => ({ id: b.id, name: b.name })),
    ],
    [bus]
  );

  const rows = useMemo(() => costControlMatrix(dataset, cat, scopes, months, override), [dataset, cat, scopes, months, override]);
  const company = rows.find((r) => r.isTotal)!;
  const verticals = rows.filter((r) => !r.isTotal).sort((a, b) => b.total - a.total);
  const fy = dataset === "aop_plan" ? `${fyFor(1)} Plan` : `${monthsLabel(override, months)} Actual`;
  const catMeta = COST_CATS.find((c) => c.key === cat)!;
  const heads = useMemo(() => headsForCat(cat), [cat]);

  // Each head by vertical.
  const headView = useMemo(() => {
    const vlist = scopes.filter((s) => !("isTotal" in s && s.isTotal));
    const whole = scopedValues(dataset, months, override);
    const parts = vlist.map((s) => ({ name: s.name, v: scopedValues(dataset, months, override, "id" in s ? [s.id as string] : undefined) }));
    return heads.map((h) => {
      const comp = whole[h.code] ?? 0;
      const vs = parts
        .map((p) => ({ name: p.name, amt: p.v[h.code] ?? 0, pct: comp > 0 ? ((p.v[h.code] ?? 0) / comp) * 100 : 0 }))
        .filter((v) => v.amt > 0)
        .sort((a, b) => b.amt - a.amt);
      return { ...h, company: comp, verticals: vs };
    });
  }, [heads, override, dataset, months, scopes]);

  // Seed the edit inputs (in ₹ Cr) whenever the editable context changes.
  useEffect(() => {
    if (!editing) return;
    const seed: Record<string, string> = {};
    const now = headAmounts(profile, override);
    for (const h of heads) seed[h.code] = (now[h.code] / CR).toFixed(2);
    setEdits(seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, cat, profile]);

  const pct = (part: number) => (company.total > 0 ? (part / company.total) * 100 : 0);
  const C = (v: number) => formatCurrencyLakhs(v, currency);

  // Live edited totals per bucket (₹), for the editor summary.
  const editTotals = useMemo(() => {
    const t: Record<Bucket, number> = { direct: 0, mid: 0, support: 0 };
    for (const h of heads) t[h.bucket] += (Number(edits[h.code]) || 0) * CR;
    return t;
  }, [edits, heads]);
  const editGrand = editTotals.direct + editTotals.mid + editTotals.support;

  async function post(url: string, init: RequestInit) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, init);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "The request could not be completed");
      return j;
    } finally {
      setBusy(false);
    }
  }

  async function approvedOnly() {
    if (!confirm(`Remove the remaining estimate, so these heads show only CFO-approved department costs? Profit will change by the amount removed.`)) return;
    try {
      await post("/api/cost-config/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, heads: deptRows.map((r) => ({ code: r.code, amount: r.approved })) }),
      });
      setMsg({ kind: "ok", text: "Estimate removed. These heads now equal the approved department costs." });
      router.refresh();
    } catch (e: any) {
      setMsg({ kind: "err", text: e.message });
    }
  }

  async function save() {
    try {
      const payload = { profile, heads: heads.map((h) => ({ code: h.code, amount: (Number(edits[h.code]) || 0) * CR })) };
      const j = await post("/api/cost-config/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      // Optimistically reflect the edit in the live config → instant KPI update.
      setLiveCost((prev) => {
        const next: CostConfig = { ...prev, actual: { ...prev.actual }, plan: { ...prev.plan } };
        for (const h of heads) next[profile][h.code] = rupeesToPct(profile, (Number(edits[h.code]) || 0) * CR, prev);
        return next;
      });
      setEditing(false);
      setMsg({ kind: "ok", text: `Saved ${j.saved} ${profile === "plan" ? "AOP" : "MIS"} head${j.saved === 1 ? "" : "s"}. Updated in MIS, AOP, month-on-month and ${ASSISTANT}.` });
      router.refresh();
    } catch (e: any) {
      setMsg({ kind: "err", text: e.message });
    }
  }

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const fd = new FormData();
      fd.append("file", f);
      const j = await post("/api/cost-config/upload", { method: "POST", body: fd });
      setMsg({ kind: "ok", text: `Uploaded: ${j.heads} head${j.heads === 1 ? "" : "s"} updated${j.skipped ? `, ${j.skipped} skipped` : ""}.` });
      router.refresh();
    } catch (err: any) {
      setMsg({ kind: "err", text: err.message });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function reset() {
    if (!confirm("Reset all MIS and AOP expense heads to the default values? This cannot be undone.")) return;
    try {
      await post("/api/cost-config/reset", { method: "POST" });
      setLiveCost((prev) => ({ ...prev, ...defaultCostConfig() }));
      setEditing(false);
      setMsg({ kind: "ok", text: "All expense heads have been reset to the default values." });
      router.refresh();
    } catch (e: any) {
      setMsg({ kind: "err", text: e.message });
    }
  }

  return (
    <div className="space-y-4">
      {/* Category tabs + dataset toggle + actions */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="inline-flex rounded-xl border-2 border-[var(--border)] bg-card p-1">
          {COST_CATS.map((c) => (
            <button
              key={c.key}
              onClick={() => setCat(c.key)}
              className={`px-4 py-2 rounded-lg transition text-[13px] font-bold ${cat === c.key ? "bg-navy text-white shadow-soft" : "text-ink-subtle hover:text-navy"}`}
            >
              <span className="mr-1.5">{c.icon}</span>
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className="inline-flex rounded-lg border border-[var(--border)] bg-card p-0.5">
          {([
            { id: "mis_actual", label: "MIS Actual" },
            { id: "aop_plan", label: "AOP Plan" },
          ] as { id: Dataset; label: string }[]).map((d) => (
            <button
              key={d.id}
              onClick={() => setDataset(d.id)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition ${dataset === d.id ? "bg-navy text-white" : "text-ink-subtle hover:text-navy"}`}
            >
              {d.label}
            </button>
          ))}
        </div>
        {canEdit && !editing && (
          <button
            onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy/30 bg-navy/[0.04] text-[11.5px] font-semibold text-navy hover:bg-navy/[0.1]"
          >
            Edit expense heads
          </button>
        )}
        <a
          href="/api/export/cost-config-template"
          download
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy/20 bg-card text-[11.5px] font-semibold text-ink-muted hover:text-navy"
          title="Download the editable Cost Control template"
        >
          Template
        </a>
        {canEdit && (
          <>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy/20 bg-card text-[11.5px] font-semibold text-ink-muted hover:text-navy disabled:opacity-50"
              title="Upload an edited template"
            >
              Upload
            </button>
            <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={onUpload} />
          </>
        )}
        <a
          href={`/api/export/cost-control-xlsx?dataset=${dataset === "aop_plan" ? "aop" : "mis"}`}
          download
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-edgreen/40 bg-edgreen/[0.06] text-[11.5px] font-semibold text-edgreen hover:bg-edgreen/[0.12]"
          title="Download the 3-sheet Cost Control workbook (Payroll, Travel, Admin)"
        >
          Excel
        </a>
      </div>

      {msg && (
        <div className={`text-[12px] rounded-lg px-3 py-2 border ${msg.kind === "ok" ? "border-edgreen/40 bg-edgreen/[0.07] text-edgreen" : "border-edred/40 bg-edred/[0.07] text-edred"}`}>
          {msg.text}
        </div>
      )}

      {/* KPI strip: total + Direct/Mid/Support split */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardBody className="py-3 px-4">
            <div className="text-[11px] uppercase tracking-[1.5px] text-ink-subtle font-bold">{catMeta.label} · Company</div>
            <div className="font-mono text-[20px] font-bold text-navy mt-1">{C(company.total)}</div>
            <div className="text-[11px] text-ink-subtle mt-0.5">{fy}</div>
          </CardBody>
        </Card>
        {[
          { label: "Direct · Front Office", v: company.direct, tone: "text-edgreen" },
          { label: "Mid Office", v: company.mid, tone: "text-gold" },
          { label: "Support · Common", v: company.support, tone: "text-navy" },
        ].map((k) => (
          <Card key={k.label}>
            <CardBody className="py-3 px-4">
              <div className="text-[11px] uppercase tracking-[1.5px] text-ink-subtle font-bold">{k.label}</div>
              <div className={`font-mono text-[20px] font-bold mt-1 ${k.tone}`}>{C(k.v)}</div>
              <div className="text-[11px] text-ink-subtle mt-0.5">{pct(k.v).toFixed(1)}% of {catMeta.label.toLowerCase()}</div>
            </CardBody>
          </Card>
        ))}
      </div>

      {cat === "admin" && deptRows.length > 0 && (
        <Card>
          <CardBody className="py-4 px-5">
            <div className="flex items-center gap-3 flex-wrap">
              <h3 className="font-serif text-[15.5px] font-bold text-navy flex-1">Approved department costs in these figures</h3>
              {canEdit && !fixed && deptRows.some((r) => r.estimate > 1) && (
                <button onClick={approvedOnly} disabled={busy} className="px-3 py-1.5 rounded-lg border border-navy/30 text-[12px] font-semibold text-navy hover:bg-navy/[0.06] disabled:opacity-50">
                  Use approved costs only
                </button>
              )}
              <a href="/department-costs" className="text-[12px] font-semibold text-navy hover:underline">Open Department Costs</a>
            </div>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
              {deptRows.map((r) => (
                <div key={r.code} className="rounded-xl border border-[var(--border)] px-4 py-3">
                  <div className="text-[12px] text-ink-muted font-semibold">{r.label}</div>
                  <div className="mt-1 font-mono text-[18px] font-bold text-edgreen">{C(r.approved)}</div>
                  <div className="mt-0.5 text-[11.5px] text-ink-subtle">{fixed ? `of ${C(r.approved + r.estimate)} on this head` : `plus ${C(r.estimate)} estimated`}</div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Editor — Finance edits heads here; a save flows everywhere */}
      {editing && (
        <Card className="border-2 border-navy/30">
          <CardBody className="p-0">
            <div className="flex items-center gap-3 px-5 py-3 border-b border-[var(--border)] flex-wrap">
              <h3 className="font-serif text-[16px] font-bold text-navy">
                Edit {catMeta.label} heads · <span className="text-edgreen">{dataset === "aop_plan" ? "AOP Plan" : "MIS Actual"}</span>
              </h3>
              <span className="text-[12px] text-ink-muted">{fixed ? `The total stays at the ${C(company.total)} ${profile === "actual" ? "booked in the ledger" : "in the approved AOP"}. Your amounts set how it is split between the heads.` : "Company ₹ Cr, applied to every vertical and every P&L"}</span>
              <div className="flex-1" />
              <button onClick={() => reset()} disabled={busy} className="px-3 py-1.5 rounded-lg border border-edred/30 text-[11.5px] font-semibold text-edred hover:bg-edred/[0.08] disabled:opacity-50">
                Reset to default
              </button>
              <button onClick={() => { setEditing(false); setMsg(null); }} disabled={busy} className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[11.5px] font-semibold text-ink-muted hover:text-navy disabled:opacity-50">
                Cancel
              </button>
              <button onClick={() => save()} disabled={busy} className="px-4 py-1.5 rounded-lg bg-navy text-white text-[11.5px] font-bold hover:bg-navy/90 disabled:opacity-50">
                {busy ? "Saving…" : "Save changes"}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>EXPENSE HEAD</th>
                    <th>ALLOCATION</th>
                    <th className="r">COMPANY ₹ Cr</th>
                  </tr>
                </thead>
                <tbody>
                  {(["direct", "mid", "support"] as Bucket[]).map((bk) => {
                    const hs = heads.filter((h) => h.bucket === bk);
                    if (!hs.length) return null;
                    const toneCell = bk === "direct" ? "text-edgreen" : bk === "mid" ? "text-gold" : "text-navy";
                    return (
                      <Fragment key={bk}>
                        <tr className="bg-navy-50/40">
                          <td colSpan={2} className={`uppercase tracking-[0.5px] text-[11px] font-bold ${toneCell}`}>{BUCKET_LABEL[bk]}</td>
                          <td className="r font-mono font-bold text-navy">{C(editTotals[bk])}</td>
                        </tr>
                        {hs.map((h) => (
                          <tr key={h.code}>
                            <td className="text-ink-muted">{h.label}</td>
                            <td className="text-ink-subtle text-[11.5px]">{BUCKET_LABEL[h.bucket]}</td>
                            <td className="r">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={edits[h.code] ?? ""}
                                onChange={(e) => setEdits((s) => ({ ...s, [h.code]: e.target.value }))}
                                className="w-28 text-right font-mono text-[13px] px-2 py-1 rounded-md border border-[var(--border)] bg-card text-ink focus:border-navy focus:outline-none"
                              />
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    );
                  })}
                  <tr className="bg-navy-50/60 border-y-2 border-navy/20 font-bold">
                    <td className="text-navy uppercase tracking-[0.5px] text-[11.5px]">{catMeta.label} — Company total</td>
                    <td />
                    <td className="r font-mono text-navy">{C(editGrand)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardBody className="py-3 px-5 flex items-center gap-3 flex-wrap">
          <h3 className="font-serif text-[16px] font-bold text-navy">
            {catMeta.label} — {viewMode === "head" ? "each head mapped to verticals" : "flow to verticals"}
          </h3>
          <div className="flex-1" />
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-card p-0.5">
            {([
              { id: "vertical", label: "By Vertical" },
              { id: "head", label: "By Head" },
            ] as { id: "vertical" | "head"; label: string }[]).map((v) => (
              <button
                key={v.id}
                onClick={() => setViewMode(v.id)}
                className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition ${viewMode === v.id ? "bg-navy text-white" : "text-ink-subtle hover:text-navy"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <span className="pill pill-green">Direct / Mid / Support allocation</span>
          <span className="text-[11px] text-ink-subtle">{fy}</span>
        </CardBody>
      </Card>

      {viewMode === "vertical" ? (
        <Card>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>VERTICAL</th>
                    <th className="r">DIRECT (FO)</th>
                    <th className="r">MID (MO)</th>
                    <th className="r">SUPPORT</th>
                    <th className="r">TOTAL COST</th>
                    <th className="r">% OF CO.</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-navy-50/50 border-y-2 border-navy/20 font-bold">
                    <td className="text-navy font-bold uppercase tracking-[0.5px] text-[11.5px]">Edme Platform · Company</td>
                    <td className="r font-mono text-edgreen font-bold">{C(company.direct)}</td>
                    <td className="r font-mono text-gold font-bold">{C(company.mid)}</td>
                    <td className="r font-mono text-navy font-bold">{C(company.support)}</td>
                    <td className="r font-mono text-navy font-bold">{C(company.total)}</td>
                    <td className="r font-mono text-ink-subtle">100%</td>
                  </tr>
                  {verticals.map((r) => (
                    <tr key={r.name}>
                      <td className="text-ink-muted">{r.name}</td>
                      <td className="r font-mono text-edgreen">{C(r.direct)}</td>
                      <td className="r font-mono text-gold">{C(r.mid)}</td>
                      <td className="r font-mono text-ink-muted">{C(r.support)}</td>
                      <td className="r font-mono font-bold text-navy">{C(r.total)}</td>
                      <td className="r font-mono text-ink-subtle">{pct(r.total).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>EXPENSE HEAD</th>
                    <th>ALLOCATION</th>
                    <th className="r">MAPPED TO</th>
                    <th className="r">COMPANY COST</th>
                  </tr>
                </thead>
                <tbody>
                  {(["direct", "mid", "support"] as Bucket[]).map((bk) => {
                    const hs = headView.filter((h) => h.bucket === bk);
                    if (!hs.length) return null;
                    const tone = bk === "direct" ? "text-edgreen" : bk === "mid" ? "text-gold" : "text-navy";
                    return (
                      <Fragment key={bk}>
                        <tr className="bg-navy-50/40">
                          <td colSpan={4} className={`uppercase tracking-[0.5px] text-[11px] font-bold ${tone}`}>{BUCKET_LABEL[bk]}</td>
                        </tr>
                        {hs.map((h) => {
                          const open = openHeads.has(h.code);
                          return (
                            <Fragment key={h.code}>
                              <tr className="cursor-pointer hover:bg-navy-50/30" onClick={() => toggleHead(h.code)}>
                                <td className="text-ink-muted">
                                  <span className="inline-block w-4 text-ink-subtle">{open ? "▾" : "▸"}</span>
                                  {h.label}
                                </td>
                                <td className="text-ink-subtle text-[11.5px]">{BUCKET_LABEL[h.bucket]}</td>
                                <td className="r text-ink-subtle text-[11.5px]">{h.verticals.length} verticals · {(h.code === DEPT_DIRECT_LEAF && dept?.direct) || (h.code === DEPT_COMMON_LEAF && (profile === "plan" ? liveCost.dept?.next : liveCost.dept?.actual?.find(Boolean))?.commonSplit) ? "department choice + share" : "by revenue share"}</td>
                                <td className="r font-mono font-bold text-navy">{C(h.company)}</td>
                              </tr>
                              {open &&
                                h.verticals.map((v) => (
                                  <tr key={h.code + v.name} className="bg-card/40">
                                    <td className="pl-10 text-ink-subtle text-[12px]">↳ {v.name}</td>
                                    <td />
                                    <td className="r font-mono text-ink-subtle text-[11.5px]">{v.pct.toFixed(1)}%</td>
                                    <td className={`r font-mono text-[12.5px] ${tone}`}>{C(v.amt)}</td>
                                  </tr>
                                ))}
                            </Fragment>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                  <tr className="bg-navy-50/60 border-y-2 border-navy/20 font-bold">
                    <td className="text-navy uppercase tracking-[0.5px] text-[11.5px]">{catMeta.label} — Company total</td>
                    <td />
                    <td />
                    <td className="r font-mono text-navy">{C(company.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="text-[11px] text-ink-subtle italic px-2">
        Numbers are in {currency.code}. {catMeta.note} Direct cost sits with the Front Office vertical that incurs it;
        Mid-office and Support (Common) cost are allocated to each vertical by its revenue share. Finance can edit any head
        (or upload the template) — a change here flows to the MIS P&L, AOP management P&L, MoM and {ASSISTANT}. Toggle MIS actuals
        vs the AOP plan; the 3-sheet Excel covers Payroll, Travel and Admin.
      </div>
    </div>
  );
}
