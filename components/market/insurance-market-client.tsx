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

  return (
    <div className="space-y-4">
      {/* Region switch */}
      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-xl border border-[var(--border)] bg-white p-1 shadow-soft">
          <SegBtn active={region === "India"} onClick={() => setRegion("India")} label="🇮🇳 India" />
          <SegBtn active={region === "Global"} onClick={() => setRegion("Global")} label="🌍 Global" />
        </div>
        <span className="text-[11px] text-ink-subtle ml-auto">
          {live ? "Live feed" : "Feed offline"} · auto-refreshes hourly
          {mounted ? ` · updated ${relTime(fetchedAt)}` : ""}
        </span>
      </div>

      {/* Industry at a glance */}
      <Card>
        <CardHeader
          title={region === "India" ? "🇮🇳 Insurance Industry — India" : "🌍 Insurance Industry — Global"}
          tag={{ label: "At a glance", tone: region === "India" ? "green" : "navy" }}
        />
        <CardBody>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {stats.map((s) => (
              <div
                key={s.label}
                className="rounded-xl border border-[var(--border)] p-3 bg-gradient-to-br from-white to-bg-alt/40"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">{s.label}</div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-[22px] font-extrabold text-navy leading-none tabular-nums">{s.value}</span>
                  {s.trend && (
                    <span
                      className={`text-[11px] font-bold ${
                        s.trend === "up" ? "text-edgreen" : s.trend === "down" ? "text-edred" : "text-ink-subtle"
                      }`}
                    >
                      {s.trend === "up" ? "▲" : s.trend === "down" ? "▼" : "•"}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-ink-muted mt-1 leading-snug">{s.sub}</div>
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
          right={<span className="text-[10.5px] text-ink-subtle">Google News · hourly</span>}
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

function SegBtn({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-1.5 rounded-lg text-[12.5px] font-bold transition ${
        active ? "bg-navy text-white shadow-soft" : "text-ink-muted hover:text-navy"
      }`}
    >
      {label}
    </button>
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
