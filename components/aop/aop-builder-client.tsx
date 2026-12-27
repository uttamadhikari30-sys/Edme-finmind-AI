"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useRouter } from "next/navigation";
import { parseCSV, pick, num, downloadText } from "@/lib/csv";
import { AOP_CONV_THRESHOLD, brokerageBefore, isCommitted, lineBrokerage, paperImpact } from "@/lib/aop/economics";
import { followsPaper, PAPER_CAPS, paperPct } from "@/lib/aop/paper-caps";
import { useUnsaved } from "@/lib/ui/unsaved";
import Money from "@/components/ui/money";
import { formatCurrencyLakhs } from "@/lib/currency";

export type PlanLine = {
  client_id: string;
  product_line_id: string;
  client: string;
  product: string;
  basis: "renewal" | "new";
  last_year_premium: number;
  ytd_actual: number;    // current FY books booked Apr..Nov
  est_dec: number;       // estimated books Dec
  est_jan: number;       // estimated books Jan
  est_feb: number;       // estimated books Feb
  est_mar: number;       // estimated books Mar
  estimate_4mo: number;  // = est_dec + est_jan + est_feb + est_mar (derived)
  planned_premium: number;
  brokerage_pct: number;
  irdai_pct: number;     // signed brokerage-rate adjustment per IRDAI consultation paper
  conversion_pct: number;
  included: boolean;
};

const fourMo = (l: Partial<PlanLine>) =>
  (Number(l.est_dec) || 0) + (Number(l.est_jan) || 0) + (Number(l.est_feb) || 0) + (Number(l.est_mar) || 0);

export type ProductOpt = { id: string; code: string; name: string; brokerage_pct: number };

const L = (v: number | string) => <Money v={v} />;
// Effective brokerage rate after the IRDAI consultation-paper adjustment.
const effBrok = (l: PlanLine) => l.brokerage_pct * (1 + (l.irdai_pct || 0) / 100);

export default function AopBuilderClient({
  fiscalYear,
  basisYear,
  verticalName,
  initialLines,
  products,
  canEdit = true,
  businessUnitId,
  leftOut = [],
  priorBrokerage,
}: {
  fiscalYear: string;
  basisYear: string;
  verticalName: string;
  initialLines: PlanLine[];
  products: ProductOpt[];
  canEdit?: boolean;
  businessUnitId?: string;
  /** Last year's clients that are not in the saved plan. */
  leftOut?: PlanLine[];
  /** Brokerage actually earned last year: what growth is measured against. */
  priorBrokerage: number;
}) {
  const [lines, setLines] = useState<PlanLine[]>(initialLines);
  const [saved, setSaved] = useState(initialLines);
  const router = useRouter();
  const dirty = lines !== saved;
  useUnsaved(dirty);
  const missing = leftOut.filter((o) => !lines.some((l) => l.client_id === o.client_id && l.product_line_id === o.product_line_id));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Add-client form state
  const [showAdd, setShowAdd] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState<string | null>(null);
  const [nc, setNc] = useState({
    name: "",
    productId: products[0]?.id ?? "",
    premium: 500000,
    brokerage_pct: products[0]?.brokerage_pct ?? 11,
    irdai_pct: null as number | null, // null: taken from the consultation paper
    conversion_pct: 70,
    basis: "new" as "new" | "renewal",
  });

  function update(i: number, patch: Partial<PlanLine>) {
    setLines((ls) =>
      ls.map((l, idx) => {
        if (idx !== i) return l;
        const next = { ...l, ...patch };
        next.estimate_4mo = fourMo(next);
        // A line that follows the paper keeps following it when its rate or premium changes.
        if (patch.irdai_pct === undefined && followsPaper(l)) next.irdai_pct = paperPct(next);
        return next;
      })
    );
    setMsg(null);
  }
  function removeLine(i: number) {
    setLines((ls) => ls.filter((_, idx) => idx !== i));
    setMsg(null);
  }

  const totals = useMemo(() => {
    const lyBrok = priorBrokerage;
    let plPrem = 0, committedBrok = 0, pipelineBrok = 0, fyEstimate = 0, paper = 0;
    lines.forEach((l) => {
      fyEstimate += (l.ytd_actual || 0) + (l.estimate_4mo || 0);
      if (!l.included) return;
      plPrem += l.planned_premium;
      const brok = lineBrokerage(l);
      const counts = isCommitted(l);
      if (counts) { committedBrok += brok; paper += paperImpact(l); }
      else pipelineBrok += brok;
    });
    const growth = lyBrok > 0 ? ((committedBrok - lyBrok) / lyBrok) * 100 : 0;
    return { lyBrok, plPrem, committedBrok, pipelineBrok, growth, fyEstimate, paper };
  }, [lines, priorBrokerage]);

  // The consultation paper caps the rate of a product. Each line takes the cap by itself;
  // a different percentage can be entered for one line, or here for all lines of a product.
  const byProduct = useMemo(() => {
    const m = new Map<string, { code: string; lines: number; before: number; impact: number; pct: number | null; auto: boolean }>();
    lines.forEach((l) => {
      const r = m.get(l.product_line_id);
      const n = r ?? { code: l.product, lines: 0, before: 0, impact: 0, pct: l.irdai_pct || 0, auto: true };
      if (!followsPaper(l)) n.auto = false;
      if (r && r.pct !== (l.irdai_pct || 0)) n.pct = null; // its lines differ
      n.lines++;
      if (l.included && isCommitted(l)) { n.before += brokerageBefore(l); n.impact += paperImpact(l); }
      m.set(l.product_line_id, n);
    });
    return m;
  }, [lines]);
  function setProductPct(id: string, pct: number) {
    setLines((ls) => ls.map((l) => (l.product_line_id === id ? { ...l, irdai_pct: pct } : l)));
    setMsg(null);
  }
  /** Back to the paper for one product, or for the whole plan. */
  function followPaper(id?: string) {
    setLines((ls) => ls.map((l) => (!id || l.product_line_id === id ? { ...l, irdai_pct: paperPct(l) } : l)));
    setMsg(null);
  }
  /** A client carried forward follows the paper, or the percentage entered for its product. */
  const carry = (o: PlanLine) => {
    const p = byProduct.get(o.product_line_id);
    setLines((ls) => [...ls, { ...o, irdai_pct: p && !p.auto && p.pct !== null ? p.pct : o.irdai_pct }]);
    setMsg(null);
  };
  const ncPaper = nc.irdai_pct ?? paperPct({ product: products.find((p) => p.id === nc.productId)?.code ?? "", basis: nc.basis, planned_premium: nc.premium, brokerage_pct: nc.brokerage_pct });

  async function addClient() {
    if (!nc.name.trim()) { setAddMsg("Enter the client name"); return; }
    const prod = products.find((p) => p.id === nc.productId);
    if (!prod) { setAddMsg("Select a product"); return; }
    setAdding(true);
    setAddMsg(null);
    // 1) create (or find) the client in the master
    const res = await fetch("/api/aop/add-client", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: nc.name.trim(), business_unit_id: businessUnitId }),
    });
    const data = await res.json();
    setAdding(false);
    if (!res.ok) { setAddMsg(`${data.error}`); return; }
    // 2) add the plan line locally (persisted on Save)
    const dup = lines.some((l) => l.client_id === data.id && l.product_line_id === nc.productId);
    if (dup) { setAddMsg("This product is already in the plan for this client"); return; }
    setLines((ls) => [
      {
        client_id: data.id,
        product_line_id: nc.productId,
        client: data.name,
        product: prod.code,
        basis: nc.basis,
        last_year_premium: 0,
        ytd_actual: 0,
        est_dec: 0, est_jan: 0, est_feb: 0, est_mar: 0,
        estimate_4mo: 0,
        planned_premium: Number(nc.premium) || 0,
        brokerage_pct: Number(nc.brokerage_pct) || 0,
        irdai_pct: ncPaper,
        conversion_pct: Number(nc.conversion_pct) || 0,
        included: true,
      },
      ...ls,
    ]);
    setAddMsg(`✓ Added ${data.name}${data.created ? " (new client)" : " (existing)"}. Select Save AOP plan to retain it`);
    setNc((v) => ({ ...v, name: "", irdai_pct: null }));
    setMsg(null);
  }

  // ---- CSV upload (Revenue plan) -----------------------------------------
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  function downloadTemplate() {
    const header = "Client,Product,Basis,Premium,Brokerage%,IRDAI%,Conversion%";
    const sample = [
      "Client One Ltd,FIRE,renewal,4500000,11.5,,100",
      "Client Two Ltd,MOTOR,renewal,3800000,15,-20,100",
      "New Prospect Pvt Ltd,GMC,new,1200000,10,,65",
    ].join("\n");
    const codes = products.map((p) => p.code).join(" | ");
    downloadText("aop-revenue-template.csv", `${header}\n${sample}\n\n# Product codes: ${codes}\n# Basis: new | renewal\n# IRDAI%: leave empty to take it from the consultation paper`);
  }

  async function handleUpload(file: File) {
    setUploading(true);
    setMsg(null);
    try {
      const rows = parseCSV(await file.text()).filter((r) => pick(r, "client", "client name", "name"));
      if (!rows.length) { setMsg("No data was found in the file."); return; }

      const codeToId = new Map(products.map((p) => [p.code.toUpperCase(), p]));
      // Resolve (or create) each unique client in the master
      const names = [...new Set(rows.map((r) => pick(r, "client", "client name", "name")))];
      const nameToId = new Map<string, { id: string; name: string }>();
      for (const name of names) {
        const res = await fetch("/api/aop/add-client", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ client_name: name, business_unit_id: businessUnitId }),
        });
        const data = await res.json();
        if (res.ok) nameToId.set(name, { id: data.id, name: data.name });
      }

      const next = [...lines];
      let added = 0, updated = 0;
      const problems: string[] = [];
      rows.forEach((r, ix) => {
        const at = `line ${ix + 2}`;
        const cname = pick(r, "client", "client name", "name");
        const prod = codeToId.get(pick(r, "product", "product code").toUpperCase());
        const client = nameToId.get(cname);
        if (!prod || !client) { problems.push(`${at}: ${prod ? "client could not be added" : "product code not known"}`); return; }
        const cell = (...keys: string[]) => { const t = pick(r, ...keys); const v = num(t); if (t && v === null) problems.push(`${at}: “${t}” is not a number`); return v; };
        const ix0 = next.findIndex((l) => l.client_id === client.id && l.product_line_id === prod.id);
        const was = ix0 >= 0 ? next[ix0] : null;
        const b = pick(r, "basis").toLowerCase();
        const basis = b ? (b === "new" ? "new" : "renewal") : was?.basis ?? "renewal";
        // An empty cell keeps what the plan already says.
        const line: PlanLine = {
          last_year_premium: 0, ytd_actual: 0, est_dec: 0, est_jan: 0, est_feb: 0, est_mar: 0, estimate_4mo: 0, included: true,
          ...was,
          client_id: client.id,
          product_line_id: prod.id,
          client: client.name,
          product: prod.code,
          basis,
          planned_premium: cell("premium") ?? was?.planned_premium ?? 0,
          brokerage_pct: cell("brokerage%", "brokerage", "brok%") ?? was?.brokerage_pct ?? prod.brokerage_pct,
          irdai_pct: cell("irdai%", "irdai", "irdai_pct") ?? (was && !followsPaper(was) ? was.irdai_pct : NaN),
          conversion_pct: cell("conversion%", "conversion", "conv%") ?? was?.conversion_pct ?? (basis === "new" ? 70 : 100),
        };
        if (Number.isNaN(line.irdai_pct)) line.irdai_pct = paperPct(line);
        if (was) { next[ix0] = line; updated++; }
        else { next.unshift(line); added++; }
      });
      setLines(next);
      setMsg(`${problems.length ? "" : "✓ "}${added} added, ${updated} updated. Select Save AOP plan to retain them.${problems.length ? ` Check ${problems.slice(0, 4).join("; ")}${problems.length > 4 ? ` and ${problems.length - 4} more` : ""}.` : ""}`);
    } catch (e: any) {
      setMsg(`${e?.message ?? "The file could not be read"}`);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function save() {
    const sent = lines;
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/aop/save-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fiscal_year: fiscalYear, business_unit_id: businessUnitId, lines }),
    });
    const data = await res.json().catch(() => ({ error: "The server did not respond. Please try again." }));
    setSaving(false);
    if (res.ok) { setSaved(sent); router.refresh(); }
    setMsg(res.ok ? `✓ Saved ${data.lines} lines — committed brokerage ${formatCurrencyLakhs(Number(data.planned_brokerage))}` : `${data.error}`);
  }

  const inp = "num-plain w-[88px] rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[12px] text-right font-mono focus:border-navy outline-none";

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3">
        <Metric label={`${basisYear} FY Estimate`} value={L(totals.fyEstimate)} tone="navy" sub="Year-to-date actual and four-month estimate" />
        <Metric label="Planned Premium" value={L(totals.plPrem)} tone="navy" />
        <Metric label={`Committed Brokerage (${fiscalYear})`} value={L(totals.committedBrok)} tone="green" />
        <Metric label="Consultation Paper Impact" value={<Money v={totals.paper} plus />} tone={totals.paper < 0 ? "red" : "navy"} sub="Included in committed brokerage" />
        <Metric label="Pipeline (< 60%, excluded)" value={L(totals.pipelineBrok)} tone="gold" />
        <Metric
          label={`Growth vs ${basisYear}`}
          value={`${totals.growth >= 0 ? "+" : ""}${totals.growth.toFixed(1)}%`}
          tone={totals.growth >= 0 ? "green" : "red"}
        />
      </div>

      {(() => {
        const g = totals.growth;
        const stance =
          g < 5 ? { k: "Conservative", c: "var(--ink-text)", bg: "rgb(var(--navy-rgb) / 0.08)", d: "A renewals-led plan with low execution risk." }
          : g <= 18 ? { k: "Moderate", c: "var(--green)", bg: "rgb(var(--green-rgb) / 0.08)", d: "A balanced plan of renewals and measured new business." }
          : { k: "Ambitious", c: "var(--red)", bg: "rgb(var(--red-rgb) / 0.08)", d: "An ambitious plan that depends on new business and pipeline conversion." };
        return (
          <div className="rounded-xl border px-4 py-2.5 flex items-center gap-3" style={{ background: stance.bg, borderColor: `color-mix(in srgb, ${stance.c} 20%, transparent)` }}>
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md text-white" style={{ background: stance.c }}>
              {stance.k} plan
            </span>
            <span className="text-[12px] text-ink-muted">
              {stance.d} <span className="text-ink-subtle">({totals.growth >= 0 ? "+" : ""}{totals.growth.toFixed(1)}% vs {basisYear})</span>
            </span>
          </div>
        );
      })()}

      <Card>
        <CardHeader
          title={`${verticalName} — Client Plan`}
          tag={{ label: `${lines.length} lines`, tone: "navy" }}
          right={
            canEdit ? (
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUpload(f); }}
                />
                <button onClick={downloadTemplate}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-ink-muted text-[12px] font-semibold hover:bg-bg-alt"
                  title="Download CSV template">
                  Template
                </button>
                <button onClick={() => fileRef.current?.click()} disabled={uploading}
                  className="px-3 py-1.5 rounded-lg border border-navy/30 text-navy text-[12px] font-semibold hover:bg-navy/5 disabled:opacity-60">
                  {uploading ? "Importing…" : "Upload CSV"}
                </button>
                <button
                  onClick={() => { setShowAdd((s) => !s); setAddMsg(null); }}
                  className="px-3 py-1.5 rounded-lg border border-navy/30 text-navy text-[12px] font-semibold hover:bg-navy/5"
                >
                  {showAdd ? "Close" : "Add client"}
                </button>
                <button
                  onClick={save}
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-edred text-white text-[12px] font-semibold hover:bg-edred-600 disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Save AOP plan"}
                </button>
              </div>
            ) : (
              <span className="pill pill-navy">View only</span>
            )
          }
        />

        {showAdd && (
          <div className="px-4 py-3 border-b border-[var(--border)] bg-navy/[0.02]">
            <div className="grid grid-cols-2 lg:grid-cols-7 gap-2.5 items-end">
              <Field label="Client name" className="lg:col-span-2">
                <input
                  className="w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12px] focus:border-navy outline-none"
                  placeholder="New or existing client"
                  value={nc.name}
                  onChange={(e) => setNc((v) => ({ ...v, name: e.target.value }))}
                />
              </Field>
              <Field label="Product">
                <select
                  className="w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12px] focus:border-navy outline-none"
                  value={nc.productId}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    setNc((v) => ({ ...v, productId: e.target.value, brokerage_pct: p?.brokerage_pct ?? v.brokerage_pct }));
                  }}
                >
                  {products.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
                </select>
              </Field>
              <Field label="Basis">
                <select
                  className="w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12px] focus:border-navy outline-none"
                  value={nc.basis}
                  onChange={(e) => setNc((v) => ({ ...v, basis: e.target.value as "new" | "renewal" }))}
                >
                  <option value="new">New</option>
                  <option value="renewal">Renewal</option>
                </select>
              </Field>
              <Field label="Premium">
                <input type="number" className="w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12px] text-right font-mono focus:border-navy outline-none"
                  value={nc.premium} onChange={(e) => setNc((v) => ({ ...v, premium: Number(e.target.value) }))} />
              </Field>
              <Field label="Brokerage %">
                <input type="number" step="0.5" className="w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12px] text-right font-mono focus:border-navy outline-none"
                  value={nc.brokerage_pct} onChange={(e) => setNc((v) => ({ ...v, brokerage_pct: Number(e.target.value) }))} />
              </Field>
              <Field label="Consultation Paper %">
                <input type="number" step="0.5" title="Taken from the consultation paper. Enter a number to change it"
                  className="w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12px] text-right font-mono focus:border-navy outline-none"
                  value={ncPaper} onChange={(e) => setNc((v) => ({ ...v, irdai_pct: e.target.value === "" ? null : Number(e.target.value) }))} />
              </Field>
            </div>
            <div className="flex items-center gap-3 mt-2.5">
              <button onClick={addClient} disabled={adding}
                className="px-4 py-1.5 rounded-lg bg-navy text-white text-[12px] font-semibold hover:opacity-90 disabled:opacity-60">
                {adding ? "Adding…" : "Add to plan"}
              </button>
              {nc.basis === "new" && (
                <span className="text-[11px] text-ink-muted">New business counts only at conversion ≥ {AOP_CONV_THRESHOLD}%.</span>
              )}
              {addMsg && (
                <span className={`text-[11.5px] font-semibold ${addMsg.startsWith("✓") ? "text-edgreen" : "text-edred"}`}>{addMsg}</span>
              )}
            </div>
          </div>
        )}

        {canEdit && missing.length > 0 && (
          <details className="border-b border-[var(--border)] px-4 py-2.5 text-[12.5px]">
            <summary className="cursor-pointer font-semibold text-navy">{missing.length} of last year&apos;s {missing.length === 1 ? "clients is" : "clients are"} not in this plan</summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {missing.map((o) => (
                <button key={`${o.client_id}|${o.product_line_id}`} type="button" onClick={() => carry(o)} className="rounded-full border border-[var(--border)] px-2.5 py-1 text-[12px] text-ink-muted hover:border-navy hover:text-navy">
                  + {o.client} · {o.product} · {L(o.last_year_premium)}
                </button>
              ))}
            </div>
          </details>
        )}

        {lines.length > 0 && (
          <details className="border-b border-[var(--border)] px-4 py-2.5 text-[12.5px]">
            <summary className="cursor-pointer font-semibold text-navy">Consultation Paper Impact by product</summary>
            <p className="mt-2 max-w-[110ch] text-ink-muted">Taken from the IRDAI consultation paper of 23 September 2026 (Box 4A, distribution entities). It is a proposal and not yet in force. Where the brokerage rate is above the cap, the percentage brings it down to the cap.{canEdit && " Enter another percentage to change it for all lines of a product."}</p>
            {canEdit && lines.some((l) => !followsPaper(l)) && <button type="button" onClick={() => followPaper()} className="mt-2 rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy">Use the paper for all products</button>}
            <ul className="mt-2 space-y-0.5 text-ink-subtle">{[...byProduct.values()].filter((p) => PAPER_CAPS[p.code]?.note).map((p) => <li key={p.code}><b>{p.code}:</b> {PAPER_CAPS[p.code].note}.</li>)}</ul>
            <div className="mt-2 overflow-x-auto">
              <table className="fm-table">
                <thead><tr><th>Product</th><th className="r">Broker cap in the paper</th><th className="r">Lines</th><th className="r">Normal Brokerage</th><th className="r">Consultation Paper %</th><th className="r">Impact</th><th className="r">Brokerage after Impact</th></tr></thead>
                <tbody>
                  {[...byProduct].sort((a, b) => b[1].before - a[1].before).map(([id, p]) => (
                    <tr key={id}>
                      <td className="font-semibold">{p.code}</td>
                      <td className="r" title={PAPER_CAPS[p.code]?.note}>{capText(p.code)}</td>
                      <td className="r text-ink-muted">{p.lines}</td>
                      <td className="r">{L(p.before)}</td>
                      <td className="r">
                        <PctInput label={`Consultation Paper % for ${p.code}`} value={p.pct} disabled={!canEdit} onCommit={(v) => setProductPct(id, v)} />
                        <div className="mt-0.5 text-[11.5px] text-ink-subtle">{p.auto ? "From the paper" : canEdit ? <button type="button" onClick={() => followPaper(id)} className="font-semibold text-navy hover:underline">Use the paper</button> : "Entered"}</div>
                      </td>
                      <td className={`r ${p.impact < 0 ? "text-edred" : ""}`}>{p.impact ? <Money v={p.impact} plus /> : "—"}</td>
                      <td className="r font-semibold">{L(p.before + p.impact)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        <CardBody className="p-0 overflow-x-auto">
          <table className="fm-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Product</th>
                <th>Basis</th>
                <th className="r" title="Basis-year books (full year)">Prior-Year Business</th>
                <th className="r" title="Booked April to November. Filled with 8/12 of the policy premium until you enter the real figure">Apr–Nov</th>
                <th className="r" title="Estimated books December">Dec</th>
                <th className="r" title="Estimated books January">Jan</th>
                <th className="r" title="Estimated books February">Feb</th>
                <th className="r" title="Estimated books March">Mar</th>
                <th className="r" title="Full-year current estimate = YTD + Dec–Mar">FY Estimate</th>
                <th className="r">Planned Premium</th>
                <th className="r">Brokerage %</th>
                <th className="r" title="Change in brokerage rate under the IRDAI consultation paper, for example −20">Consultation Paper %</th>
                <th className="r" title="Brokerage rate after the consultation paper">Effective %</th>
                <th className="r" title="Change in this line's brokerage because of the consultation paper">Paper Impact</th>
                <th className="r">Conversion %</th>
                <th className="r">Brokerage</th>
                <th>Included</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const eff = effBrok(l);
                const brok = lineBrokerage(l), impact = paperImpact(l);
                const fyEst = (l.ytd_actual || 0) + fourMo(l);
                const counts = isCommitted(l);
                const sm = `num-plain w-[74px] rounded-md border border-[var(--border)] bg-card px-1.5 py-1 text-[12px] text-right font-mono focus:border-navy outline-none${canEdit ? "" : " opacity-60"}`;
                return (
                  <tr key={`${l.client_id}|${l.product_line_id}`} className={l.included ? "" : "opacity-40"}>
                    <td className="whitespace-nowrap font-semibold">{l.client}</td>
                    <td className="text-[11.5px] text-ink-muted">{l.product}</td>
                    <td>
                      <span className={`pill ${l.basis === "new" ? "pill-gold" : "pill-navy"}`}>
                        {l.basis === "new" ? "New" : "Renewal"}
                      </span>
                    </td>
                    <td className="r text-ink-subtle">{L(l.last_year_premium)}</td>
                    <td className="r">
                      <input type="number" className={sm} value={l.ytd_actual} disabled={!canEdit}
                        onChange={(e) => update(i, { ytd_actual: Number(e.target.value) })} />
                    </td>
                    <td className="r">
                      <input type="number" className={sm} value={l.est_dec} disabled={!canEdit}
                        onChange={(e) => update(i, { est_dec: Number(e.target.value) })} />
                    </td>
                    <td className="r">
                      <input type="number" className={sm} value={l.est_jan} disabled={!canEdit}
                        onChange={(e) => update(i, { est_jan: Number(e.target.value) })} />
                    </td>
                    <td className="r">
                      <input type="number" className={sm} value={l.est_feb} disabled={!canEdit}
                        onChange={(e) => update(i, { est_feb: Number(e.target.value) })} />
                    </td>
                    <td className="r">
                      <input type="number" className={sm} value={l.est_mar} disabled={!canEdit}
                        onChange={(e) => update(i, { est_mar: Number(e.target.value) })} />
                    </td>
                    <td className="r font-semibold text-navy">{L(fyEst)}</td>
                    <td className="r">
                      <input type="number" className={inp} value={l.planned_premium} disabled={!canEdit}
                        onChange={(e) => update(i, { planned_premium: Number(e.target.value) })} />
                    </td>
                    <td className="r">
                      <input type="number" step="0.5" disabled={!canEdit}
                        className="num-plain w-14 rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[12px] text-right font-mono focus:border-navy outline-none"
                        value={l.brokerage_pct}
                        onChange={(e) => update(i, { brokerage_pct: Number(e.target.value) })} />
                    </td>
                    <td className="r">
                      <input type="number" step="0.5" disabled={!canEdit}
                        className={`num-plain w-14 rounded-md border px-2 py-1 text-[12px] text-right font-mono focus:border-navy outline-none ${
                          l.irdai_pct ? "border-edpurple/50 bg-edpurple-50/40" : "border-[var(--border)] bg-card"
                        }`}
                        value={l.irdai_pct}
                        onChange={(e) => update(i, { irdai_pct: Number(e.target.value) })} />
                    </td>
                    <td className={`r font-mono text-[11.5px] ${l.irdai_pct ? "text-edpurple font-semibold" : "text-ink-subtle"}`}>
                      {eff.toFixed(2)}%
                    </td>
                    <td className={`r ${!impact || !counts ? "text-ink-subtle" : impact < 0 ? "text-edred" : ""}`}>{impact ? <Money v={impact} plus /> : "—"}</td>
                    <td className="r">
                      <input type="number"
                        className={`num-plain w-14 rounded-md border px-2 py-1 text-[12px] text-right font-mono focus:border-navy outline-none ${
                          l.basis === "new" && !counts ? "border-edred bg-edred-50" : "border-[var(--border)] bg-card"
                        }`}
                        value={l.conversion_pct}
                        onChange={(e) => update(i, { conversion_pct: Number(e.target.value) })}
                        disabled={!canEdit || l.basis === "renewal"} />
                    </td>
                    <td className={`r font-semibold ${counts ? "text-edgreen" : "text-ink-subtle line-through"}`}>
                      {L(brok)}
                    </td>
                    <td>
                      <input type="checkbox" checked={l.included} disabled={!canEdit}
                        onChange={(e) => update(i, { included: e.target.checked })}
                        className="w-4 h-4 accent-navy" />
                    </td>
                    <td className="r">
                      {canEdit && (
                        <button onClick={() => removeLine(i)} className="text-ink-subtle hover:text-edred text-[14px] leading-none px-1" title="Remove">×</button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {lines.length === 0 && (
                <tr>
                  <td colSpan={19} className="text-center text-ink-subtle py-6">
                    {canEdit ? "No clients added. Select Add client to begin the plan." : "The Business Head has not entered a plan."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {msg && (
        <div className={`text-[12.5px] font-semibold rounded-lg px-4 py-2.5 ${
          msg.startsWith("✓") ? "bg-edgreen-50 text-edgreen border border-edgreen/20" : "bg-edred-50 text-edred border border-edred/20"
        }`}>
          {msg}
        </div>
      )}
      <p className="text-[11px] text-ink-muted">
        For each client: <b>Apr–Nov</b> books (8/12 of the policy premium until you enter the real figure) + the <b>Dec / Jan / Feb / Mar</b> monthly estimates give the current-year <b>FY estimate</b> — your planning basis.
        Set <b>Planned Premium</b> for {fiscalYear}, the <b>Brokerage %</b>, and the <b>Consultation Paper %</b>, which changes that rate (−20 turns 15% into 12%) and is taken from the paper's broker cap; brokerage is computed on the <b>effective</b> rate. Renewal brokerage always counts; new business counts only when
        conversion ≥ {AOP_CONV_THRESHOLD}%.{canEdit && " Add new clients with “Add client” (saved to the master list), then Save."}
      </p>
    </div>
  );
}

/** The cap as the paper gives it, with new business where it differs. */
const capText = (code: string) => {
  const c = PAPER_CAPS[code?.toUpperCase()];
  return !c ? "Not in the paper" : c.fresh === c.renewal ? `${c.renewal}%` : `${c.renewal}%, new ${c.fresh}%`;
};

/** Shows "Varies" while a product's lines differ, and applies a number once it is complete. */
function PctInput({ label, value, disabled, onCommit }: { label: string; value: number | null; disabled: boolean; onCommit: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const v = Number(text);
    if (text !== null && text.trim() !== "" && Number.isFinite(v) && v >= -100 && v <= 100 && v !== value) onCommit(v);
    setText(null);
  };
  return (
    <input aria-label={label} inputMode="decimal" disabled={disabled} placeholder="Varies" value={text ?? (value === null ? "" : String(value))}
      onChange={(e) => setText(e.target.value.replace("−", "-"))} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()}
      className="w-20 rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[12px] text-right font-mono focus:border-navy outline-none disabled:opacity-60" />
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-1">{label}</div>
      {children}
    </div>
  );
}

function Metric({ label, value, tone, sub }: { label: string; value: React.ReactNode; tone: "navy" | "green" | "gold" | "red"; sub?: React.ReactNode }) {
  const color = { navy: "text-navy", green: "text-edgreen", gold: "text-gold", red: "text-edred" }[tone];
  return (
    <Card>
      <CardBody className="py-3">
        <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
        <div className={`font-mono text-[19px] font-bold mt-0.5 ${color}`}>{value}</div>
        {sub && <div className="text-[11px] text-ink-muted mt-0.5">{sub}</div>}
      </CardBody>
    </Card>
  );
}
