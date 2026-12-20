"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SEGMENTS, type Segment, type Stance } from "@/components/market/market-opportunity-client";
import OpportunityGeo from "@/components/market/opportunity-geo";
import type { SegEcon } from "@/lib/sales/geo";

/* ============================================================================
 * Go-to-Market Playbook — the new businesses Edme is building across the group.
 * One Edme Platform, three legal entities, three go-to-market motions.
 * A single capture scenario (Conservative / Moderate / Aggressive) drives every
 * tab, so the headline % is the same everywhere. Illustrative, not a forecast.
 * ========================================================================== */

type Tab = "opportunities" | "geo" | "value" | "target" | "model" | "financials";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "opportunities", label: "Market opportunities", icon: "🗺️" },
  { key: "geo", label: "Geography", icon: "📍" },
  { key: "value", label: "Why these markets", icon: "🧭" },
  { key: "target", label: "Target market", icon: "🎯" },
  { key: "model", label: "Business model", icon: "✨" },
  { key: "financials", label: "Financials", icon: "📈" },
];

/* --------------------------------------------------- entities & attribution */

type CompanyKey = "EIBL" | "ESPL" | "EGCL";
const COMPANIES: { key: CompanyKey; name: string; blurb: string }[] = [
  { key: "EIBL", name: "Edme Insurance Brokers Limited", blurb: "Retail & SME embedded broking" },
  { key: "ESPL", name: "Edme Services Private Limited", blurb: "Affinity, groups & aggregator distribution" },
  { key: "EGCL", name: "Edme Global Capital IFSC Private Limited", blurb: "Reinsurer-backed specialty & global programmes" },
];

// How Edme reaches each market — three go-to-market motions, keyed by segment name.
const MOTION_OF: Record<string, "embedded" | "aggregator" | "programme"> = {
  "Creator Economy": "embedded", "Gig & Platform Workers": "embedded", "EV & Rooftop Solar": "embedded",
  "SME Embedded": "embedded", "Cyber & UPI Scam": "embedded", "Pet & Companion Animal": "embedded",
  "Women & Femtech Health": "embedded", "Study-Abroad & Edtech": "embedded", "Cold Chain & Perishables": "embedded",
  "Senior & Elder Care": "aggregator", "Climate & Parametric Agri": "aggregator", "Migrant & Blue-Collar": "aggregator",
  "Mental Health & Wellness": "aggregator", "Distributor-AI": "aggregator",
  "Specialty / Parametric": "programme", "Drone & Commercial UAV": "programme", "Space & NewSpace": "programme",
  "Green Hydrogen & BESS": "programme", "Esports & Gaming": "programme", "Semiconductor & Deep-Tech Fabs": "programme",
};
const motionOf = (name: string): "embedded" | "aggregator" | "programme" => MOTION_OF[name] ?? "embedded";

// Each motion runs under one group entity — embedded in EIBL, aggregator in ESPL,
// reinsurer-backed programmes in EGCL. So company follows the motion.
const MOTION_COMPANY: Record<"embedded" | "aggregator" | "programme", CompanyKey> = {
  embedded: "EIBL", aggregator: "ESPL", programme: "EGCL",
};
const companyOf = (name: string): CompanyKey => MOTION_COMPANY[motionOf(name)];

// Business owner (the P&L desk that owns the line) within each entity.
const OWNER_OF: Record<string, string> = {
  // EIBL
  "Creator Economy": "Consumer & Creator Desk", "Women & Femtech Health": "Consumer & Creator Desk",
  "Pet & Companion Animal": "Consumer & Creator Desk", "Study-Abroad & Edtech": "Consumer & Creator Desk",
  "Gig & Platform Workers": "Mobility & Energy Desk", "EV & Rooftop Solar": "Mobility & Energy Desk",
  "SME Embedded": "SME & Digital Desk", "Cyber & UPI Scam": "SME & Digital Desk", "Cold Chain & Perishables": "SME & Digital Desk",
  // ESPL
  "Senior & Elder Care": "Affinity & Care Desk", "Mental Health & Wellness": "Affinity & Care Desk",
  "Climate & Parametric Agri": "Rural & Workforce Desk", "Migrant & Blue-Collar": "Rural & Workforce Desk",
  "Distributor-AI": "Distribution-AI Desk",
  // EGCL
  "Specialty / Parametric": "Specialty & Parametric Desk", "Drone & Commercial UAV": "Specialty & Parametric Desk",
  "Green Hydrogen & BESS": "Deep-Tech & Energy Desk", "Semiconductor & Deep-Tech Fabs": "Deep-Tech & Energy Desk",
  "Space & NewSpace": "Deep-Tech & Energy Desk", "Esports & Gaming": "Emerging Risks Desk",
};
const ownerOf = (name: string): string => OWNER_OF[name] ?? "Edme Desk";

/* ------------------------------------------------------------ capture model */

// Target capture of each market's addressable pool, by ambition. One scenario is
// chosen at the top and drives every tab, so the headline % is identical throughout.
const CAPTURE: { key: string; label: string; short: string; share: number }[] = [
  { key: "cons", label: "Conservative · 4%", short: "Conservative", share: 0.04 },
  { key: "mod", label: "Moderate · 7%", short: "Moderate", share: 0.07 },
  { key: "aggr", label: "Aggressive · 10%", short: "Aggressive", share: 0.1 },
];

type OppRow = {
  seg: Segment; revenue: number; cost: number; profit: number; margin: number;
  costToHit: number; paybackMo: number; roi: number;
};

// Ambition changes economics, not just scale: a more aggressive capture means
// spending ahead of revenue (distribution, tech, brand), so cost-to-serve rises
// and near-term margin compresses. Anchored 4%→0.90, 7%→1.00, 10%→1.25 so the
// operating margin differs across Conservative / Moderate / Aggressive.
function costMultForShare(share: number): number {
  if (share <= 0.04) return 0.9;
  if (share <= 0.07) return 0.9 + ((share - 0.04) / 0.03) * 0.1; // 0.90 → 1.00
  if (share <= 0.1) return 1.0 + ((share - 0.07) / 0.03) * 0.25; // 1.00 → 1.25
  return 1.25 + (share - 0.1) * 2; // beyond aggressive
}

// P&L + cost-to-hit for one market at a chosen capture share. All ₹ Cr.
export function oppEconomics(seg: Segment, share: number): OppRow {
  const revenue = (seg.pool * share * seg.brokPct) / 100; // captured brokerage
  const cost = (revenue * seg.costPct * costMultForShare(share)) / 100; // cost-to-serve rises with ambition
  const profit = revenue - cost;
  const margin = revenue > 0 ? profit / revenue : 0;
  const fixedBuild = seg.white ? 1.5 : 0.8;
  const costToHit = fixedBuild + 0.3 * revenue;
  const paybackMo = profit > 0 ? costToHit / (profit / 12) : Infinity;
  const roi = costToHit > 0 ? profit / costToHit : 0;
  return { seg, revenue, cost, profit, margin, costToHit, paybackMo, roi };
}

type TabProps = { segs: Segment[]; share: number; scenarioLabel: string };

/* ---------------------------------------------------------------- shell --- */

export default function AiDistributorsClient() {
  const [tab, setTab] = useState<Tab>("opportunities");
  const [companyKey, setCompanyKey] = useState<"ALL" | CompanyKey>("ALL");
  const [ownerKey, setOwnerKey] = useState<string>("ALL");
  const [captureKey, setCaptureKey] = useState("mod");
  const [customPct, setCustomPct] = useState("");

  const customShare = customPct !== "" && !isNaN(Number(customPct)) ? Number(customPct) / 100 : null;
  const share = customShare ?? (CAPTURE.find((c) => c.key === captureKey)?.share ?? 0.07);
  const scenarioLabel = customShare !== null ? "Custom" : (CAPTURE.find((c) => c.key === captureKey)?.short ?? "Moderate");

  // Owners available under the selected company.
  const ownerOptions = useMemo(() => {
    const names = SEGMENTS.filter((s) => companyKey === "ALL" || companyOf(s.name) === companyKey).map((s) => ownerOf(s.name));
    return Array.from(new Set(names));
  }, [companyKey]);

  // Markets in scope after the Company + Business-owner filters.
  const segs = useMemo(
    () =>
      SEGMENTS.filter(
        (s) =>
          (companyKey === "ALL" || companyOf(s.name) === companyKey) &&
          (ownerKey === "ALL" || ownerOf(s.name) === ownerKey)
      ),
    [companyKey, ownerKey]
  );

  const company = COMPANIES.find((c) => c.key === companyKey);
  const scopeName = companyKey === "ALL" ? "Edme Platform" : company!.name;
  const scopeSub =
    companyKey === "ALL"
      ? `All three Edme entities · ${segs.length} new-business markets`
      : `${company!.key} · ${company!.blurb} · ${segs.length} markets`;

  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;

  return (
    <Card>
      <CardHeader
        title="🚀 Go-to-Market Playbook"
        tag={{ label: "Opportunities · Value · Model · Financials", tone: "navy" }}
        right={<span className="text-[10.5px] text-ink-subtle">which markets to hit · what each costs · the P&amp;L</span>}
      />
      <CardBody>
        {/* Scope banner — the Edme Platform umbrella + current entity */}
        <div className="rounded-xl border border-navy/25 bg-gradient-to-r from-navy/[0.06] via-card to-edgreen/[0.06] px-4 py-3 mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2.5">
            <span className="text-[22px] leading-none">🏢</span>
            <div>
              <div className="text-[9.5px] uppercase tracking-wider font-bold text-ink-subtle">Showing</div>
              <div className="text-[16px] font-extrabold text-navy leading-tight">{scopeName}</div>
              <div className="text-[10.5px] text-ink-muted leading-tight">
                {scopeSub}
                {ownerKey !== "ALL" && <> · <b className="text-navy">{ownerKey}</b></>}
              </div>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2 rounded-lg bg-edgreen/10 border border-edgreen/25 px-3 py-1.5">
            <span className="text-[9.5px] uppercase tracking-wider font-bold text-edgreen">Capture scenario</span>
            <span className="text-[13px] font-extrabold text-edgreen font-mono">{scenarioLabel} · {pct(share)}</span>
          </div>
        </div>

        {/* Controls — Company · Business owner · Capture scenario */}
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3 mb-4">
          <SelectCtl
            label="Company"
            value={companyKey}
            onChange={(v) => { setCompanyKey(v as "ALL" | CompanyKey); setOwnerKey("ALL"); }}
            options={[{ v: "ALL", l: "Edme Platform · all entities" }, ...COMPANIES.map((c) => ({ v: c.key, l: `${c.key} · ${c.name}` }))]}
          />
          <SelectCtl
            label="Business owner"
            value={ownerKey}
            onChange={setOwnerKey}
            options={[{ v: "ALL", l: "All owners" }, ...ownerOptions.map((o) => ({ v: o, l: o }))]}
          />
          <div>
            <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle mb-1">Capture ambition</div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-[var(--border)] overflow-hidden text-[11px] font-semibold">
                {CAPTURE.map((c) => (
                  <button key={c.key} onClick={() => { setCaptureKey(c.key); setCustomPct(""); }}
                    className={`px-2.5 py-1.5 transition ${customShare === null && captureKey === c.key ? "bg-navy text-white" : "bg-card text-ink-muted hover:text-navy"}`}>
                    {c.label}
                  </button>
                ))}
              </div>
              <div className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${customShare !== null ? "border-navy bg-navy/[0.06]" : "border-[var(--border)]"}`}>
                <input
                  type="number" min={0} max={100} step={0.5} value={customPct}
                  onChange={(e) => setCustomPct(e.target.value)}
                  placeholder="manual"
                  className="w-[56px] bg-transparent outline-none text-navy placeholder:text-ink-subtle placeholder:font-normal"
                />
                <span className="text-ink-subtle">%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex flex-wrap gap-2 mb-4">
          {TABS.map((t) => {
            const on = tab === t.key;
            return (
              <button key={t.key} onClick={() => setTab(t.key)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition inline-flex items-center gap-1.5 ${on ? "bg-navy text-white border-navy" : "bg-card text-ink-muted border-[var(--border)] hover:border-navy hover:text-navy"}`}>
                <span>{t.icon}</span>{t.label}
              </button>
            );
          })}
        </div>

        {segs.length === 0 ? (
          <div className="rounded-xl border border-[var(--border)] bg-bg-alt/40 px-4 py-10 text-center text-[12px] text-ink-muted">
            No markets in scope for this selection. Reset the Company or Business-owner filter.
          </div>
        ) : (
          <>
            {tab === "opportunities" && <MarketOpportunitiesTab segs={segs} share={share} scenarioLabel={scenarioLabel} />}
            {tab === "geo" && <GeographyTab segs={segs} share={share} scenarioLabel={scenarioLabel} />}
            {tab === "value" && <ValueTab segs={segs} share={share} scenarioLabel={scenarioLabel} />}
            {tab === "target" && <TargetMarketTab segs={segs} share={share} scenarioLabel={scenarioLabel} />}
            {tab === "model" && <ModelTab segs={segs} share={share} scenarioLabel={scenarioLabel} />}
            {tab === "financials" && <FinancialsTab segs={segs} share={share} scenarioLabel={scenarioLabel} />}
          </>
        )}
      </CardBody>
    </Card>
  );
}

/* -------------------------------------------------- MARKET OPPORTUNITIES --- */

function MarketOpportunitiesTab({ segs, share, scenarioLabel }: TabProps) {
  const [whiteOnly, setWhiteOnly] = useState(false);

  const { rows, tot } = useMemo(() => {
    const all = segs.filter((s) => (whiteOnly ? s.white : true)).map((s) => oppEconomics(s, share));
    all.sort((a, b) => b.seg.pool - a.seg.pool);
    const paybackRank = new Map(
      [...all].sort((a, b) => a.paybackMo - b.paybackMo).map((r, i) => [r.seg.name, i])
    );
    all.forEach((r) => ((r as any).rank = paybackRank.get(r.seg.name) ?? 99));
    const tot = all.reduce(
      (a, r) => ({
        pool: a.pool + r.seg.pool, revenue: a.revenue + r.revenue, cost: a.cost + r.cost,
        profit: a.profit + r.profit, costToHit: a.costToHit + r.costToHit,
      }),
      { pool: 0, revenue: 0, cost: 0, profit: 0, costToHit: 0 }
    );
    return { rows: all, tot };
  }, [segs, share, whiteOnly]);

  const totMargin = tot.revenue > 0 ? tot.profit / tot.revenue : 0;
  const totPayback = tot.profit > 0 ? tot.costToHit / (tot.profit / 12) : 0;
  const cr = (v: number) => `₹${v.toFixed(1)} Cr`;
  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
  const mo = (v: number) => (isFinite(v) ? `${v.toFixed(1)} mo` : "—");

  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-1">Every market we can hit — the P&amp;L and what it costs to get in.</div>
      <p className="text-[11px] text-ink-muted mb-3 leading-snug">
        Each market&apos;s captured brokerage, cost-to-serve and operating profit at the <b>{scenarioLabel} · {pct(share)}</b> capture of its addressable pool, plus the <b>cost required to hit the market</b> (build + go-to-market) and how fast that pays back. Ranked fastest-payback first. Illustrative planning figures.
      </p>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted cursor-pointer">
          <input type="checkbox" checked={whiteOnly} onChange={(e) => setWhiteOnly(e.target.checked)} className="accent-navy" />
          White-space only
        </label>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        <BigKpi value={cr(tot.revenue)} label="captured brokerage" sub={`${rows.length} markets @ ${pct(share)} of pool`} tone="navy" />
        <BigKpi value={cr(tot.cost)} label="cost-to-serve" sub="service + desk + AI" tone="red" />
        <BigKpi value={cr(tot.profit)} label="operating profit" sub={`${pct(totMargin)} blended margin`} tone="green" />
        <BigKpi value={cr(tot.costToHit)} label="cost to hit all markets" sub="build + go-to-market" tone="gold" />
        <BigKpi value={mo(totPayback)} label="blended payback" sub="on the entry cost" tone="navy" />
      </div>

      {/* P&L table */}
      <div className="rounded-xl border border-[var(--border)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="bg-bg-alt/50 text-ink-subtle text-[10px] uppercase tracking-wider">
                <th className="text-left py-2 px-3 font-bold">Market opportunity</th>
                <th className="text-right py-2 px-3 font-bold">Pool</th>
                <th className="text-right py-2 px-3 font-bold">Revenue</th>
                <th className="text-right py-2 px-3 font-bold">Cost-to-serve</th>
                <th className="text-right py-2 px-3 font-bold">Op profit</th>
                <th className="text-right py-2 px-3 font-bold">Margin</th>
                <th className="text-right py-2 px-3 font-bold">Cost to hit</th>
                <th className="text-right py-2 px-3 font-bold">Payback</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.seg.name} className="border-t border-[var(--border-2)] hover:bg-navy/[0.025]">
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5">
                      {(r as any).rank < 3 && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-edgreen/15 text-edgreen">#{(r as any).rank + 1} to profit</span>}
                      <span className="font-semibold text-ink">{r.seg.name}</span>
                      {r.seg.white && <span className="text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold">White-space</span>}
                    </div>
                    <div className="text-[10px] text-ink-subtle leading-snug">{companyOf(r.seg.name)} · {ownerOf(r.seg.name)} · brok {r.seg.brokPct}%</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-ink-subtle">{cr(r.seg.pool)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-navy font-semibold">{cr(r.revenue)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-edred">{cr(r.cost)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-edgreen font-semibold">{cr(r.profit)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-gold">{pct(r.margin)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-ink font-semibold">{cr(r.costToHit)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-navy">{mo(r.paybackMo)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-navy/20 bg-navy/[0.03] font-bold">
                <td className="py-2.5 px-3 text-navy">{rows.length} markets</td>
                <td className="py-2.5 px-3 text-right font-mono text-ink-subtle">{cr(tot.pool)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-navy">{cr(tot.revenue)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-edred">{cr(tot.cost)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-edgreen">{cr(tot.profit)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-gold">{pct(totMargin)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-ink">{cr(tot.costToHit)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-navy">{mo(totPayback)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <p className="text-[10px] text-ink-subtle mt-2 leading-snug">
        Pool = addressable premium pool (₹ Cr). Revenue = pool × capture × brokerage %. Cost-to-serve = revenue × the market&apos;s cost ratio. Cost to hit = a fixed build ({`white-space ₹1.5 Cr, else ₹0.8 Cr`}) + 30% of captured revenue for go-to-market; payback = cost to hit ÷ monthly operating profit. Illustrative — each market needs insurer/reinsurer capacity and IRDAI approval.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------- GEOGRAPHY --- */

function GeographyTab({ segs, share, scenarioLabel }: TabProps) {
  const rows: SegEcon[] = segs.map((s) => {
    const e = oppEconomics(s, share);
    return { name: s.name, pool: s.pool, white: s.white, revenue: e.revenue, cost: e.cost, profit: e.profit };
  });
  const sharePct = `${(share * 100).toFixed(0)}%`;
  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-1">Where the opportunity sits — untapped market &amp; captured brokerage by state.</div>
      <p className="text-[11px] text-ink-muted mb-3 leading-snug">
        The {segs.length} markets&apos; opportunity spread across India at the <b>{scenarioLabel} · {sharePct}</b> capture — each market indexed to where it concentrates (EV &amp; solar to the west, agri to the heartland, deep-tech to the south). Click a state to see its opportunity and top target markets. Illustrative.
      </p>
      <OpportunityGeo rows={rows} scenarioLabel={scenarioLabel} sharePct={sharePct} />
    </div>
  );
}

/* ---------------------------------------------------------------- VALUE --- */

function ValueTab({ segs, share, scenarioLabel }: TabProps) {
  const cr = (v: number) => `₹${v.toFixed(0)} Cr`;
  const cr1 = (v: number) => `₹${v.toFixed(1)} Cr`;
  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;

  const rows = segs.map((s) => oppEconomics(s, share));
  const pool = rows.reduce((a, r) => a + r.seg.pool, 0);
  const revenue = rows.reduce((a, r) => a + r.revenue, 0);
  const cost = rows.reduce((a, r) => a + r.cost, 0);
  const profit = revenue - cost;
  const margin = revenue > 0 ? profit / revenue : 0;
  const whiteCount = segs.filter((s) => s.white).length;
  const whiteProfit = rows.filter((r) => r.seg.white).reduce((a, r) => a + r.profit, 0);

  const cards = [
    { label: "Addressable pool", value: `₹${(pool / 1000).toFixed(1)}k Cr`, sub: `premium across ${segs.length} markets we can enter`, tone: "navy" as const },
    { label: "Captured brokerage", value: cr(revenue), sub: `at the ${scenarioLabel} ${pct(share)} capture of each pool`, tone: "green" as const },
    { label: "Operating profit", value: cr(profit), sub: `${pct(margin)} blended margin after cost-to-serve`, tone: "gold" as const },
    { label: "White-space markets", value: String(whiteCount), sub: `~${cr(whiteProfit)} profit no insurer targets yet`, tone: "red" as const },
  ];

  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-3">Why these markets — a bigger, newer pool than Edme&apos;s book today.</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-[var(--border)] p-3.5 bg-gradient-to-br from-white to-bg-alt/40">
            <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">{c.label}</div>
            <div className={`font-mono text-[30px] font-extrabold leading-tight ${toneText(c.tone)}`}>{c.value}</div>
            <p className="text-[11px] text-ink-muted mt-1 leading-snug">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 text-[11.5px] text-ink-muted bg-navy/[0.04] rounded-lg px-3 py-2.5 leading-relaxed">
        Across <b>{segs.length} new markets</b> — from the creator economy and gig workers to EV &amp; solar, SME-embedded, cyber, parametric agri and white-space lines like space, green hydrogen and migrant cover — the addressable premium pool is <b className="text-navy">₹{(pool / 1000).toFixed(1)}k Cr</b>. Capturing the <b>{scenarioLabel} {pct(share)}</b> is <b className="text-edgreen">{cr1(revenue)}</b> of brokerage and <b className="text-edgreen">{cr1(profit)}</b> of operating profit at a <b>{pct(margin)}</b> blended margin. The edge is distribution — embed at the point of need, co-design with reinsurers, and keep cost-to-serve low with AI.
      </div>

      <div className="mt-4 rounded-xl border border-[var(--border)] overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-[var(--border)] text-[12.5px] font-bold text-navy bg-bg-alt/40">Where the value concentrates — top markets by operating profit</div>
        <table className="w-full text-[12px]">
          <tbody>
            {[...rows].sort((a, b) => b.profit - a.profit).slice(0, 6).map((r) => (
              <tr key={r.seg.name} className="border-b border-[var(--border-2)] last:border-0">
                <td className="py-2 px-3.5 align-top w-[40%]">
                  <span className="font-semibold text-ink">{r.seg.name}</span>
                  {r.seg.white && <span className="ml-1.5 text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold">White-space</span>}
                </td>
                <td className="py-2 px-3.5 align-top text-ink-muted">pool {cr(r.seg.pool)} · brok {r.seg.brokPct}% · <b className="text-edgreen font-mono">{cr1(r.profit)}</b> profit · <b className="text-gold font-mono">{pct(r.margin)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-ink-subtle mt-2 leading-snug">Illustrative planning figures at the {scenarioLabel} {pct(share)} capture; each market needs insurer/reinsurer capacity and IRDAI approval. The full P&amp;L across every market is in the Target market tab.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- MODEL --- */

const MOTIONS: { key: "embedded" | "aggregator" | "programme"; name: string; note: string; how: string; featured?: boolean }[] = [
  { key: "embedded", name: "Embedded", note: "sold at the point of need, inside a partner's checkout, app or dashboard", how: "Edme earns brokerage on each policy placed in-journey; the partner takes a revenue-share, servicing is API-automated.", featured: true },
  { key: "aggregator", name: "Aggregator-led", note: "distributed through employers, FPOs, unions, platforms & Edme's own AI distribution", how: "A sponsor (employer / FPO / platform) co-funds a base tier; Edme earns brokerage at volume with a low cost-to-serve.", },
  { key: "programme", name: "Programme / specialty", note: "reinsurer-backed programmes placed direct to sponsors & enterprises", how: "Edme designs the programme and places capacity with reinsurers, earning placement brokerage on large sums insured.", },
];

// The operating model behind every new line.
const DRS = [
  { icon: "✏️", t: "Design", body: "Write the cover with a reinsurer around what the customer wants fixed." },
  { icon: "🛒", t: "Run", body: "Issue at the point of need, inside a brand&apos;s own journey." },
  { icon: "🔧", t: "Service", body: "Repair, replace or pay out with AI-led claims. No claim form." },
];

// The new businesses Edme is building — premium, outcome-sold products.
type NewBiz = { icon: string; t: string; body: string; co: CompanyKey };
const NB_FEATURED: NewBiz[] = [
  { icon: "🏍️", t: "Two-wheeler accidental damage", body: "Fixed-price, cashless repair in place of own-damage cover. Sold with the vehicle.", co: "EIBL" },
  { icon: "✈️", t: "Trip & shipment protection", body: "Built into the booking. Pays automatically on delay, cancellation or loss.", co: "EGCL" },
];
const NB_GRID: NewBiz[] = [
  { icon: "🔆", t: "Rooftop solar", body: "Damage and output shortfall", co: "EIBL" },
  { icon: "🔋", t: "EV batteries", body: "After the maker&apos;s warranty", co: "EIBL" },
  { icon: "🏠", t: "Home contents", body: "Monthly, with the lease", co: "EIBL" },
  { icon: "🐾", t: "Pet care", body: "Vet bills in a subscription", co: "EIBL" },
  { icon: "🎥", t: "Creator equipment", body: "Through the membership", co: "EIBL" },
  { icon: "🛵", t: "Gig workers", body: "Cover per day worked", co: "ESPL" },
  { icon: "🧑‍🌾", t: "Parametric agri", body: "Rainfall & yield auto-payout", co: "ESPL" },
  { icon: "👵", t: "Elder & home care", body: "OPD-led, subscription wrap", co: "ESPL" },
  { icon: "🛰️", t: "Space & NewSpace", body: "Launch, in-orbit & payload", co: "EGCL" },
  { icon: "💧", t: "Green hydrogen & BESS", body: "Build & business-interruption", co: "EGCL" },
  { icon: "🚁", t: "Drone & UAV", body: "Hull, payload & liability", co: "EGCL" },
  { icon: "🏭", t: "Semiconductor fabs", body: "Equipment-breakdown & BI", co: "EGCL" },
];

function ModelTab({ segs, share, scenarioLabel }: TabProps) {
  const cr = (v: number) => `₹${v.toFixed(1)} Cr`;
  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
  const eco = segs.map((s) => ({ seg: s, ...oppEconomics(s, share) }));
  const scopeCos = new Set(segs.map((s) => companyOf(s.name)));
  const motionsShown = MOTIONS.filter((m) => eco.some((e) => motionOf(e.seg.name) === m.key));
  const featured = NB_FEATURED.filter((p) => scopeCos.has(p.co));
  const grid = NB_GRID.filter((p) => scopeCos.has(p.co));

  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-0.5">The new businesses Edme is building — and how each one earns.</div>
      <p className="text-[11px] text-ink-muted mb-4 leading-snug">Outcome-sold cover, co-designed with reinsurers and distributed where the need arises. Economics at the <b>{scenarioLabel} · {pct(share)}</b> capture.</p>

      {/* Operating model — Design / Run / Service */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        {DRS.map((d, i) => (
          <div key={d.t} className="relative rounded-2xl border border-navy/20 p-4 bg-gradient-to-br from-navy/[0.05] to-transparent overflow-hidden">
            <span className="absolute -right-2 -top-3 text-[64px] font-black text-navy/[0.06] leading-none select-none">{i + 1}</span>
            <div className="text-[22px] leading-none">{d.icon}</div>
            <div className="text-[14px] font-extrabold text-navy mt-1.5">{d.t}</div>
            <div className="text-[11px] text-ink-muted leading-snug mt-1" dangerouslySetInnerHTML={{ __html: d.body }} />
          </div>
        ))}
      </div>

      {/* Three motions */}
      <div className="text-[12.5px] font-bold text-navy mb-2">One group, three go-to-market motions — each run under its own entity.</div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {motionsShown.map((m) => {
          const grp = eco.filter((e) => motionOf(e.seg.name) === m.key);
          const income = grp.reduce((a, e) => a + e.revenue, 0);
          const cost = grp.reduce((a, e) => a + e.cost, 0);
          const profit = income - cost;
          const margin = income > 0 ? profit / income : 0;
          const brok = grp.length ? grp.reduce((a, e) => a + e.seg.brokPct, 0) / grp.length : 0;
          const topMarkets = [...grp].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
          return (
            <div key={m.key} className={`rounded-2xl border p-4 ${m.featured ? "border-navy/40 bg-gradient-to-br from-navy/[0.06] to-edgreen/[0.04]" : "border-[var(--border)] bg-gradient-to-br from-white to-bg-alt/40"}`}>
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-extrabold text-navy">{m.name}</span>
                <span className="text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-navy/10 text-navy">{MOTION_COMPANY[m.key]}</span>
                {m.featured && <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-navy text-white">Biggest</span>}
                <span className="ml-auto text-[10px] font-mono text-ink-subtle">{grp.length} markets · ~{brok.toFixed(1)}% brok</span>
              </div>
              <p className="text-[10.5px] text-ink-muted mt-1 leading-snug">{m.note}</p>
              <div className="mt-2.5 space-y-1">
                {topMarkets.map((e) => (
                  <div key={e.seg.name} className="flex items-baseline justify-between gap-2 text-[11.5px] border-b border-[var(--border-2)] last:border-0 py-1">
                    <span className="text-ink-subtle truncate">{e.seg.name}</span>
                    <span className="font-mono font-semibold text-ink text-right">{cr(e.revenue)}</span>
                  </div>
                ))}
                {grp.length > topMarkets.length && (
                  <div className="text-[10px] text-ink-subtle pt-0.5">+{grp.length - topMarkets.length} more</div>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-[var(--border)]">
                <MiniKpi value={cr(income)} label="income" tone="navy" />
                <MiniKpi value={cr(profit)} label="op profit" tone="green" />
                <MiniKpi value={pct(margin)} label="margin" tone="gold" />
              </div>
              <p className="text-[10px] text-ink-subtle mt-2.5 leading-snug">{m.how}</p>
            </div>
          );
        })}
      </div>

      {/* New-business catalogue */}
      {(featured.length > 0 || grid.length > 0) && (
        <div className="mt-5">
          <div className="text-[12.5px] font-bold text-navy mb-2">New-business catalogue — sell the outcome, insurance sits behind it.</div>
          {featured.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-2.5">
              {featured.map((p) => (
                <div key={p.t} className="rounded-2xl p-4 text-white relative overflow-hidden" style={{ background: "linear-gradient(135deg, #1C3687, #2a4ba0 55%, #0f7a5a)" }}>
                  <span className="absolute right-3 top-3 text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/15">{p.co}</span>
                  <div className="text-[20px]">{p.icon}</div>
                  <div className="text-[13px] font-extrabold mt-1">{p.t}</div>
                  <div className="text-[10.5px] text-white/85 mt-0.5 leading-snug" dangerouslySetInnerHTML={{ __html: p.body }} />
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {grid.map((p) => (
              <div key={p.t} className="rounded-xl border border-[var(--border)] p-2.5 hover:border-navy hover:shadow-sm transition bg-card">
                <div className="flex items-center justify-between">
                  <span className="text-[15px]">{p.icon}</span>
                  <span className="text-[8px] font-bold uppercase tracking-wider text-ink-subtle">{p.co}</span>
                </div>
                <div className="text-[11px] font-bold text-navy mt-1 leading-tight">{p.t}</div>
                <div className="text-[9.5px] text-ink-muted mt-0.5 leading-snug" dangerouslySetInnerHTML={{ __html: p.body }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* How a rupee splits */}
      <div className="mt-5 rounded-2xl border border-[var(--border)] p-4 bg-gradient-to-br from-white to-bg-alt/40">
        <div className="text-[12px] font-bold text-navy mb-2">How ₹100 of a programme&apos;s price splits</div>
        <div className="h-4 w-full rounded overflow-hidden flex">
          <div className="h-full bg-gold" style={{ width: "20%" }} title="Brand / platform ₹20" />
          <div className="h-full bg-[#7888aa]" style={{ width: "62%" }} title="Risk cover & service ₹62" />
          <div className="h-full bg-ink" style={{ width: "18%" }} title="Edme as programme manager ₹18" />
        </div>
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-[11px]">
          <SplitRow color="#D68910" label="Brand or platform" v="₹20" />
          <SplitRow color="#7888aa" label="Risk cover and service" v="₹62" />
          <SplitRow color="#1a2233" label="Edme as programme manager" v="₹18" />
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-[var(--border)] bg-bg-alt/40 p-3 text-[11px] text-ink-muted leading-relaxed">
        <b className="text-navy">The same across all three:</b> Edme keeps a brokerage share on every policy placed, co-designs cover with insurers/reinsurers, and keeps cost-to-serve low with AI-led onboarding, servicing and claims intake. The mix of motions — embedded at the point of need, sponsored through aggregators, and reinsurer-backed programmes — is what lets one platform address {SEGMENTS.length} very different markets across three entities. Illustrative, modeled at the {scenarioLabel} {pct(share)} capture.
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- FINANCIALS --- */

function FinancialsTab({ segs, share, scenarioLabel }: TabProps) {
  const cr = (v: number) => `₹${v.toFixed(1)} Cr`;
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

  // Ramp from today's toehold to the selected scenario as the target.
  const ramp: { label: string; share: number }[] = [
    { label: "Today", share: 0.015 },
    { label: "Year 1", share: Math.max(0.015, +(share * 0.45).toFixed(4)) },
    { label: "Year 2", share: Math.max(0.015, +(share * 0.75).toFixed(4)) },
    { label: `Target · ${scenarioLabel}`, share },
  ];
  const series = ramp.map(({ label, share: sh }) => {
    const income = segs.reduce((a, s) => a + oppEconomics(s, sh).revenue, 0);
    const profit = segs.reduce((a, s) => a + oppEconomics(s, sh).profit, 0);
    return { label, income, profit, share: sh };
  });
  const first = series[0], last = series[series.length - 1];

  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-1">From a toehold today to {cr(last.income)} of brokerage income and {cr(last.profit)} operating profit at target.</div>
      <p className="text-[11px] text-ink-muted mb-3 leading-snug">As Edme ramps capture of these markets&apos; pools from {pct(first.share)} today to the <b>{scenarioLabel} {pct(last.share)}</b> target. Illustrative planning figures across {segs.length} markets in scope.</p>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-4">
        <BigKpi value={cr(last.income)} label="brokerage income at target" sub={`at ${pct(last.share)} capture of the pools`} tone="navy" />
        <BigKpi value={cr(last.profit)} label="operating profit at target" sub="after cost-to-serve, before entry cost" tone="green" />
        <BigKpi value={cr(first.income)} label="income at today's toehold" sub={`just ${pct(first.share)} capture today`} tone="gold" />
      </div>

      <div className="rounded-xl border border-[var(--border)] p-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-ink-muted mb-1">
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-edred" />Income (₹ Cr)</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-[2px] bg-ink" />Operating profit</span>
          <span className="ml-auto text-ink-subtle">capture ramp to the {scenarioLabel} target — modeled</span>
        </div>
        <TrajectoryChart cats={series.map((s) => s.label)} income={series.map((s) => s.income)} profit={series.map((s) => s.profit)} />
      </div>
      <p className="text-[10px] text-ink-subtle mt-2 leading-snug">Income and operating profit scale with the capture share across the {segs.length} markets in scope; the ramp assumes {series.map((s) => `${s.label} ${pct(s.share)}`).join(" · ")}. Operating profit is before one-time market-entry costs (see the Market opportunities tab). Illustrative planning figures.</p>
    </div>
  );
}

function TrajectoryChart({ cats, income, profit }: { cats: string[]; income: number[]; profit: number[] }) {
  const W = 620, H = 260, padL = 28, padR = 16, padT = 20, padB = 28;
  const vals = [...income, ...profit];
  const maxV = Math.max(...vals), minV = Math.min(...vals, 0);
  const range = maxV - minV || 1;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const y = (v: number) => padT + (maxV - v) / range * plotH;
  const bw = plotW / cats.length;
  const barW = bw * 0.42;
  const zeroY = y(0);
  const pts = profit.map((p, i) => [padL + bw * i + bw / 2, y(p)] as const);
  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 280 }}>
      <line x1={padL} x2={W - padR} y1={zeroY} y2={zeroY} stroke="var(--border)" strokeWidth="1" />
      {income.map((v, i) => {
        const x = padL + bw * i + bw / 2 - barW / 2;
        const top = v >= 0 ? y(v) : zeroY;
        const h = Math.abs(y(v) - zeroY);
        return (
          <g key={i}>
            <rect x={x} y={top} width={barW} height={Math.max(1, h)} rx="3" fill="#ED1B2F" opacity={0.85} />
            <text x={x + barW / 2} y={top - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1C3687">{v.toFixed(1)}</text>
            <text x={padL + bw * i + bw / 2} y={H - 8} textAnchor="middle" fontSize="9.5" fill="#7888aa">{cats[i]}</text>
          </g>
        );
      })}
      <path d={linePath} fill="none" stroke="#111" strokeWidth="2" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p[0]} cy={p[1]} r="3.5" fill="#fff" stroke="#111" strokeWidth="2" />
          <text x={p[0]} y={profit[i] >= 0 ? p[1] - 8 : p[1] + 14} textAnchor="middle" fontSize="10" fontWeight="700" fill={profit[i] < 0 ? "#ED1B2F" : "#111"}>{profit[i].toFixed(1)}</text>
        </g>
      ))}
    </svg>
  );
}

/* ------------------------------------------------------------ TARGET MKT -- */

const STANCE_ORDER: Stance[] = ["Aggressive", "Moderate", "Conservative"];

function TargetMarketTab({ segs, share, scenarioLabel }: TabProps) {
  const cr = (v: number) => `₹${v.toFixed(1)} Cr`;
  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;

  const rows = segs.map((s) => {
    const e = oppEconomics(s, share);
    return { market: s.name, sub: s.scope, stance: s.stance, white: !!s.white, income: e.revenue, cost: e.cost, profit: e.profit, margin: e.margin };
  }).sort((a, b) => b.income - a.income);

  const tot = rows.reduce((a, r) => ({ income: a.income + r.income, cost: a.cost + r.cost, profit: a.profit + r.profit }), { income: 0, cost: 0, profit: 0 });
  const totMargin = tot.income > 0 ? tot.profit / tot.income : 0;
  const top = rows.slice(0, 10);
  const maxIncome = Math.max(...top.map((r) => r.income), 1);

  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-1">Where Edme earns — a P&amp;L across every target market.</div>
      <p className="text-[11px] text-ink-muted mb-3 leading-snug">Modeled at the {scenarioLabel} {pct(share)} capture of each market&apos;s addressable pool. Cost-to-serve is distribution, servicing and AI; operating profit is income less that cost. Illustrative planning figures.</p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <BigKpi value={cr(tot.income)} label="total brokerage income" sub={`across ${rows.length} target markets`} tone="navy" />
        <BigKpi value={cr(tot.cost)} label="cost-to-serve" sub="distribution + servicing + AI" tone="red" />
        <BigKpi value={cr(tot.profit)} label="operating profit" sub={`at the ${scenarioLabel} ${pct(share)} capture`} tone="green" />
        <BigKpi value={pct(totMargin)} label="operating margin" sub="blended across the book" tone="gold" />
      </div>

      <div className="rounded-xl border border-[var(--border)] p-3.5 mb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-ink-muted mb-3">
          <span className="text-[12.5px] font-bold text-navy mr-1">Income → cost &amp; profit</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-edred/80" />Cost-to-serve</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-edgreen" />Operating profit</span>
          <span className="ml-auto text-ink-subtle">top 10 markets · bars scale to the largest&apos;s income</span>
        </div>
        <div className="space-y-3">
          {top.map((r) => {
            const w = (r.income / maxIncome) * 100;
            const costPct = r.income > 0 ? (r.cost / r.income) * 100 : 0;
            return (
              <div key={r.market}>
                <div className="flex items-baseline justify-between text-[11.5px] mb-1">
                  <span className="font-semibold text-ink">{r.market}</span>
                  <span className="text-ink-subtle">income <b className="text-navy font-mono">{cr(r.income)}</b> · profit <b className="text-edgreen font-mono">{cr(r.profit)}</b> · <b className="text-gold font-mono">{pct(r.margin)}</b></span>
                </div>
                <div className="h-6 rounded-md bg-bg-alt/60 overflow-hidden" style={{ width: `${w}%`, minWidth: "40%" }}>
                  <div className="h-full flex">
                    <div className="h-full bg-edred/80 flex items-center" style={{ width: `${costPct}%` }}>
                      <span className="text-[9.5px] text-white font-mono font-bold pl-1.5 truncate">{cr(r.cost)}</span>
                    </div>
                    <div className="h-full bg-edgreen flex items-center justify-end" style={{ width: `${100 - costPct}%` }}>
                      <span className="text-[9.5px] text-white font-mono font-bold pr-1.5 truncate">{cr(r.profit)}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border)] overflow-hidden">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="bg-bg-alt/50 text-ink-subtle text-[10px] uppercase tracking-wider">
              <th className="text-left py-2 px-3.5 font-bold">Target market</th>
              <th className="text-right py-2 px-3.5 font-bold">Income</th>
              <th className="text-right py-2 px-3.5 font-bold">Cost-to-serve</th>
              <th className="text-right py-2 px-3.5 font-bold">Op profit</th>
              <th className="text-right py-2 px-3.5 font-bold">Margin</th>
            </tr>
          </thead>
          <tbody>
            {STANCE_ORDER.map((st) => {
              const grp = rows.filter((r) => r.stance === st);
              if (!grp.length) return null;
              return (
                <GroupRows key={st} stance={st} grp={grp} cr={cr} pct={pct} />
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-navy/20 bg-navy/[0.03] font-bold">
              <td className="py-2.5 px-3.5 text-navy">All {rows.length} markets</td>
              <td className="py-2.5 px-3.5 text-right font-mono text-navy">{cr(tot.income)}</td>
              <td className="py-2.5 px-3.5 text-right font-mono text-edred">{cr(tot.cost)}</td>
              <td className="py-2.5 px-3.5 text-right font-mono text-edgreen">{cr(tot.profit)}</td>
              <td className="py-2.5 px-3.5 text-right font-mono text-gold">{pct(totMargin)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-[10px] text-ink-subtle mt-2 leading-snug">Illustrative planning figures at the {scenarioLabel} {pct(share)} capture; grouped by ambition (stance). Each market needs insurer/reinsurer capacity and IRDAI approval. Use the Market opportunities tab to see entry cost &amp; payback.</p>
    </div>
  );
}

type TMGroupRow = { market: string; sub: string; white: boolean; income: number; cost: number; profit: number; margin: number };
function GroupRows({ stance, grp, cr, pct }: { stance: Stance; grp: TMGroupRow[]; cr: (v: number) => string; pct: (v: number) => string }) {
  const gi = grp.reduce((a, r) => ({ income: a.income + r.income, cost: a.cost + r.cost, profit: a.profit + r.profit }), { income: 0, cost: 0, profit: 0 });
  const tone = stance === "Aggressive" ? "text-edred" : stance === "Moderate" ? "text-gold" : "text-navy";
  return (
    <>
      <tr className="bg-bg-alt/30">
        <td className={`py-1.5 px-3.5 text-[10px] uppercase tracking-wider font-bold ${tone}`}>{stance} · {grp.length}</td>
        <td className="py-1.5 px-3.5 text-right font-mono text-[10.5px] text-ink-subtle">{cr(gi.income)}</td>
        <td className="py-1.5 px-3.5 text-right font-mono text-[10.5px] text-ink-subtle">{cr(gi.cost)}</td>
        <td className="py-1.5 px-3.5 text-right font-mono text-[10.5px] text-ink-subtle">{cr(gi.profit)}</td>
        <td className="py-1.5 px-3.5 text-right font-mono text-[10.5px] text-ink-subtle">{pct(gi.income > 0 ? gi.profit / gi.income : 0)}</td>
      </tr>
      {grp.map((r) => (
        <tr key={r.market} className="border-t border-[var(--border-2)]">
          <td className="py-2.5 px-3.5">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-ink">{r.market}</span>
              {r.white && <span className="text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold">White-space</span>}
            </div>
            <div className="text-[10px] text-ink-subtle leading-snug">{r.sub}</div>
          </td>
          <td className="py-2.5 px-3.5 text-right font-mono text-navy font-semibold">{cr(r.income)}</td>
          <td className="py-2.5 px-3.5 text-right font-mono text-edred">{cr(r.cost)}</td>
          <td className="py-2.5 px-3.5 text-right font-mono text-edgreen font-semibold">{cr(r.profit)}</td>
          <td className="py-2.5 px-3.5 text-right font-mono text-gold font-semibold">{pct(r.margin)}</td>
        </tr>
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- bits --- */

function SelectCtl({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { v: string; l: string }[] }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle mb-1">{label}</div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-[200px] rounded-lg border border-[var(--border)] bg-card text-ink text-[12px] font-semibold px-2.5 py-1.5 outline-none focus:border-navy transition"
      >
        {options.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </select>
    </div>
  );
}

function toneText(tone: "navy" | "green" | "gold" | "red") {
  return { navy: "text-navy", green: "text-edgreen", gold: "text-gold", red: "text-edred" }[tone];
}
function MiniKpi({ value, label, tone }: { value: string; label: string; tone: "navy" | "green" | "gold" | "red" }) {
  return (
    <div>
      <div className={`font-mono text-[14px] font-bold ${toneText(tone)}`}>{value}</div>
      <div className="text-[9px] text-ink-subtle leading-tight">{label}</div>
    </div>
  );
}
function BigKpi({ value, label, sub, tone }: { value: string; label: string; sub: string; tone: "navy" | "green" | "gold" | "red" }) {
  return (
    <div className="rounded-xl border border-[var(--border)] p-3.5 bg-gradient-to-br from-white to-bg-alt/40">
      <div className={`font-mono text-[26px] font-extrabold leading-tight ${toneText(tone)}`}>{value}</div>
      <div className="text-[12px] font-semibold text-ink mt-0.5">{label}</div>
      <div className="text-[10.5px] text-ink-muted mt-0.5 leading-snug">{sub}</div>
    </div>
  );
}
function SplitRow({ color, label, v }: { color: string; label: string; v: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: color }} />
      <span className="text-ink-muted flex-1">{label}</span>
      <span className="font-mono font-bold text-ink">{v}</span>
    </div>
  );
}
