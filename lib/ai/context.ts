/**
 * Rich grounding context for the assistant — a compact but comprehensive
 * snapshot of the live MIS & AOP picture, so the model answers from real
 * numbers. Company-wide for CFO/CEO/Finance/Admin; scoped to a single vertical
 * for Business Heads (they never see company totals or other verticals).
 */

import { createClient } from "@/lib/supabase/server";
import { computeHead, type Vals } from "@/lib/pl/head-structure";
import { scopedValues, ALL_MONTHS, closedMonths, monthsLabel, planIsEstimate, planSource, planYears, type Dataset } from "@/lib/pl/head-data";
import { frozenNote } from "@/lib/pl/month-cost";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { DATA_CUT_VIEWERS } from "@/lib/sales/data-cuts-access";
import { loadDataCuts } from "@/lib/sales/data-cuts-loader";
import { findings } from "@/lib/sales/data-cuts-insights";
import { cut, layerRows, measure, type CutDim, type Measures } from "@/lib/sales/data-cuts";
import { loadPerformance } from "@/lib/performance";
import { ownVertical } from "@/lib/own-vertical";

const CR = 1e7;
const cr = (v: number) => (v / CR).toFixed(0);
const cr1 = (v: number) => (v / CR).toFixed(1);

export type CopilotScope = {
  role: string;
  orgName: string;
  isBH: boolean;
  buName: string | null;
};

function headSummary(label: string, v: Vals): string {
  return (
    `${label} (₹Cr): Total Revenue ${cr(v.REV_TOTAL)} [New ${cr(v.NEW)}, Renewal ${cr(v.RENEWAL)}, ` +
    `Consultancy ${cr(v.CONSULT)}], Business Sourced ${cr(v.BIZ_SOURCED)}, Net Revenue ${cr(v.NET_REV)}. ` +
    `Front-office direct cost ${cr(v.FO_TOTAL)} → CM1 ${cr(v.CM1)} (${v.CM1_PCT.toFixed(1)}%). ` +
    `Mid-office direct cost ${cr(v.MO_TOTAL)} → CM2 ${cr(v.CM2)} (${v.CM2_PCT.toFixed(1)}%). ` +
    `Common cost ${cr(v.CC_TOTAL)} → Normalised EBITDA ${cr(v.EBITDA)} (${v.EBITDA_PCT.toFixed(1)}%), ` +
    `Revised EBITDA ${cr(v.EBITDA_REV)} (${v.EBITDA_REV_PCT.toFixed(1)}%). Avg yield ${v.YIELD.toFixed(1)}%, Premium ${cr(v.PREMIUM)}.`
  );
}

export async function buildCopilotContext(): Promise<{ text: string; scope: CopilotScope }> {
  const fallbackScope: CopilotScope = { role: "", orgName: "Edme Insurance Brokers Limited", isBH: false, buName: null };
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { text: "", scope: fallbackScope };

    const { data: membership } = await supabase
      .from("org_members")
      .select("org_id, role, organizations(name)")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();
    if (!membership) return { text: "", scope: fallbackScope };

    const orgId = (membership as any).org_id as string;
    const orgName = ((membership as any).organizations as any)?.name ?? "Edme Insurance Brokers Limited";
    const role = ((membership as any).role as string) || "";
    const isBH = role.toLowerCase() === "bh";

    // Resolve BH vertical + its share of company revenue (from the ledger).
    let buName: string | null = null;
    let buId: string | null = null;
    if (isBH) {
      const bu = await ownVertical(supabase, orgId, user.id);
      buId = bu?.id ?? null;
      buName = bu?.name ?? null;
      if (!buId) return { text: "No vertical is assigned to this Business Head yet, so there are no figures to share. Tell them to ask the CFO to assign one in Business Verticals.", scope: { role, orgName, isBH, buName } };
    }

    // Per-vertical actuals from the ledger (company view).
    type VRow = { name: string; rev: number; exp: number };
    let perf: Awaited<ReturnType<typeof loadPerformance>> | null = null;
    const vertById = new Map<string, VRow>();
    try {
      perf = await loadPerformance(supabase, orgId);
      const { data: names } = await supabase.from("business_units").select("id, name").eq("org_id", orgId);
      (names ?? []).forEach((b: any) => {
        const v = perf!.of(b.id);
        if (v.revenue || v.expense) vertById.set(b.id, { name: b.name, rev: v.revenue, exp: v.expense });
      });
    } catch {
      /* ignore ledger errors */
    }

    // Contribution-margin P&L from the ledger and the AOP; a Business Head's own vertical only.
    const cost = await loadCostConfig(supabase, orgId, isBH && buId ? buId : undefined);
    const all = ALL_MONTHS, ytdIdx = closedMonths(cost), ytd = monthsLabel(cost, ytdIdx);
    const share = isBH ? cost.books?.units.find((u) => u.id === buId)?.share ?? 0 : 1;
    const scaled = (ds: Dataset, idx: number[]): Vals => {
      return computeHead(scopedValues(ds, idx, cost, isBH && buId ? [buId] : undefined));
    };
    const leFY = scaled("mis_le", all);
    const aopFY = scaled("mis_aop", all);
    const pyYTD = scaled("mis_py", ytdIdx);
    const aopYTD = scaled("mis_aop", ytdIdx);
    const planFY = scaled("aop_plan", all);
    const actYTD = scaled("mis_actual", ytdIdx);

    const lines: string[] = [];
    lines.push(
      isBH
        ? `ACCESS SCOPE: You are speaking to the Business Head of the "${buName}" vertical. Every figure below is for THEIR vertical only (~${(share * 100).toFixed(1)}% of the company). Never reveal company totals or other verticals; if asked, say that is visible only to CFO/CEO/Admin.`
        : `ACCESS SCOPE: company-wide (CFO/CEO/Finance/Admin).`
    );
    lines.push(`Organization: ${orgName} — Indian insurance broker, ₹ INR, fiscal year April–March. Role: ${role}.`);
    if (perf) {
      const v = isBH && buId ? perf.of(buId) : perf.company;
      // Entries without an author were set up before launch; see lib/ledger/post-revenue.ts.
      const { count } = await supabase.from("journal_entries").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "posted").is("created_by", null);
      if (count) lines.push("CAUTION: the ledger still holds SAMPLE entries set up for demonstration, so the ledger figures below are not, or not fully, the company's real books. Say so whenever you quote an actual figure. Finance loads real revenue under Ledger Upload.");
      lines.push(`LEDGER ACTUALS, posted, ${perf.label} (₹Cr): Revenue ${cr1(v.revenue)} vs AOP ${cr1(v.revAOP)} for the same months; cost ${cr1(v.expense)} vs AOP ${cr1(v.expAOP)}; EBITDA ${cr1(v.revenue - v.expense)}. Full-year AOP revenue ${cr1(v.fyRevAOP)}. Use these for any question about what has actually happened.`);
    }
    lines.push(`The P&L lines below use the same ledger and AOP totals. New and Renewal follow the policy register, and payroll, travel and other cost are split between Front Office, Mid Office and Common by the percentages in Cost Control; say so if you quote those splits. ${frozenNote(cost.books)}`);
    lines.push(headSummary(`MIS P&L ACTUAL, ${ytd}`, actYTD));
    lines.push(headSummary(`MIS P&L AOP for the same months, ${ytd}`, aopYTD));
    lines.push(headSummary("LATEST ESTIMATE, full year (completed months as posted, the rest as the Business Head entered it, or at the AOP times the achievement so far)", leFY));
    lines.push(
      `Full year (₹Cr): Latest Estimate revenue ${cr(leFY.REV_TOTAL)} vs AOP ${cr(aopFY.REV_TOTAL)} (${pctv(leFY.REV_TOTAL, aopFY.REV_TOTAL)}); ` +
        `Normalised EBITDA ${cr(leFY.EBITDA)} vs AOP ${cr(aopFY.EBITDA)} (${pctv(leFY.EBITDA, aopFY.EBITDA)}).`
    );
    lines.push(
      pyYTD.REV_TOTAL
        ? `Prior year, same months (₹Cr): Revenue ${cr(pyYTD.REV_TOTAL)} (YoY ${pctv(actYTD.REV_TOTAL, pyYTD.REV_TOTAL)}), EBITDA ${cr(pyYTD.EBITDA)} (${pyYTD.EBITDA_PCT.toFixed(1)}%).`
        : `Prior year: last year's ledger has not been loaded, so there is no year-on-year figure. Say so if asked.`
    );
    lines.push(
      `AOP IN HAND, ${planYears(cost).fy}. ${planSource(cost)}${planIsEstimate(cost) ? " (not an approved AOP)" : ""} (₹Cr): Revenue ${cr(planFY.REV_TOTAL)}${cost.ahead ? "" : ` (${pctv(planFY.REV_TOTAL, leFY.REV_TOTAL)} vs this year's Latest Estimate)`}, Normalised EBITDA ${cr(planFY.EBITDA)} (${planFY.EBITDA_PCT.toFixed(1)}%).`
    );

    // Vertical league table (company view only).
    if (!isBH && vertById.size) {
      const ranked = [...vertById.values()]
        .map((v) => ({ ...v, ebitda: v.rev - v.exp, margin: v.rev > 0 ? ((v.rev - v.exp) / v.rev) * 100 : 0 }))
        .sort((a, b) => b.rev - a.rev);
      const fmtV = (v: (typeof ranked)[number]) => `${v.name} ₹${cr1(v.rev)}Cr @ ${v.margin.toFixed(1)}%`;
      lines.push(`Verticals (${ranked.length}) by posted revenue to date — top: ${ranked.slice(0, 4).map(fmtV).join("; ")}.`);
      lines.push(`Bottom verticals: ${ranked.slice(-3).map(fmtV).join("; ")}.`);
    }

    // Data cuts + computed findings (same roles as the Data Cuts page: includes CTC).
    if (DATA_CUT_VIEWERS.includes(role.toLowerCase())) {
      try {
        const dc = await loadDataCuts(supabase, orgId);
        const heads = dc.dims.heads.map((_, i) => i);
        const one = (m: Measures) => `rev ${cr1(m.revenue)}, premium ${cr1(m.premium)}, yield ${m.yieldPct?.toFixed(1) ?? "n/a"}%`;
        const t = measure(dc, "mis", heads);
        lines.push(`DATA CUTS (₹Cr; ${dc.labels.mis} | ${dc.labels.aop}). Brokerage ${cr1(t.brokerage)}, reward ${cr1(t.reward)}, new ${cr1(t.newRev)}, renewal ${cr1(t.renewalRev)}, RMs ${t.rms ?? "n/a"}, revenue/RM ${t.revPerRm ? cr1(t.revPerRm) : "n/a"}, revenue/avg CTC ${t.revPerCtc?.toFixed(1) ?? "n/a"}x, retention ${t.retentionPct?.toFixed(0) ?? "n/a"}%.`);
        (["basis", "lob", "state", "branch"] as CutDim[]).forEach((d) =>
          lines.push(`By ${d}: ${cut(dc, d, heads).slice(0, 10).map((r) => `${r.label} [${one(r.mis)} | AOP rev ${cr1(r.aop.revenue)}]`).join("; ")}.`)
        );
        lines.push(`By reporting layer: ${layerRows(dc, heads).filter((r) => r.level < 2).map((r) => `${r.label} [${one(r.mis)} | AOP rev ${cr1(r.aop.revenue)}]`).join("; ")}.`);
        lines.push(`Computed findings: ${findings(dc, heads).map((f) => `${f.title}. ${f.detail}`).join(" | ")}`);
        if (dc.demo.inputs || dc.demo.businessType) lines.push(`CAUTION: RM count, CTC, reward (${dc.demo.inputs} sales heads) and the New/Renewal policy tag are DEMO values. Say so whenever you use them.`);
      } catch {
        /* data cuts unavailable — answer from the P&L context */
      }
    }

    return { text: lines.join("\n"), scope: { role, orgName, isBH, buName } };
  } catch {
    return { text: "", scope: fallbackScope };
  }
}

function pctv(a: number, b: number): string {
  if (!b) return "n/a";
  const p = ((a - b) / Math.abs(b)) * 100;
  return `${p >= 0 ? "+" : ""}${p.toFixed(1)}%`;
}
