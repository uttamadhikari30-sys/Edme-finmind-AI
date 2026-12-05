import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MisDeckClient, { type MisDeck } from "@/components/mis/mis-deck-client";

export const dynamic = "force-dynamic";
const CY_FY = "FY 2026-27";
const SENTINEL = "00000000-0000-0000-0000-000000000000";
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

  const [{ data: bus }, { data: cmp }, { data: accts }, { data: monthlyRaw }] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    supabase.rpc("fn_aop_vs_actual", { p_org_id: orgId, p_cy_fy: CY_FY }),
    supabase.rpc("fn_account_bridge", { p_org_id: orgId, p_cy_fy: CY_FY }),
    supabase.rpc("fn_monthly_pl", { p_org_id: orgId }),
  ]);

  const company = (cmp ?? []).find((r: any) => r.business_unit_id === SENTINEL);
  const revenue = Number(company?.actual_revenue ?? 0);
  const cost = Number(company?.actual_expense ?? 0);
  const aopRevenue = Number(company?.aop_revenue ?? 0);
  const aopCost = Number(company?.aop_expense ?? 0);
  const ebitda = revenue - cost;
  const aopEbitda = aopRevenue - aopCost;
  const pat = ebitda * (1 - TAX);

  const buName = new Map((bus ?? []).map((b: any) => [b.id, `${b.code} · ${b.name}`]));
  const verticals = (cmp ?? [])
    .filter((r: any) => r.business_unit_id && r.business_unit_id !== SENTINEL)
    .map((r: any) => {
      const act = Number(r.actual_revenue), aop = Number(r.aop_revenue);
      return { name: buName.get(r.business_unit_id) ?? "—", actual: act, aop, attainment: aop > 0 ? (act / aop) * 100 : 0 };
    })
    .sort((a, b) => b.actual - a.actual);

  const costLines = (accts ?? [])
    .filter((a: any) => a.account_type === "expense")
    .map((a: any) => ({ name: a.account_name, aop: Number(a.aop), actual: Number(a.actual) }))
    .sort((a, b) => b.actual - a.actual);

  const monthly = (monthlyRaw ?? [])
    .filter((m: any) => Number(m.revenue) > 0)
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
