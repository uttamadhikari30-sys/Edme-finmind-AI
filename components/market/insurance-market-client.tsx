"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Stat, { Stats } from "@/components/ui/stat";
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
type Indicator = { label: string; value: string; sub: string; trend?: "up" | "down" | "flat" };
// Direction only: a rising loss is not good news and a falling combined ratio is not bad.
const TREND = { up: "Rising", down: "Falling", flat: "Stable" } as const;

const INDIA_STATS: Indicator[] = [
  { label: "Market size (GWP)", value: "₹11.2L Cr", sub: "~US$135bn · FY26 est.", trend: "up" },
  { label: "Insurance penetration", value: "3.7%", sub: "of GDP · below global avg", trend: "flat" },
  { label: "Insurance density", value: "US$95", sub: "premium per capita", trend: "up" },
  { label: "Non-life growth", value: "+13%", sub: "YoY GDPI · health-led", trend: "up" },
  { label: "Life new-business", value: "+9%", sub: "YoY APE", trend: "up" },
  { label: "Registered insurers", value: "70+", sub: "life, non-life, health, RI", trend: "flat" },
];

const GLOBAL_STATS: Indicator[] = [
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
};

const INDIA_REGULATORS: Regulator[] = [
  {
    code: "IRDAI",
    name: "Insurance Regulatory and Development Authority of India",
    jurisdiction: "India · statutory",
    role: "Licenses insurers & intermediaries, sets solvency (150%), product & conduct norms, broker regulations.",
    site: "irdai.gov.in",
  },
  {
    code: "GIC Re",
    name: "General Insurance Corporation of India",
    jurisdiction: "India · national reinsurer",
    role: "National reinsurer; obligatory cessions, domestic RI capacity and pricing reference.",
    site: "gicofindia.com",
  },
  {
    code: "IIB",
    name: "Insurance Information Bureau of India",
    jurisdiction: "India · data",
    role: "Industry data warehouse — loss ratios, motor/health benchmarks, fraud analytics.",
    site: "iib.gov.in",
  },
  {
    code: "Ombudsman",
    name: "Insurance Ombudsman (CIO)",
    jurisdiction: "India · grievance",
    role: "Free, binding redressal of policyholder complaints up to ₹50 lakh.",
    site: "cioins.co.in",
  },
];

const GLOBAL_REGULATORS: Regulator[] = [
  {
    code: "IAIS",
    name: "International Association of Insurance Supervisors",
    jurisdiction: "Global · standard-setter",
    role: "Sets global supervisory standards (ICS, ComFrame) for internationally active insurers.",
    site: "iaisweb.org",
  },
  {
    code: "NAIC",
    name: "National Association of Insurance Commissioners",
    jurisdiction: "United States",
    role: "Coordinates US state regulation — RBC capital, model laws, market conduct.",
    site: "naic.org",
  },
  {
    code: "EIOPA",
    name: "European Insurance and Occupational Pensions Authority",
    jurisdiction: "European Union",
    role: "Oversees Solvency II, consumer protection and stress testing across the EU.",
    site: "eiopa.europa.eu",
  },
  {
    code: "PRA / FCA",
    name: "Prudential Regulation Authority / Financial Conduct Authority",
    jurisdiction: "United Kingdom",
    role: "PRA = prudential/solvency; FCA = conduct & fair-value. Lloyd's market oversight.",
    site: "bankofengland.co.uk",
  },
  {
    code: "MAS",
    name: "Monetary Authority of Singapore",
    jurisdiction: "Singapore · Asia hub",
    role: "RBC 2 framework; leading Asian reinsurance & ILS/cat-bond domicile.",
    site: "mas.gov.sg",
  },
  {
    code: "BMA",
    name: "Bermuda Monetary Authority",
    jurisdiction: "Bermuda · reinsurance",
    role: "Supervises the world's largest reinsurance & captive hub; Solvency II–equivalent.",
    site: "bma.bm",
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-[20px] font-semibold leading-snug text-ink">Insurance Market: {region}</h2>
          <p className="text-[12.5px] text-ink-muted">Market intelligence · {live ? "Feed active" : "Feed unavailable"} · updated hourly{mounted ? ` · updated ${relTime(fetchedAt)}` : ""}</p>
        </div>
        <Choice label="Region" value={region} options={[{ id: "India", label: "India" }, { id: "Global", label: "Global" }]} onChange={(r) => setRegion(r)} />
      </div>

      {/* Industry at a glance */}
      <Card>
        <CardHeader title={`Insurance Industry — ${region}`} tag={{ label: "At a glance" }} />
        <CardBody>
          <Stats inset>
            {stats.map((s) => <Stat key={s.label} label={s.label} value={s.value} sub={<>{s.sub}{s.trend && <span className="block font-medium text-ink-muted">{TREND[s.trend]}</span>}</>} />)}
          </Stats>
          <p className="text-[12px] text-ink-subtle">
            Indicative industry figures for orientation (IRDAI / Swiss Re sigma / Sigma-style estimates). Headlines are updated hourly.
          </p>
        </CardBody>
      </Card>

      {/* Auto-published news */}
      <Card>
        <CardHeader
          title={`${region} Insurance News`}
          tag={{ label: live ? "Auto-published" : "Unavailable", tone: live ? "navy" : "red" }}
          right={<span className="text-[12px] text-ink-subtle"><span className="font-semibold">{live ? "Live" : "Offline"}</span> · Google News · hourly</span>}
        />
        {news.length === 0 ? (
          <div className="px-5 py-10 text-center text-[12.5px] text-ink-muted">
            Headlines are temporarily unavailable. The feed will resume at the next hourly update.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-2)]">
            {news.map((n, i) => (
              <a key={i} href={n.link} target="_blank" rel="noopener noreferrer" className="group block px-5 py-3 transition hover:bg-card-alt">
                <div className="text-[13.5px] font-semibold leading-snug text-ink group-hover:text-navy group-hover:underline">{n.title}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-subtle">
                  <span className="font-medium text-ink-muted">{n.source}</span>
                  <span>·</span>
                  <span>{mounted ? relTime(n.publishedAt) : fmtAbs(n.publishedAt)}</span>
                </div>
              </a>
            ))}
          </div>
        )}
      </Card>

      {/* Regulators */}
      <Card>
        <CardHeader
          title={region === "India" ? "Indian Regulators & Bodies" : "Global Regulators & Standard-Setters"}
          tag={{ label: `${regulators.length} bodies` }}
        />
        <div className="grid gap-px bg-[var(--border-2)] md:grid-cols-2">
          {regulators.map((r) => (
            <a key={r.code} href={`https://${r.site}`} target="_blank" rel="noopener noreferrer" className="block bg-card p-5 transition hover:bg-card-alt">
              <div className="flex items-center justify-between gap-3">
                <span className="pill pill-navy">{r.code}</span>
                <span className="text-[12px] text-ink-subtle">{r.jurisdiction}</span>
              </div>
              <div className="mt-2 text-[13.5px] font-semibold leading-snug text-ink">{r.name}</div>
              <div className="mt-1 text-[12.5px] leading-snug text-ink-muted">{r.role}</div>
              <div className="mt-1.5 text-[12.5px] font-semibold text-navy">{r.site}</div>
            </a>
          ))}
        </div>
      </Card>
    </div>
  );
}
