"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { NewsItem } from "@/lib/insurance-news";

/* ------------------------------------------------------------------ *
 * Time helpers (deterministic → no hydration mismatch)
 * ------------------------------------------------------------------ */
const ABS_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
function fmtAbs(iso: string): string {
  try {
    return ABS_FMT.format(new Date(iso)) + " UTC";
  } catch {
    return iso;
  }
}
function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return fmtAbs(iso);
}

/* ------------------------------------------------------------------ *
 * Static reference intelligence (India + Global)
 * ------------------------------------------------------------------ */
type Stat = { label: string; value: string; sub: string; trend?: "up" | "down" | "flat" };

const INDIA_STATS: Stat[] = [
  { label: "Market size (GWP)", value: "₹11.2L Cr", sub: "~US$135bn · FY26 est.", trend: "up" },
  { label: "Insurance penetration", value: "3.7%", sub: "of GDP · below global avg", trend: "flat" },
  { label: "Insurance density", value: "US$95", sub: "premium per capita", trend: "up" },
  { label: "Non-life growth", value: "+13%", sub: "YoY GDPI · health-led", trend: "up" },
  { label: "Life new-business", value: "+9%", sub: "YoY APE", trend: "up" },
  { label: "Registered insurers", value: "70+", sub: "life, non-life, health, RI", trend: "flat" },
];

const GLOBAL_STATS: Stat[] = [
  { label: "Global premiums", value: "US$7.3T", sub: "life + non-life", trend: "up" },
  { label: "Global penetration", value: "6.8%", sub: "of world GDP", trend: "flat" },
  { label: "Nat-cat insured loss", value: "US$135bn+", sub: "2025 · 6th year >US$100bn", trend: "up" },
  { label: "Reinsurance capital", value: "US$630bn+", sub: "record traditional + ILS", trend: "up" },
  { label: "P&C combined ratio", value: "~94%", sub: "improving underwriting", trend: "down" },
  { label: "Cyber premiums", value: "US$17bn+", sub: "fastest-growing line", trend: "up" },
];

type Regulator = {
  code: string;
  name: string;
  jurisdiction: string;
  role: string;
  site: string;
  tone: "navy" | "green" | "gold" | "purple" | "red";
};

const INDIA_REGULATORS: Regulator[] = [
  {
    code: "IRDAI",
    name: "Insurance Regulatory and Development Authority of India",
    jurisdiction: "India · statutory",
    role: "Licenses insurers & intermediaries, sets solvency (150%), product & conduct norms, broker regulations.",
    site: "irdai.gov.in",
    tone: "navy",
  },
  {
    code: "GIC Re",
    name: "General Insurance Corporation of India",
    jurisdiction: "India · national reinsurer",
    role: "National reinsurer; obligatory cessions, domestic RI capacity and pricing reference.",
    site: "gicofindia.com",
    tone: "green",
  },
  {
    code: "IIB",
    name: "Insurance Information Bureau of India",
    jurisdiction: "India · data",
    role: "Industry data warehouse — loss ratios, motor/health benchmarks, fraud analytics.",
    site: "iib.gov.in",
    tone: "purple",
  },
  {
    code: "Ombudsman",
    name: "Insurance Ombudsman (CIO)",
    jurisdiction: "India · grievance",
    role: "Free, binding redressal of policyholder complaints up to ₹50 lakh.",
    site: "cioins.co.in",
    tone: "gold",
  },
];

const GLOBAL_REGULATORS: Regulator[] = [
  {
    code: "IAIS",
    name: "International Association of Insurance Supervisors",
    jurisdiction: "Global · standard-setter",
    role: "Sets global supervisory standards (ICS, ComFrame) for internationally active insurers.",
    site: "iaisweb.org",
    tone: "navy",
  },
  {
    code: "NAIC",
    name: "National Association of Insurance Commissioners",
    jurisdiction: "United States",
    role: "Coordinates US state regulation — RBC capital, model laws, market conduct.",
    site: "naic.org",
    tone: "red",
  },
  {
    code: "EIOPA",
    name: "European Insurance and Occupational Pensions Authority",
    jurisdiction: "European Union",
    role: "Oversees Solvency II, consumer protection and stress testing across the EU.",
    site: "eiopa.europa.eu",
    tone: "gold",
  },
  {
    code: "PRA / FCA",
    name: "Prudential Regulation Authority / Financial Conduct Authority",
    jurisdiction: "United Kingdom",
    role: "PRA = prudential/solvency; FCA = conduct & fair-value. Lloyd's market oversight.",
    site: "bankofengland.co.uk",
    tone: "green",
  },
  {
    code: "MAS",
    name: "Monetary Authority of Singapore",
    jurisdiction: "Singapore · Asia hub",
    role: "RBC 2 framework; leading Asian reinsurance & ILS/cat-bond domicile.",
    site: "mas.gov.sg",
    tone: "purple",
  },
  {
    code: "NAIC/ bermuda BMA",
    name: "Bermuda Monetary Authority",
    jurisdiction: "Bermuda · reinsurance",
    role: "Supervises the world's largest reinsurance & captive hub; Solvency II–equivalent.",
    site: "bma.bm",
    tone: "navy",
  },
];

/* ------------------------------------------------------------------ *
 * Component
 * ------------------------------------------------------------------ */
export default function InsuranceMarketClient({
  india,
  global,
  fetchedAt,
  live,
}: {
  india: NewsItem[];
  global: NewsItem[];
  fetchedAt: string;
  live: boolean;
}) {
  const [region, setRegion] = useState<"India" | "Global">("India");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const news = region === "India" ? india : global;
  const stats = region === "India" ? INDIA_STATS : GLOBAL_STATS;
  const regulators = region === "India" ? INDIA_REGULATORS : GLOBAL_REGULATORS;
  const heroStats = [stats[0], stats[1], stats[3], stats[5]];
  const accents = ["navy", "green", "gold", "red"] as const;

  return (
    <div className="space-y-4">
      {/* ── Market Pulse hero ─────────────────────────────────────────── */}
      <div className="relative rounded-2xl p-5 text-white shadow-card overflow-hidden"
        style={{ background: "linear-gradient(135deg, #050d24 0%, #0c1e50 55%, var(--navy) 100%)" }}>
        {/* soft glow */}
        <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full"
          style={{ background: "radial-gradient(circle, rgba(237,27,47,0.18), transparent 60%)" }} />
        <div className="pointer-events-none absolute -bottom-20 left-10 w-72 h-72 rounded-full"
          style={{ background: "radial-gradient(circle, rgba(42,76,192,0.22), transparent 60%)" }} />

        <div className="relative flex items-start gap-4 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[2px] font-bold text-white/55">
              <span className="relative flex h-2 w-2">
                <span className={`absolute inline-flex h-full w-full rounded-full ${live ? "bg-edgreen" : "bg-white/40"} ${live ? "animate-ping" : ""} opacity-75`} />
                <span className={`relative inline-flex rounded-full h-2 w-2 ${live ? "bg-edgreen" : "bg-white/40"}`} />
              </span>
              Live market intelligence
            </div>
            <h2 className="font-serif text-[26px] font-bold leading-tight mt-1">
              Insurance Market — {region === "India" ? "India 🇮🇳" : "Global 🌍"}
            </h2>
            <div className="text-[11.5px] text-white/60 mt-1">
              {live ? "Live feed" : "Feed offline"} · auto-refreshes hourly{mounted ? ` · updated ${relTime(fetchedAt)}` : ""}
            </div>
          </div>

          {/* Region toggle (glass) */}
          <div className="inline-flex rounded-xl bg-white/10 border border-white/15 p-1 backdrop-blur-sm">
            {(["India", "Global"] as const).map((r) => (
              <button key={r} onClick={() => setRegion(r)}
                className={`px-4 py-1.5 rounded-lg text-[12.5px] font-bold transition ${region === r ? "bg-card text-navy shadow-soft" : "text-white/70 hover:text-white"}`}>
                {r === "India" ? "🇮🇳 India" : "🌍 Global"}
              </button>
            ))}
          </div>
        </div>

        {/* Headline KPIs */}
        <div className="relative grid grid-cols-2 md:grid-cols-4 gap-3 mt-5">
          {heroStats.map((s) => (
            <div key={s.label} className="rounded-xl bg-white/[0.06] border border-white/10 p-3 backdrop-blur-sm">
              <div className="text-[9.5px] uppercase tracking-wider font-bold text-white/45">{s.label}</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono text-[24px] font-extrabold leading-none text-gold tabular-nums">{s.value}</span>
                {s.trend && (
                  <span className={`text-[11px] font-bold ${s.trend === "up" ? "text-edgreen" : s.trend === "down" ? "text-[#ff8a93]" : "text-white/50"}`}>
                    {s.trend === "up" ? "▲" : s.trend === "down" ? "▼" : "•"}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-white/55 mt-1 leading-snug">{s.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Industry at a glance — full stat grid with accent stripes */}
      <Card>
        <CardHeader
          title={region === "India" ? "🇮🇳 Insurance Industry — India" : "🌍 Insurance Industry — Global"}
          tag={{ label: "At a glance", tone: region === "India" ? "green" : "navy" }}
        />
        <CardBody>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {stats.map((s, i) => (
              <div
                key={s.label}
                className="relative rounded-xl border border-[var(--border)] p-3.5 pt-4 bg-card overflow-hidden hover:shadow-soft transition"
              >
                <div className={`kpi-accent ${accents[i % accents.length]}`} />
                <div className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">{s.label}</div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="font-mono text-[23px] font-extrabold text-navy leading-none tabular-nums">{s.value}</span>
                  {s.trend && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        s.trend === "up" ? "bg-edgreen/12 text-edgreen" : s.trend === "down" ? "bg-edred/12 text-edred" : "bg-ink/10 text-ink-subtle"
                      }`}
                    >
                      {s.trend === "up" ? "▲ up" : s.trend === "down" ? "▼ down" : "• flat"}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-ink-muted mt-1.5 leading-snug">{s.sub}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] text-ink-subtle italic">
            Indicative industry figures for orientation (IRDAI / Swiss Re sigma / Sigma-style estimates). Headlines below are live.
          </p>
        </CardBody>
      </Card>

      {/* Auto-published news */}
      <Card>
        <CardHeader
          title={`📰 ${region} Insurance News`}
          tag={{ label: live ? "Auto-published" : "Unavailable", tone: live ? "green" : "red" }}
          right={
            <span className="text-[10.5px] text-ink-subtle inline-flex items-center gap-1.5">
              {live && <span className="maya-dot" style={{ background: "#ED1B2F" }} />}
              <span className="font-semibold">{live ? "LIVE" : "OFFLINE"}</span> · Google News · hourly
            </span>
          }
        />
        <CardBody>
          {news.length === 0 ? (
            <div className="text-[12.5px] text-ink-muted py-6 text-center">
              Live headlines are temporarily unavailable. The feed auto-recovers on the next hourly refresh.
            </div>
          ) : (
            <div className="space-y-2.5">
              {news.map((n, i) => (
                <a
                  key={i}
                  href={n.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-xl border border-[var(--border)] p-3 hover:border-navy hover:bg-navy/[0.02] transition group"
                >
                  <div className="flex items-start gap-3">
                    <span className="text-[16px] leading-none mt-0.5 flex-shrink-0">
                      {region === "India" ? "🇮🇳" : "🌐"}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-semibold text-navy leading-snug group-hover:underline">
                        {n.title}
                      </div>
                      <div className="text-[11px] text-ink-subtle mt-1 flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-ink-muted">{n.source}</span>
                        <span>·</span>
                        <span>{mounted ? relTime(n.publishedAt) : fmtAbs(n.publishedAt)}</span>
                        <span className="ml-auto text-navy opacity-0 group-hover:opacity-100 transition">Open ↗</span>
                      </div>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Regulators */}
      <Card>
        <CardHeader
          title={region === "India" ? "🏛 Indian Regulators & Bodies" : "🏛 Global Regulators & Standard-Setters"}
          tag={{ label: `${regulators.length} bodies`, tone: "purple" }}
        />
        <CardBody>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {regulators.map((r) => (
              <RegCard key={r.code} r={r} />
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function RegCard({ r }: { r: Regulator }) {
  const ring: Record<Regulator["tone"], string> = {
    navy: "border-navy/25 bg-navy/[0.03]",
    green: "border-edgreen/25 bg-edgreen-50/40",
    gold: "border-gold/25 bg-gold-50/40",
    purple: "border-edpurple/25 bg-edpurple/[0.04]",
    red: "border-edred/25 bg-edred-50/40",
  };
  const badge: Record<Regulator["tone"], string> = {
    navy: "bg-navy",
    green: "bg-edgreen",
    gold: "bg-gold",
    purple: "bg-edpurple",
    red: "bg-edred",
  };
  return (
    <a
      href={`https://${r.site}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`block rounded-xl border p-3 transition hover:shadow-soft ${ring[r.tone]}`}
    >
      <div className="flex items-center gap-2">
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded text-white ${badge[r.tone]}`}>{r.code}</span>
        <span className="text-[10px] text-ink-subtle ml-auto">{r.jurisdiction}</span>
      </div>
      <div className="text-[12.5px] font-bold text-navy mt-2 leading-snug">{r.name}</div>
      <div className="text-[11.5px] text-ink-muted mt-1 leading-relaxed">{r.role}</div>
      <div className="text-[10.5px] text-navy font-semibold mt-1.5">{r.site} ↗</div>
    </a>
  );
}
