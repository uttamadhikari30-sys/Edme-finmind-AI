import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MisDeckClient, { type MisDeck } from "@/components/mis/mis-deck-client";
import { fyFor } from "@/lib/dept-costs/model";
import { loadPerformance } from "@/lib/performance";

export const dynamic = "force-dynamic";
const CY_FY = fyFor(0);
const TAX = 0.25;

export default async function MISDeckPage() {
  await requireUser();
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: member } = (await supabase
    .from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).single()) as
    { data: { org_id: string; role: string } | null };
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");
  const orgId = member.org_id;

  const [{ data: bus }, perf, { data: monthlyRaw }] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    loadPerformance(supabase, orgId),
    supabase.rpc("fn_monthly_pl", { p_org_id: orgId }),
  ]);

  const { revenue, expense: cost, revAOP: aopRevenue, expAOP: aopCost } = perf.company;
  const ebitda = revenue - cost;
  const aopEbitda = aopRevenue - aopCost;
  const pat = ebitda > 0 ? ebitda * (1 - TAX) : ebitda;

  const verticals = (bus ?? [])
    .map((b: any) => {
      const v = perf.of(b.id);
      return { name: `${b.code} · ${b.name}`, actual: v.revenue, aop: v.revAOP, attainment: v.revAOP > 0 ? (v.revenue / v.revAOP) * 100 : 0 };
    })
    .filter((v) => v.actual || v.aop)
    .sort((a, b) => b.actual - a.actual);

  const costLines = perf.accounts.filter((a) => a.type === "expense").map((a) => ({ name: a.name, aop: a.aop, actual: a.actual })).sort((a, b) => b.actual - a.actual);

  const monthly = (monthlyRaw ?? [])
    .slice(0, perf.months)
    .map((m: any) => ({ label: String(m.period_label), revenue: Number(m.revenue), expense: Number(m.expense), netIncome: Number(m.net_income) }));
  const asAt = monthly.length ? monthly[monthly.length - 1].label : CY_FY;

  const deck: MisDeck = {
    org: "Edme Insurance Brokers Limited",
    fy: CY_FY,
    asAt,
    monthsPosted: monthly.length,
    company: {
      revenue, cost, ebitda, pat,
      margin: revenue > 0 ? (ebitda / revenue) * 100 : 0,
      patMargin: revenue > 0 ? (pat / revenue) * 100 : 0,
      aopRevenue, aopCost, aopEbitda,
      taxRate: TAX * 100,
    },
    monthly,
    verticals,
    costLines,
  };

  return (
    <>
      <PageHeader title="MIS Deck (PPT)" subtitle={`One-click monthly MIS review — ${CY_FY} · as at ${asAt}`} />
      <MisDeckClient deck={deck} />
    </>
  );
}
