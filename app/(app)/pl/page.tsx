import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import PLStatementClient from "@/components/pl/pl-statement-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { closedMonths, getHeadValues, monthsLabel } from "@/lib/pl/head-data";
import { computeHead, type Vals } from "@/lib/pl/head-structure";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { ownVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";

export const dynamic = "force-dynamic";

export default async function PLPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = membership.role;
  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }
  const cost = await loadCostConfig(supabase, orgId, scopeBuId ?? undefined);

  const [{ data: bus }, { data: companiesList }] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, code, name, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
  ]);

  const months = closedMonths(cost);
  const inCr = (v: Vals) => { const h = computeHead(v), cr = (x: number) => +(x / 1e7).toFixed(2); return { revenue: cr(h.REV_TOTAL), front_office: cr(h.FO_TOTAL), mid_office: cr(h.MO_TOTAL), common: cr(h.CC_TOTAL), ebitda: cr(h.EBITDA) }; };

  return (
    <>
      <PageHeader
        title="Profit & Loss Statement"
        subtitle={
          scopeBuId
            ? "P&L of your vertical: Actual, AOP, Prior Year, Latest Estimate and variance"
            : "Detailed P&L: Actual, AOP, Prior Year, Latest Estimate and variance"
        }
      />
      <PLStatementClient
        bus={bus ?? []}
        companies={(companiesList as any[]) ?? []}
        lockedBuId={scopeBuId}
        cost={cost}
      />
      <div className="mt-4">
        <AIInsightsCard
          page="pl"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            period: monthsLabel(cost, months),
            actual_cr: inCr(getHeadValues("mis_actual", months, cost)),
            aop_cr: inCr(getHeadValues("mis_aop", months, cost)),
            note: "P&L for an Indian general insurance broker. Suggest where to compress overhead, which accounts to investigate, and how the cost mix compares to industry peers.",
          }}
        />
      </div>
    </>
  );
}
