"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Stat, { Figure, Stats } from "@/components/ui/stat";
import { SEGMENTS, type Segment, type Stance } from "@/components/market/market-opportunity-client";
import OpportunityGeo from "@/components/market/opportunity-geo";
import { HEAD, Untapped } from "@/components/market/parts";
import type { SegEcon } from "@/lib/sales/geo";

/* ============================================================================
 * Go-to-Market Playbook — the new businesses Edme is building across the group.
 * One Edme Platform, three legal entities, three go-to-market motions.
 * A single capture scenario (Conservative / Moderate / Ambitious) drives every
 * tab, so the headline % is the same everywhere. Illustrative, not a forecast.
 * ========================================================================== */

type Tab = "opportunities" | "geo" | "value" | "target" | "model" | "financials";

const TABS: { id: Tab; label: string }[] = [
  { id: "opportunities", label: "Market opportunities" },
  { id: "geo", label: "Geography" },
  { id: "value", label: "Why these markets" },
  { id: "target", label: "Target market" },
  { id: "model", label: "Business model" },
  { id: "financials", label: "Financials" },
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
  { key: "aggr", label: "Ambitious · 10%", short: "Ambitious", share: 0.1 },
];

type OppRow = {
  seg: Segment; revenue: number; cost: number; profit: number; margin: number;
  costToHit: number; paybackMo: number; roi: number;
};

// Ambition changes economics, not just scale: a more aggressive capture means
// spending ahead of revenue (distribution, tech, brand), so cost-to-serve rises
// and near-term margin compresses. Anchored 4%→0.90, 7%→1.00, 10%→1.25 so the
// operating margin differs across Conservative / Moderate / Ambitious.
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
        title="Go-to-Market Playbook"
        tag={{ label: "Opportunities · Value · Model · Financials" }}
        right={<span className="text-[12px] text-ink-subtle">priority markets, entry cost and P&amp;L</span>}
      />
      <CardBody>
        {/* What is shown: the Edme Platform umbrella or one entity, and the capture */}
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <div className="text-[12.5px] text-ink-muted">Showing</div>
            <div className="font-serif text-[18px] font-semibold leading-snug text-ink">{scopeName}</div>
            <div className="text-[12.5px] leading-snug text-ink-muted">
              {scopeSub}
              {ownerKey !== "ALL" && <> · <b className="text-ink">{ownerKey}</b></>}
            </div>
          </div>
          <div className="text-[12.5px] text-ink-muted">Capture scenario <span className="ml-1 font-mono text-[14px] font-semibold text-ink">{scenarioLabel} · {pct(share)}</span></div>
        </div>

        {/* Controls — Company · Business owner · Capture scenario */}
        <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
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
            <div className="mb-1 text-[12.5px] text-ink-muted">Capture ambition</div>
            <div className="flex flex-wrap items-center gap-2">
              <Choice label="Capture ambition" value={customShare !== null ? "" : captureKey} options={CAPTURE.map((c) => ({ id: c.key, label: c.label }))} onChange={(k) => { setCaptureKey(k); setCustomPct(""); }} />
              <label className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${customShare !== null ? "border-navy" : "border-[var(--border)]"}`}>
                <input
                  type="number" min={0} max={100} step={0.5} value={customPct}
                  onChange={(e) => setCustomPct(e.target.value)}
                  placeholder="manual" aria-label="Capture, percent"
                  className="w-[56px] bg-transparent text-ink outline-none placeholder:font-normal placeholder:text-ink-subtle"
                />
                <span className="text-ink-subtle">%</span>
              </label>
            </div>
          </div>
        </div>

        <div className="mb-6"><Choice label="View" value={tab} options={TABS} onChange={(k) => setTab(k)} /></div>

        {segs.length === 0 ? (
          <div className="rounded-[10px] border border-[var(--border)] px-4 py-10 text-center text-[12.5px] text-ink-muted">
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
      <Lead title="Accessible markets: P&amp;L and entry cost">
        Each market&apos;s captured brokerage, cost-to-serve and operating profit at the <b>{scenarioLabel} · {pct(share)}</b> capture of its addressable pool, plus the <b>cost required to enter the market</b> (build + go-to-market) and how fast that pays back. Ranked fastest-payback first. Illustrative planning figures.
      </Lead>

      <label className="mb-3 inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-semibold text-ink-muted">
        <input type="checkbox" checked={whiteOnly} onChange={(e) => setWhiteOnly(e.target.checked)} className="accent-navy" />
        Untapped only
      </label>

      <Stats className="mb-5">
        <Stat big label="Captured brokerage" value={cr(tot.revenue)} sub={`${rows.length} markets at ${pct(share)} of the pool`} />
        <Stat big label="Cost to serve" value={cr(tot.cost)} sub="Service, desk and AI" />
        <Stat big label="Operating profit" value={cr(tot.profit)} sub={`${pct(totMargin)} blended margin`} />
        <Stat big label="Entry cost, all markets" value={cr(tot.costToHit)} sub="Build and go-to-market" />
        <Stat big label="Blended payback" value={mo(totPayback)} sub="On the entry cost" />
      </Stats>

      {/* P&L table */}
      <div className={FRAME}>
        <table className="fm-table">
          <thead>
            <tr>
              <th>Market opportunity</th>
              <th className="r">Pool</th>
              <th className="r">Revenue</th>
              <th className="r">Cost-to-serve</th>
              <th className="r">Operating profit</th>
              <th className="r">Margin</th>
              <th className="r">Entry cost</th>
              <th className="r">Payback</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.seg.name}>
                <td>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-ink">{r.seg.name}</span>
                    {(r as any).rank < 3 && <span className="pill pill-navy">#{(r as any).rank + 1} to profit</span>}
                    {r.seg.white && <Untapped />}
                  </div>
                  <div className="text-[12px] leading-snug text-ink-subtle">{companyOf(r.seg.name)} · {ownerOf(r.seg.name)} · brokerage {r.seg.brokPct}%</div>
                </td>
                <td className="r text-ink-muted">{cr(r.seg.pool)}</td>
                <td className="r font-semibold">{cr(r.revenue)}</td>
                <td className="r">{cr(r.cost)}</td>
                <td className="r font-semibold">{cr(r.profit)}</td>
                <td className="r text-ink-muted">{pct(r.margin)}</td>
                <td className="r">{cr(r.costToHit)}</td>
                <td className="r">{mo(r.paybackMo)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className={TOTAL}>
              <td>{rows.length} markets</td>
              <td className="r">{cr(tot.pool)}</td>
              <td className="r">{cr(tot.revenue)}</td>
              <td className="r">{cr(tot.cost)}</td>
              <td className="r">{cr(tot.profit)}</td>
              <td className="r">{pct(totMargin)}</td>
              <td className="r">{cr(tot.costToHit)}</td>
              <td className="r">{mo(totPayback)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={FOOT}>
        Pool = addressable premium pool (₹ Cr). Revenue = pool × capture × brokerage %. Cost-to-serve = revenue × the market&apos;s cost ratio. Entry cost = a fixed build ({`untapped ₹1.5 Cr, else ₹0.8 Cr`}) + 30% of captured revenue for go-to-market; payback = entry cost ÷ monthly operating profit. Illustrative — each market needs insurer/reinsurer capacity and IRDAI approval.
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
      <Lead title="Opportunity by state: untapped market and captured brokerage">
        The {segs.length} markets&apos; opportunity spread across India at the <b>{scenarioLabel} · {sharePct}</b> capture — each market indexed to where it concentrates (EV &amp; solar to the west, agri to the heartland, deep-tech to the south). Select a state to view its opportunity and top target markets. Illustrative.
      </Lead>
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
    { label: "Addressable pool", value: `₹${(pool / 1000).toFixed(1)}k Cr`, sub: `premium across ${segs.length} accessible markets` },
    { label: "Captured brokerage", value: cr(revenue), sub: `at the ${scenarioLabel} ${pct(share)} capture of each pool` },
    { label: "Operating profit", value: cr(profit), sub: `${pct(margin)} blended margin after cost-to-serve` },
    { label: "Untapped markets", value: String(whiteCount), sub: `about ${cr(whiteProfit)} profit in segments not yet served` },
  ];

  return (
    <div>
      <Lead title="Rationale: a larger and newer premium pool than Edme&apos;s current business" />
      <Stats>{cards.map((c) => <Stat key={c.label} big {...c} />)}</Stats>

      <p className="mt-4 max-w-[120ch] text-[12.5px] leading-relaxed text-ink-muted">
        Across <b>{segs.length} new markets</b> — from the creator economy and gig workers to EV &amp; solar, SME-embedded, cyber, parametric agri and untapped lines like space, green hydrogen and migrant cover — the addressable premium pool is <b className="text-ink">₹{(pool / 1000).toFixed(1)}k Cr</b>. Capturing the <b>{scenarioLabel} {pct(share)}</b> is <b className="text-ink">{cr1(revenue)}</b> of brokerage and <b className="text-ink">{cr1(profit)}</b> of operating profit at a <b>{pct(margin)}</b> blended margin. The advantage lies in distribution at the point of need, product design with reinsurers and an AI-enabled, low cost to serve.
      </p>

      <h4 className={`${HEAD} mb-2 mt-5`}>Leading markets by operating profit</h4>
      <div className={FRAME}>
        <table className="fm-table">
          <tbody>
            {[...rows].sort((a, b) => b.profit - a.profit).slice(0, 6).map((r) => (
              <tr key={r.seg.name}>
                <td className="w-[40%]">
                  <span className="mr-1.5 font-semibold text-ink">{r.seg.name}</span>
                  {r.seg.white && <Untapped />}
                </td>
                <td className="text-ink-muted">pool {cr(r.seg.pool)} · brokerage {r.seg.brokPct}% · <b className="font-mono text-ink">{cr1(r.profit)}</b> profit · <b className="font-mono text-ink">{pct(r.margin)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={FOOT}>Illustrative planning figures at the {scenarioLabel} {pct(share)} capture; each market needs insurer/reinsurer capacity and IRDAI approval. The full P&amp;L across every market is in the Target market tab.</p>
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
  { t: "Design", body: "Write the cover with a reinsurer around what the customer wants fixed." },
  { t: "Run", body: "Issue at the point of need, inside a brand's own journey." },
  { t: "Service", body: "Repair, replace or pay out with AI-led claims. No claim form." },
];

// The new businesses Edme is building — premium, outcome-sold products.
type NewBiz = { t: string; body: string; co: CompanyKey };
const NB_FEATURED: NewBiz[] = [
  { t: "Two-wheeler accidental damage", body: "Fixed-price, cashless repair in place of own-damage cover. Sold with the vehicle.", co: "EIBL" },
  { t: "Trip & shipment protection", body: "Built into the booking. Pays automatically on delay, cancellation or loss.", co: "EGCL" },
];
const NB_GRID: NewBiz[] = [
  { t: "Rooftop solar", body: "Damage and output shortfall", co: "EIBL" },
  { t: "EV batteries", body: "After the maker's warranty", co: "EIBL" },
  { t: "Home contents", body: "Monthly, with the lease", co: "EIBL" },
  { t: "Pet care", body: "Vet bills in a subscription", co: "EIBL" },
  { t: "Creator equipment", body: "Through the membership", co: "EIBL" },
  { t: "Gig workers", body: "Cover per day worked", co: "ESPL" },
  { t: "Parametric agri", body: "Rainfall & yield auto-payout", co: "ESPL" },
  { t: "Elder & home care", body: "OPD-led, subscription wrap", co: "ESPL" },
  { t: "Space & NewSpace", body: "Launch, in-orbit & payload", co: "EGCL" },
  { t: "Green hydrogen & BESS", body: "Build & business-interruption", co: "EGCL" },
  { t: "Drone & UAV", body: "Hull, payload & liability", co: "EGCL" },
  { t: "Semiconductor fabs", body: "Equipment-breakdown & BI", co: "EGCL" },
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
      <Lead title="The new businesses Edme is building — and how each one earns.">Outcome-sold cover, co-designed with reinsurers and distributed where the need arises. Economics at the <b>{scenarioLabel} · {pct(share)}</b> capture.</Lead>

      {/* Operating model — Design / Run / Service */}
      <div className="mb-6 grid gap-px overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--border-2)] sm:grid-cols-3">
        {DRS.map((d, i) => (
          <div key={d.t} className="bg-card p-4">
            <div className="text-[14px] font-semibold text-ink"><span className="mr-1.5 font-mono text-ink-subtle">{i + 1}</span>{d.t}</div>
            <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{d.body}</p>
          </div>
        ))}
      </div>

      {/* Three motions */}
      <h4 className={`${HEAD} mb-2`}>One group, three go-to-market motions — each run under its own entity.</h4>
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
            <div key={m.key} className="flex flex-col rounded-[10px] border border-[var(--border)] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold text-ink">{m.name}</span>
                <span className="pill pill-plain">{MOTION_COMPANY[m.key]}</span>
                {m.featured && <span className="pill pill-navy">Biggest</span>}
                <span className="ml-auto font-mono text-[12px] text-ink-subtle">{grp.length} markets · ~{brok.toFixed(1)}% brokerage</span>
              </div>
              <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{m.note}</p>
              <div className="mt-2.5 divide-y divide-[var(--border-2)] text-[12.5px]">
                {topMarkets.map((e) => (
                  <div key={e.seg.name} className="flex items-baseline justify-between gap-2 py-1.5">
                    <span className="truncate text-ink-muted">{e.seg.name}</span>
                    <span className="text-right font-mono font-semibold text-ink">{cr(e.revenue)}</span>
                  </div>
                ))}
                {grp.length > topMarkets.length && (
                  <div className="py-1.5 text-ink-subtle">+{grp.length - topMarkets.length} more</div>
                )}
              </div>
              <div className="mt-auto grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-3">
                <Figure label="Income" value={cr(income)} />
                <Figure label="Op profit" value={cr(profit)} />
                <Figure label="Margin" value={pct(margin)} />
              </div>
              <p className="mt-2.5 text-[12px] leading-snug text-ink-subtle">{m.how}</p>
            </div>
          );
        })}
      </div>

      {/* New-business catalogue */}
      {(featured.length > 0 || grid.length > 0) && (
        <div className="mt-6">
          <h4 className={`${HEAD} mb-2`}>New-business catalogue — sell the outcome, insurance sits behind it.</h4>
          {featured.length > 0 && <div className="mb-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">{featured.map((p) => <Product key={p.t} p={p} />)}</div>}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">{grid.map((p) => <Product key={p.t} p={p} />)}</div>
        </div>
      )}

      {/* How a rupee splits */}
      <div className="mt-6">
        <h4 className={`${HEAD} mb-2`}>How ₹100 of a programme&apos;s price splits</h4>
        <div className="flex h-3 w-full gap-px overflow-hidden rounded-full">
          {SPLIT.map((x) => <div key={x.label} className="h-full" style={{ width: `${x.part}%`, background: x.color }} title={`${x.label} ₹${x.part}`} />)}
        </div>
        <div className="mt-2.5 grid grid-cols-1 gap-x-6 gap-y-1 text-[12.5px] sm:grid-cols-3">
          {SPLIT.map((x) => (
            <div key={x.label} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} />
              <span className="flex-1 text-ink-muted">{x.label}</span>
              <span className="font-mono font-semibold text-ink">₹{x.part}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-5 max-w-[120ch] text-[12.5px] leading-relaxed text-ink-muted">
        <b className="text-ink">The same across all three:</b> Edme keeps a brokerage share on every policy placed, co-designs cover with insurers/reinsurers, and keeps cost-to-serve low with AI-led onboarding, servicing and claims intake. The mix of motions — embedded at the point of need, sponsored through aggregators, and reinsurer-backed programmes — is what lets one platform address {SEGMENTS.length} very different markets across three entities. Illustrative, modeled at the {scenarioLabel} {pct(share)} capture.
      </p>
    </div>
  );
}

function Product({ p }: { p: NewBiz }) {
  return (
    <div className="rounded-[10px] border border-[var(--border)] p-3.5">
      <div className="flex items-start justify-between gap-2"><span className="text-[13px] font-semibold leading-snug text-ink">{p.t}</span><span className="text-[12px] text-ink-subtle">{p.co}</span></div>
      <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{p.body}</p>
    </div>
  );
}

// Of the price of a programme, out of ₹100: one hue, Edme's share the strongest.
const SPLIT = [
  { label: "Brand or platform", part: 20, color: "var(--actual-2)" },
  { label: "Risk cover and service", part: 62, color: "color-mix(in srgb, var(--actual) 18%, transparent)" },
  { label: "Edme as programme manager", part: 18, color: "var(--actual)" },
];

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
      <Lead title={`From an entry position today to ${cr(last.income)} of brokerage income and ${cr(last.profit)} of operating profit at target.`}>As Edme ramps capture of these markets&apos; pools from {pct(first.share)} today to the <b>{scenarioLabel} {pct(last.share)}</b> target. Illustrative planning figures across {segs.length} markets in scope.</Lead>

      <Stats className="mb-5">
        <Stat big label="Brokerage income at target" value={cr(last.income)} sub={`At ${pct(last.share)} capture of the pools`} />
        <Stat big label="Operating profit at target" value={cr(last.profit)} sub="After cost to serve, before entry cost" />
        <Stat big label="Brokerage income today" value={cr(first.income)} sub={`At ${pct(first.share)} capture`} />
      </Stats>

      <div className="rounded-[10px] border border-[var(--border)] p-4">
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-muted">
          <Key color="var(--actual-2)">Income (₹ Cr)</Key>
          <Key color="var(--profit)">Operating profit</Key>
          <span className="ml-auto text-ink-subtle">capture ramp to the {scenarioLabel} target — modeled</span>
        </div>
        <TrajectoryChart series={series} />
      </div>
      <p className={FOOT}>Income and operating profit scale with the capture share across the {segs.length} markets in scope; the ramp assumes {series.map((s) => `${s.label} ${pct(s.share)}`).join(" · ")}. Operating profit is before one-time market-entry costs (see the Market opportunities tab). Illustrative planning figures.</p>
    </div>
  );
}

/** Income and operating profit side by side, at each step to the target. */
function TrajectoryChart({ series }: { series: { label: string; income: number; profit: number }[] }) {
  const max = Math.max(...series.flatMap((s) => [s.income, s.profit]), 1);
  return (
    <div className="grid grid-cols-4 gap-3 sm:gap-6">
      {series.map((s) => (
        <div key={s.label} className="min-w-0">
          <div className="flex h-[220px] items-end justify-center gap-1.5 border-b border-[var(--border)] sm:gap-2.5">
            {[{ name: "Income", v: s.income, color: "var(--actual-2)" }, { name: "Operating profit", v: s.profit, color: "var(--profit)" }].map((b) => (
              <div key={b.name} className="flex w-full max-w-[56px] flex-col items-center" title={`${b.name}, ${s.label}: ₹${b.v.toFixed(1)} Cr`}>
                <span className="mb-1 whitespace-nowrap font-mono text-[11.5px] font-semibold text-ink sm:text-[12.5px]">{b.v.toFixed(1)}</span>
                <span className="w-full rounded-t-[4px]" style={{ height: `${Math.max(2, (b.v / max) * 185)}px`, background: b.color }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 text-center text-[12px] leading-snug text-ink-muted">{s.label}</div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ TARGET MKT -- */

const STANCE_ORDER: Stance[] = ["Ambitious", "Moderate", "Conservative"];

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
      <Lead title="Where Edme earns — a P&amp;L across every target market.">Modeled at the {scenarioLabel} {pct(share)} capture of each market&apos;s addressable pool. Cost-to-serve is distribution, servicing and AI; operating profit is income less that cost. Illustrative planning figures.</Lead>

      <Stats className="mb-5">
        <Stat big label="Total brokerage income" value={cr(tot.income)} sub={`Across ${rows.length} target markets`} />
        <Stat big label="Cost to serve" value={cr(tot.cost)} sub="Distribution, servicing and AI" />
        <Stat big label="Operating profit" value={cr(tot.profit)} sub={`At the ${scenarioLabel} ${pct(share)} capture`} />
        <Stat big label="Operating margin" value={pct(totMargin)} sub="Blended across all markets" />
      </Stats>

      <div className="mb-5 rounded-[10px] border border-[var(--border)] p-4">
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-muted">
          <h4 className={`${HEAD} mr-1`}>Income, cost and profit</h4>
          <Key color="var(--cost-b)">Cost-to-serve</Key>
          <Key color="var(--profit)">Operating profit</Key>
          <span className="ml-auto text-ink-subtle">top 10 markets · bars scale to the largest&apos;s income</span>
        </div>
        <div className="space-y-3">
          {top.map((r) => {
            const w = (r.income / maxIncome) * 100;
            const costPct = r.income > 0 ? (r.cost / r.income) * 100 : 0;
            return (
              <div key={r.market}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-[12.5px]">
                  <span className="font-semibold text-ink">{r.market}</span>
                  <span className="text-ink-subtle">income <b className="font-mono text-ink">{cr(r.income)}</b> · profit <b className="font-mono text-ink">{cr(r.profit)}</b> · <b className="font-mono text-ink">{pct(r.margin)}</b></span>
                </div>
                <div className="flex h-5 gap-px overflow-hidden rounded font-mono text-[11px] font-semibold" style={{ width: `${w}%`, minWidth: "40%" }}>
                  <div className="flex items-center overflow-hidden" style={{ width: `${costPct}%`, background: "var(--cost-b)", color: "var(--deep-1)" }}><span className="truncate pl-2">{cr(r.cost)}</span></div>
                  <div className="flex items-center justify-end overflow-hidden text-card" style={{ width: `${100 - costPct}%`, background: "var(--profit)" }}><span className="truncate pr-2">{cr(r.profit)}</span></div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={FRAME}>
        <table className="fm-table">
          <thead>
            <tr>
              <th>Target market</th>
              <th className="r">Income</th>
              <th className="r">Cost-to-serve</th>
              <th className="r">Operating profit</th>
              <th className="r">Margin</th>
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
            <tr className={TOTAL}>
              <td>All {rows.length} markets</td>
              <td className="r">{cr(tot.income)}</td>
              <td className="r">{cr(tot.cost)}</td>
              <td className="r">{cr(tot.profit)}</td>
              <td className="r">{pct(totMargin)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={FOOT}>Illustrative planning figures at the {scenarioLabel} {pct(share)} capture; grouped by ambition (stance). Each market needs insurer/reinsurer capacity and IRDAI approval. Use the Market opportunities tab to see entry cost &amp; payback.</p>
    </div>
  );
}

type TMGroupRow = { market: string; sub: string; white: boolean; income: number; cost: number; profit: number; margin: number };
function GroupRows({ stance, grp, cr, pct }: { stance: Stance; grp: TMGroupRow[]; cr: (v: number) => string; pct: (v: number) => string }) {
  const gi = grp.reduce((a, r) => ({ income: a.income + r.income, cost: a.cost + r.cost, profit: a.profit + r.profit }), { income: 0, cost: 0, profit: 0 });
  return (
    <>
      <tr className="bg-card-alt text-ink-muted">
        <td className="font-semibold text-ink">{stance} · {grp.length}</td>
        <td className="r">{cr(gi.income)}</td>
        <td className="r">{cr(gi.cost)}</td>
        <td className="r">{cr(gi.profit)}</td>
        <td className="r">{pct(gi.income > 0 ? gi.profit / gi.income : 0)}</td>
      </tr>
      {grp.map((r) => (
        <tr key={r.market}>
          <td>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-ink">{r.market}</span>
              {r.white && <Untapped />}
            </div>
            <div className="text-[12px] leading-snug text-ink-subtle">{r.sub}</div>
          </td>
          <td className="r font-semibold">{cr(r.income)}</td>
          <td className="r">{cr(r.cost)}</td>
          <td className="r font-semibold">{cr(r.profit)}</td>
          <td className="r text-ink-muted">{pct(r.margin)}</td>
        </tr>
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- bits --- */

const FRAME = "overflow-x-auto rounded-[10px] border border-[var(--border)]";
const TOTAL = "border-t-2 border-[var(--border)] font-semibold";
const FOOT = "mt-2.5 text-[12px] leading-snug text-ink-subtle";

/** What a view says, above its figures. */
function Lead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-4 max-w-[120ch]">
      <h3 className="font-serif text-[17px] font-semibold leading-snug text-ink">{title}</h3>
      {children && <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{children}</p>}
    </div>
  );
}

const Key = ({ color, children }: { color: string; children: ReactNode }) => <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />{children}</span>;

function SelectCtl({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { v: string; l: string }[] }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] text-ink-muted">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-[200px] rounded-lg border border-[var(--border)] bg-card px-2.5 py-1.5 text-[12px] font-semibold text-ink outline-none transition focus:border-navy"
      >
        {options.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </select>
    </label>
  );
}
