import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import BoardPackClient, { type DeckData } from "@/components/aop/board-pack-client";
import { computeFinancials, summaryLines, type Opening } from "@/lib/aop-financials";
import { loadOpening } from "@/lib/aop-financials-data";
import { scenarioOf, scenarioText, underScenario, withLevers } from "@/lib/aop/scenarios";
import { planYear } from "@/lib/aop/plan-year";
import { loadAopSummary } from "@/lib/aop/summary";

export const dynamic = "force-dynamic";

const lever = (v: string | undefined, lo: number, hi: number) => { const n = Number(v ?? 0); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0; };
/** Any of these means an opening balance sheet was entered. */
const SHEET: (keyof Opening)[] = ["cash", "receivables", "other_current_assets", "fixed_assets_net", "payables", "other_current_liabilities", "share_capital", "reserves"];

export default async function BoardPackPage({ searchParams }: { searchParams?: { scenario?: string; brokUplift?: string; costAdj?: string } }) {
  await requireUser();
  const supabase = createClient();

  // The scenario carried over from the Scenario Presentation. Without one, the plan as saved.
  const scenario = scenarioOf(searchParams?.scenario), brokerage = lever(searchParams?.brokUplift, -20, 30), cost = lever(searchParams?.costAdj, -20, 20);
  const text = scenarioText(scenario, brokerage, cost), drivers = withLevers(scenario.d, brokerage, cost);

  const { data: { user } } = await supabase.auth.getUser();
  const { data: member, error: unread } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");
  const { fy: planFy, basis: basisFy } = await planYear(supabase, member.org_id);

  const [{ rows: plans, details, version }, opening] = await Promise.all([loadAopSummary(supabase, member.org_id, planFy), loadOpening(supabase, member.org_id, planFy)]);
  const { total: plan, uncosted } = underScenario(plans), { rows, total } = underScenario(plans, drivers);
  const sum = (k: "hiring" | "team" | "payroll") => plans.reduce((t, r) => t + (details[r.id]?.[k] ?? 0), 0), own = 1 + drivers.cost / 100;
  const hiring = sum("hiring") * own, team = sum("team") * own, shared = (sum("payroll") - sum("team")) * (1 + drivers.overhead / 100);
  const fin = computeFinancials({ revenue: total.revenue, fees: total.fees, hiring, payroll: team + shared, direct: total.ownCost - team - hiring, overhead: total.overhead - shared }, opening, planFy);

  const deck: DeckData = {
    org: "Edme Insurance Brokers Limited", planFy, basisFy, status: version, scenario: text, plan, total, rows, uncosted,
    lines: summaryLines(fin), patMargin: fin.pl.patMargin, ebitdaMargin: fin.pl.ebitdaMargin, schedules: fin.pl.schedules,
    hasSheet: SHEET.some((k) => opening[k] !== 0), difference: fin.bs.check,
  };

  return (
    <>
      <PageHeader title="Board Presentation" subtitle={text ? `${planFy} · ${text}` : `${planFy} · The AOP as saved, for the approval of the Board`} />
      <BoardPackClient deck={deck} />
    </>
  );
}
