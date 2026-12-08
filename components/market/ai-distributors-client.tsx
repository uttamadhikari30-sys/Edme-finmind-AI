"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SEGMENTS, type Segment } from "@/components/market/market-opportunity-client";

/* ============================================================================
 * AI for Distributors — dealer playbook (value · business model · financials)
 * plus specialty lines. Planning figures adapted from the dealer business plan;
 * illustrative, not a forecast.
 * ========================================================================== */

type Tab = "opportunities" | "value" | "target" | "model" | "financials" | "specialty";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "opportunities", label: "Market opportunities", icon: "🗺️" },
  { key: "value", label: "Value for a dealership", icon: "🏪" },
  { key: "target", label: "Target market", icon: "🎯" },
  { key: "model", label: "Business model", icon: "₹" },
  { key: "financials", label: "Financials", icon: "📈" },
  { key: "specialty", label: "Specialty lines", icon: "🧩" },
];

export default function AiDistributorsClient() {
  const [tab, setTab] = useState<Tab>("opportunities");
  return (
    <Card>
      <CardHeader
        title="🚀 Go-to-Market Playbook"
        tag={{ label: "Opportunities · Value · Model · Financials · Specialty", tone: "navy" }}
        right={<span className="text-[10.5px] text-ink-subtle">which markets to hit · what each costs · the P&amp;L</span>}
      />
      <CardBody>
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

        {tab === "opportunities" && <MarketOpportunitiesTab />}
        {tab === "value" && <ValueTab />}
        {tab === "target" && <TargetMarketTab />}
        {tab === "model" && <ModelTab />}
        {tab === "financials" && <FinancialsTab />}
        {tab === "specialty" && <SpecialtyTab />}
      </CardBody>
    </Card>
  );
}

/* -------------------------------------------------- MARKET OPPORTUNITIES --- */

// Target capture of each market's addressable pool, by ambition.
const CAPTURE: { key: string; label: string; share: number }[] = [
  { key: "cons", label: "Conservative · 4%", share: 0.04 },
  { key: "mod", label: "Moderate · 7%", share: 0.07 },
  { key: "aggr", label: "Aggressive · 10%", share: 0.1 },
];

type OppRow = {
  seg: Segment; revenue: number; cost: number; profit: number; margin: number;
  costToHit: number; paybackMo: number; roi: number;
};

// P&L + cost-to-hit for one market at a chosen capture share. All ₹ Cr.
function oppEconomics(seg: Segment, share: number): OppRow {
  const revenue = (seg.pool * share * seg.brokPct) / 100; // captured brokerage
  const cost = (revenue * seg.costPct) / 100; // cost-to-serve
  const profit = revenue - cost;
  const margin = revenue > 0 ? profit / revenue : 0;
  // Cost required to hit the market = a fixed build/entry cost + a go-to-market
  // load (~30% of steady-state captured revenue to stand up partners & integration).
  // White-space markets carry a heavier build (no existing rails).
  const fixedBuild = seg.white ? 1.5 : 0.8;
  const costToHit = fixedBuild + 0.3 * revenue;
  const paybackMo = profit > 0 ? costToHit / (profit / 12) : Infinity;
  const roi = costToHit > 0 ? profit / costToHit : 0; // year-3 operating profit per ₹ of entry cost
  return { seg, revenue, cost, profit, margin, costToHit, paybackMo, roi };
}

function MarketOpportunitiesTab() {
  const [captureKey, setCaptureKey] = useState("mod");
  const [customPct, setCustomPct] = useState(""); // manual capture %, overrides preset when set
  const [whiteOnly, setWhiteOnly] = useState(false);
  const customShare = customPct !== "" && !isNaN(Number(customPct)) ? Number(customPct) / 100 : null;
  const share = customShare ?? (CAPTURE.find((c) => c.key === captureKey)?.share ?? 0.07);

  const { rows, tot } = useMemo(() => {
    const all = SEGMENTS.filter((s) => (whiteOnly ? s.white : true)).map((s) => oppEconomics(s, share));
    // Stable order by addressable pool (market size) so switching capture never
    // reshuffles the rows; payback ranking is shown as a badge instead.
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
  }, [share, whiteOnly]);

  const totMargin = tot.revenue > 0 ? tot.profit / tot.revenue : 0;
  const totPayback = tot.profit > 0 ? tot.costToHit / (tot.profit / 12) : 0;
  const cr = (v: number) => `₹${v.toFixed(1)} Cr`;
  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
  const mo = (v: number) => (isFinite(v) ? `${v.toFixed(1)} mo` : "—");

  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-1">Every market we can hit — the P&amp;L and what it costs to get in.</div>
      <p className="text-[11px] text-ink-muted mb-3 leading-snug">
        Each market&apos;s captured brokerage, cost-to-serve and operating profit at a target share of its addressable pool, plus the <b>cost required to hit the market</b> (build + go-to-market) and how fast that pays back. Ranked fastest-payback first. Illustrative planning figures.
      </p>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">Capture</span>
          <div className="inline-flex rounded-lg border border-[var(--border)] overflow-hidden text-[11px] font-semibold">
            {CAPTURE.map((c) => (
              <button key={c.key} onClick={() => { setCaptureKey(c.key); setCustomPct(""); }}
                className={`px-2.5 py-1 transition ${customShare === null && captureKey === c.key ? "bg-navy text-white" : "bg-card text-ink-muted hover:text-navy"}`}>
                {c.label}
              </button>
            ))}
          </div>
          <div className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition ${customShare !== null ? "border-navy bg-navy/[0.06]" : "border-[var(--border)]"}`}>
            <input
              type="number" min={0} max={100} step={0.5} value={customPct}
              onChange={(e) => setCustomPct(e.target.value)}
              placeholder="manual"
              className="w-[56px] bg-transparent outline-none text-navy placeholder:text-ink-subtle placeholder:font-normal"
            />
            <span className="text-ink-subtle">%</span>
          </div>
        </div>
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
                    <div className="text-[10px] text-ink-subtle leading-snug">{r.seg.stance} · brok {r.seg.brokPct}% · serve {r.seg.costPct}%</div>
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
        Pool = addressable premium pool (₹ Cr). Revenue = pool × capture × brokerage %. Cost-to-serve = revenue × the market&apos;s cost ratio. Cost to hit = a fixed build ({`white-space ₹1.5 Cr, else ₹0.8 Cr`}) + 30% of captured revenue for go-to-market; payback = cost to hit ÷ monthly operating profit. Illustrative — each market and specialty line needs insurer/reinsurer capacity and IRDAI approval.
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- VALUE --- */

const VALUE_CARDS = [
  { label: "More renewals", value: "+95%", sub: "more renewals at a full-stack dealership by year 3 than without the AI agents — a target.", tone: "navy" as const },
  { label: "People vs AI", value: "16–18%", sub: "of what people cost a dealership for the same desk work — a plan estimate.", tone: "green" as const },
  { label: "Value-added services", value: "+56%", sub: "on top of an average active dealership's motor commission in year 3 — an assumption.", tone: "gold" as const },
  { label: "Dealer's income", value: "+40%", sub: "more for a four-wheeler dealership in year 3 with the agents than without, after its desk people.", tone: "red" as const },
];

const DEALER_ROWS = [
  { k: "After desk people, year 3", v: "four-wheeler +40% · two-wheeler +69%", strong: true },
  { k: "A new four-wheeler policy", v: "earns ₹1,250 · keeps ₹1,080 with own people, ₹1,076 with the agents" },
  { k: "A four-wheeler renewal", v: "earns ₹1,300 · keeps ₹779 with own caller, ₹950 with the agents" },
  { k: "A new two-wheeler policy", v: "earns ₹75 · keeps ₹40 with own people, ₹44 with the agents" },
  { k: "A two-wheeler renewal", v: "earns ₹89 · keeps −₹70 with own caller, ₹14 with the agents" },
  { k: "Its own renewal caller", v: "₹20,000 a month; places at most 60 four-wheeler or 150 two-wheeler renewals a month" },
];

function ValueTab() {
  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-3">More renewals. New income. Less desk work.</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {VALUE_CARDS.map((c) => (
          <div key={c.label} className="rounded-xl border border-[var(--border)] p-3.5 bg-gradient-to-br from-white to-bg-alt/40">
            <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">{c.label}</div>
            <div className={`font-mono text-[30px] font-extrabold leading-tight ${toneText(c.tone)}`}>{c.value}</div>
            <p className="text-[11px] text-ink-muted mt-1 leading-snug">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 text-[11.5px] text-ink-muted bg-navy/[0.04] rounded-lg px-3 py-2.5 leading-relaxed">
        Under the proposed caps (5% on new, 10% on renewal), a four-wheeler renewal earns a dealership <b>₹1,300</b>: it keeps <b>₹779</b> with its own caller and renews 60 of 100 customers, <b className="text-edgreen">₹950</b> and 77 with the agents. A two-wheeler renewal earns ₹89: <b>−₹70</b> with a caller, <b className="text-edgreen">₹14</b> with the agents. After desk people, all active dealerships make <b className="text-navy">₹248 Cr</b> with the agents against <b>₹152 Cr</b> without, in year 3.
      </div>

      <div className="mt-4 rounded-xl border border-[var(--border)] overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-[var(--border)] text-[12.5px] font-bold text-navy bg-bg-alt/40">Dealer's income — how it is calculated</div>
        <table className="w-full text-[12px]">
          <tbody>
            {DEALER_ROWS.map((r) => (
              <tr key={r.k} className="border-b border-[var(--border-2)] last:border-0">
                <td className="py-2 px-3.5 text-ink-subtle w-[36%] align-top">{r.k}</td>
                <td className={`py-2 px-3.5 align-top ${r.strong ? "font-bold text-navy" : "text-ink-muted"}`}>{r.v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-ink-subtle mt-2 leading-snug">At the proposed caps, year 3, per-policy pricing. Keeps = commission less the broker's share and desk people (30% still needed with the agents); value-added services on top. Aggressive case.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- MODEL --- */

const MODELS = [
  {
    name: "Share of premium", note: "a share of own-damage premium, growing with the dealership's business",
    rows: [
      ["Full stack · new", "1% of premium"], ["Full stack · renewal", "2% of premium"],
      ["Half stack · new", "0.75% of premium"], ["Half stack · renewal", "1.5% of premium"],
      ["Value-added services", "₹150 / 4W · ₹75 / 2W sold"],
    ],
    y3: "₹77.9 Cr", opY3: "₹32.1 Cr", opY1: "₹1.6 Cr",
  },
  {
    name: "Per policy", note: "a fixed amount for each motor policy an active dealership places (4W · 2W)", featured: true,
    rows: [
      ["Full stack · new", "₹150 · ₹25"], ["Full stack · renewal", "₹250 · ₹35"],
      ["Half stack · new", "₹90 · ₹15"], ["Half stack · renewal", "₹187.5 · ₹26.25"],
      ["Value-added services", "₹150 · ₹75 each sold"],
    ],
    y3: "₹97.1 Cr", opY3: "₹50.4 Cr", opY1: "₹10.9 Cr",
  },
  {
    name: "Subscription", note: "a fixed amount a month, for a renewal module or renewal + fresh (4W · 2W)",
    rows: [
      ["Full stack · renewal module", "₹5,999 · ₹3,999"], ["Full stack · renewal + fresh", "₹8,999 · ₹6,999"],
      ["Half stack · renewal module", "₹3,999 · ₹2,499"], ["Half stack · renewal + fresh", "₹5,999 · ₹4,499"],
      ["Value-added services", "inside the subscription"],
    ],
    y3: "₹34.6 Cr", opY3: "−₹7.8 Cr", opY1: "−₹4.1 Cr",
  },
];

function ModelTab() {
  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-3">Two stacks. New and renewal priced apart. Three ways to charge.</div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {MODELS.map((m) => (
          <div key={m.name} className={`rounded-xl border p-3.5 ${m.featured ? "border-navy/40 bg-navy/[0.03]" : "border-[var(--border)]"}`}>
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-bold text-navy">{m.name}</span>
              {m.featured && <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-navy text-white">Modeled</span>}
            </div>
            <p className="text-[10.5px] text-ink-muted mt-1 leading-snug">{m.note}</p>
            <div className="mt-2.5 space-y-1">
              {m.rows.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-2 text-[11.5px] border-b border-[var(--border-2)] last:border-0 py-1">
                  <span className="text-ink-subtle">{k}</span>
                  <span className="font-mono font-semibold text-ink text-right">{v}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-[var(--border)]">
              <MiniKpi value={m.y3} label="income, y3" tone="navy" />
              <MiniKpi value={m.opY3} label="op profit, y3" tone={m.opY3.includes("−") ? "red" : "green"} />
              <MiniKpi value={m.opY1} label="op profit, y1" tone={m.opY1.includes("−") ? "red" : "gold"} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 rounded-xl border border-[var(--border)] bg-bg-alt/40 p-3 text-[11px] text-ink-muted leading-relaxed">
        <b className="text-navy">The same in all three:</b> the broker keeps its share on policies placed by active dealerships only. <b>Full stack</b> = backend service + AI agents; <b>half stack</b> = backend only, no AI (the AI cost is borne by the broker). On value-added services the broker earns a fixed ₹150 (4W) / ₹75 (2W) each sold; under a subscription they sit inside the fee. The dealership earns ~3× that. Dealers-only, year 3, aggressive case.
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- FINANCIALS --- */

type Pricing = "share" | "perpolicy" | "subscription";
const PRICING_KPI: Record<Pricing, { label: string; income: string; opY3: string; opY1: string }> = {
  share: { label: "Share of premium", income: "₹77.9 Cr", opY3: "₹32.1 Cr", opY1: "₹1.6 Cr" },
  perpolicy: { label: "Per policy", income: "₹97.1 Cr", opY3: "₹50.4 Cr", opY1: "₹10.9 Cr" },
  subscription: { label: "Subscription", income: "₹34.6 Cr", opY3: "−₹7.8 Cr", opY1: "−₹4.1 Cr" },
};

// Per-policy aggressive trajectory (the modeled case).
const TRAJ = {
  cats: ["Today", "No agents, y1", "FY28", "FY29", "FY30"],
  income: [45.0, 6.2, 36.8, 69.4, 97.1],
  profit: [21.0, -17.9, 10.9, 32.7, 50.4],
};

function FinancialsTab() {
  const [pricing, setPricing] = useState<Pricing>("perpolicy");
  const k = PRICING_KPI[pricing];
  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-1">From ₹45.0 Cr today to ₹97.1 Cr of income, ₹50.4 Cr operating profit in year 3 — dealers only.</div>
      <div className="flex items-center gap-2 mb-3">
        <span className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">Pricing</span>
        <div className="inline-flex rounded-lg border border-[var(--border)] overflow-hidden text-[11px] font-semibold">
          {(Object.keys(PRICING_KPI) as Pricing[]).map((p) => (
            <button key={p} onClick={() => setPricing(p)} className={`px-2.5 py-1 transition ${pricing === p ? "bg-navy text-white" : "bg-card text-ink-muted hover:text-navy"}`}>{PRICING_KPI[p].label}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-4">
        <BigKpi value={k.income} label="income in year 3" sub="₹45.0 Cr today, on 2,200 dealerships" tone="navy" />
        <BigKpi value={k.opY3} label="operating profit in year 3" sub="−₹19.1 Cr without the agents" tone={k.opY3.includes("−") ? "red" : "green"} />
        <BigKpi value={k.opY1} label="operating profit in year 1" sub="3,750 of 7,500 dealerships active" tone={k.opY1.includes("−") ? "red" : "gold"} />
      </div>

      <div className="rounded-xl border border-[var(--border)] p-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-ink-muted mb-1">
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-edred" />Income (₹ Cr)</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-[2px] bg-ink" />Operating profit</span>
          <span className="ml-auto text-ink-subtle">per-policy, aggressive — modeled trajectory</span>
        </div>
        <TrajectoryChart />
      </div>
      <p className="text-[10px] text-ink-subtle mt-2 leading-snug">Income from dealers builds from ₹45.0 Cr today to ₹97.1 Cr by FY30; operating profit swings from −₹17.9 Cr (no agents, year 1) to ₹50.4 Cr. Headline KPI cards switch with the pricing model; the chart shows the modeled per-policy case. Illustrative planning figures.</p>
    </div>
  );
}

function TrajectoryChart() {
  const W = 620, H = 260, padL = 28, padR = 16, padT = 20, padB = 28;
  const { cats, income, profit } = TRAJ;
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
      {/* zero line */}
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
      {/* profit line */}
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

// Where the dealer play earns — P&L across the target markets it addresses.
// Ties to the Financials tab's modeled per-policy case, year 3 (dealers only):
// income ₹97.1 Cr, cost-to-serve ₹46.7 Cr, operating profit ₹50.4 Cr.
type TMRow = { market: string; sub: string; income: number; cost: number };
const TM_ROWS: TMRow[] = [
  { market: "Four-wheeler motor", sub: "new + renewal, via full/half-stack dealers", income: 48.0, cost: 21.0 },
  { market: "Two-wheeler motor", sub: "high volume, thin margin, agent-led", income: 22.0, cost: 13.5 },
  { market: "Value-added services", sub: "₹150 / 4W · ₹75 / 2W on each policy", income: 15.1, cost: 6.2 },
  { market: "Specialty & embedded", sub: "reinsurer-backed lines sold through the network", income: 12.0, cost: 6.0 },
];

function TargetMarketTab() {
  const rows = TM_ROWS.map((r) => ({ ...r, profit: r.income - r.cost, margin: (r.income - r.cost) / r.income }));
  const tot = rows.reduce((a, r) => ({ income: a.income + r.income, cost: a.cost + r.cost, profit: a.profit + r.profit }), { income: 0, cost: 0, profit: 0 });
  const totMargin = tot.profit / tot.income;
  const maxIncome = Math.max(...rows.map((r) => r.income));
  const cr = (v: number) => `₹${v.toFixed(1)} Cr`;
  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;

  return (
    <div>
      <div className="text-[15px] font-bold text-navy mb-1">Where the dealer play earns — a P&amp;L across its target markets.</div>
      <p className="text-[11px] text-ink-muted mb-3 leading-snug">Modeled per-policy case, year 3, dealers only. Cost-to-serve is the AI agents, backend service and the broker&apos;s own desk; operating profit is income less that cost.</p>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <BigKpi value={cr(tot.income)} label="total income, year 3" sub="across four target markets" tone="navy" />
        <BigKpi value={cr(tot.cost)} label="cost-to-serve" sub="AI agents + backend + desk" tone="red" />
        <BigKpi value={cr(tot.profit)} label="operating profit" sub="−₹19.1 Cr without the agents" tone="green" />
        <BigKpi value={pct(totMargin)} label="operating margin" sub="blended across the book" tone="gold" />
      </div>

      {/* Graph — income split into cost (red) + profit (green), bars scaled to income */}
      <div className="rounded-xl border border-[var(--border)] p-3.5 mb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-ink-muted mb-3">
          <span className="text-[12.5px] font-bold text-navy mr-1">Income → cost &amp; profit</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-edred/80" />Cost-to-serve</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-edgreen" />Operating profit</span>
          <span className="ml-auto text-ink-subtle">bars scale to the largest market&apos;s income</span>
        </div>
        <div className="space-y-3">
          {rows.map((r) => {
            const w = (r.income / maxIncome) * 100;
            const costPct = (r.cost / r.income) * 100;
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

      {/* P&L table */}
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
            {rows.map((r) => (
              <tr key={r.market} className="border-t border-[var(--border-2)]">
                <td className="py-2.5 px-3.5">
                  <div className="font-semibold text-ink">{r.market}</div>
                  <div className="text-[10px] text-ink-subtle leading-snug">{r.sub}</div>
                </td>
                <td className="py-2.5 px-3.5 text-right font-mono text-navy font-semibold">{cr(r.income)}</td>
                <td className="py-2.5 px-3.5 text-right font-mono text-edred">{cr(r.cost)}</td>
                <td className="py-2.5 px-3.5 text-right font-mono text-edgreen font-semibold">{cr(r.profit)}</td>
                <td className="py-2.5 px-3.5 text-right font-mono text-gold font-semibold">{pct(r.margin)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-navy/20 bg-navy/[0.03] font-bold">
              <td className="py-2.5 px-3.5 text-navy">Total dealer book</td>
              <td className="py-2.5 px-3.5 text-right font-mono text-navy">{cr(tot.income)}</td>
              <td className="py-2.5 px-3.5 text-right font-mono text-edred">{cr(tot.cost)}</td>
              <td className="py-2.5 px-3.5 text-right font-mono text-edgreen">{cr(tot.profit)}</td>
              <td className="py-2.5 px-3.5 text-right font-mono text-gold">{pct(totMargin)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-[10px] text-ink-subtle mt-2 leading-snug">Illustrative planning figures, aggressive case. The four markets sum to the modeled year-3 dealer book (₹97.1 Cr income, ₹50.4 Cr operating profit). Specialty &amp; embedded lines each need reinsurer capacity and IRDAI approval.</p>
    </div>
  );
}

/* -------------------------------------------------------------- SPECIALTY - */

const DRS = [
  { icon: "✏️", t: "Design", body: "Write the cover with a reinsurer around what the customer wants fixed." },
  { icon: "🛒", t: "Run", body: "Issue at checkout, inside a brand's own journey." },
  { icon: "🔧", t: "Service", body: "Repair, replace or pay out. No claim form." },
];
const SPEC_FEATURED = [
  { icon: "🏍️", t: "Two-wheeler accidental damage", body: "Fixed-price, cashless repair in place of own-damage cover. Sold with the vehicle." },
  { icon: "✈️", t: "Trip protection", body: "Built into the booking. Pays automatically on delay or cancellation." },
];
const SPEC_GRID = [
  { icon: "🔆", t: "Rooftop solar", body: "Damage and output shortfall" },
  { icon: "🏠", t: "Home contents", body: "Monthly, with the lease" },
  { icon: "🔋", t: "EV batteries", body: "After the maker's warranty" },
  { icon: "🧰", t: "Appliances", body: "Repair plans at checkout" },
  { icon: "🐾", t: "Pet care", body: "Vet bills in a subscription" },
  { icon: "🛵", t: "Gig workers", body: "Cover per day worked" },
  { icon: "🎥", t: "Creator equipment", body: "Through the membership" },
  { icon: "🎪", t: "Events", body: "Cancellation and weather" },
  { icon: "🏬", t: "Shop & stock cover", body: "Small businesses, via POS / supplier" },
  { icon: "📦", t: "Shipment cover", body: "Per consignment, for online sellers" },
];

function SpecialtyTab() {
  return (
    <div>
      <div className="text-[9.5px] uppercase tracking-wider font-bold text-edpurple">Part 3 · Specialty lines · co-created with reinsurers</div>
      <div className="text-[15px] font-bold text-navy mt-0.5 mb-3">Sell the outcome. Insurance sits behind it.</div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
        {/* Design / Run / Service */}
        <div className="lg:col-span-2 space-y-2.5">
          {DRS.map((d) => (
            <div key={d.t} className="rounded-xl border border-[var(--border)] p-3 flex items-start gap-2.5">
              <span className="text-[18px] leading-none">{d.icon}</span>
              <div>
                <div className="text-[13px] font-bold text-navy">{d.t}</div>
                <div className="text-[11px] text-ink-muted leading-snug mt-0.5">{d.body}</div>
              </div>
            </div>
          ))}
          {/* ₹100 split */}
          <div className="rounded-xl border border-[var(--border)] p-3">
            <div className="text-[11px] font-bold text-navy mb-2">₹100 of a program's price</div>
            <div className="h-4 w-full rounded overflow-hidden flex">
              <div className="h-full bg-gold" style={{ width: "20%" }} title="Brand / platform ₹20" />
              <div className="h-full bg-[#7888aa]" style={{ width: "62%" }} title="Risk cover & service ₹62" />
              <div className="h-full bg-ink" style={{ width: "18%" }} title="Program manager ₹18" />
            </div>
            <div className="mt-2 space-y-1 text-[11px]">
              <SplitRow color="#D68910" label="Brand or platform" v="₹20" />
              <SplitRow color="#7888aa" label="Risk cover and service" v="₹62" />
              <SplitRow color="#1a2233" label="Program manager" v="₹18" />
            </div>
          </div>
        </div>

        {/* Product grid */}
        <div className="lg:col-span-3">
          <div className="text-[12.5px] font-bold text-navy mb-2">One model. Many products.</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-2.5">
            {SPEC_FEATURED.map((p) => (
              <div key={p.t} className="rounded-xl p-3 text-white" style={{ background: "linear-gradient(135deg, #4b3b66, #3a2f52)" }}>
                <div className="text-[16px]">{p.icon}</div>
                <div className="text-[12.5px] font-bold mt-1">{p.t}</div>
                <div className="text-[10.5px] text-white/85 mt-0.5 leading-snug">{p.body}</div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {SPEC_GRID.map((p) => (
              <div key={p.t} className="rounded-xl border border-[var(--border)] p-2.5 hover:border-edpurple transition">
                <div className="text-[15px]">{p.icon}</div>
                <div className="text-[11px] font-bold text-navy mt-1 leading-tight">{p.t}</div>
                <div className="text-[9.5px] text-ink-muted mt-0.5 leading-snug">{p.body}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="text-[10px] text-ink-subtle mt-3 leading-snug">Illustrative. Specialty lines distributed through the dealer network (AI for Distributors) and to membership members; each needs reinsurer capacity and IRDAI approval. Benchmark: embedded-program carriers raising seed capital in 2026.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- bits --- */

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
