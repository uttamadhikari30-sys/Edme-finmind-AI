import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import PLStatementClient from "@/components/pl/pl-statement-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { closedMonths, monthsLabel, scopedValues } from "@/lib/pl/head-data";
import { computeHead, type Vals } from "@/lib/pl/head-structure";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { myVerticals } from "@/lib/own-vertical";
import { isOf, rowsOf } from "@/lib/supabase/rows";
import NoVertical from "@/components/ui/no-vertical";

export const dynamic = "force-dynamic";

export default async function PLPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = membership.role;
  const mine = role === "bh" && user ? await myVerticals(supabase, orgId, user.id) : null;
  if (mine && !mine.ids.length) return <NoVertical />;
  const cost = await loadCostConfig(supabase, orgId, mine?.only);

  const [unitsQ, companiesQ] = await Promise.all([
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
  const inCr = (v: Vals) => { const h = computeHead(v), cr = (x: number) => +(x / 1e7).toFixed(2); return { revenue: cr(h.REV_TOTAL), distribution_fees: cr(h.FEES), net_revenue: cr(h.NET_FEES), front_office: cr(h.FO_TOTAL), mid_office: cr(h.MO_TOTAL), common: cr(h.CC_TOTAL), ebitda: cr(h.EBITDA) }; };

  return (
    <>
      <PageHeader
        title="P&L Statement"
        subtitle={
          mine
            ? `P&L of ${mine.your}: Actual, AOP, Latest Estimate and variance`
            : "Detailed P&L: Actual, AOP, Latest Estimate and variance"
        }
      />
      <PLStatementClient
        bus={rowsOf(unitsQ).filter((b) => isOf(mine?.only, b.id))}
        companies={rowsOf(companiesQ)}
        lockedBuId={mine?.one ? mine.ids[0] : null}
        cost={cost}
      />
      <div className="mt-4">
        <AIInsightsCard
          page="pl"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            period: monthsLabel(cost, months),
            actual_cr: inCr(scopedValues("mis_actual", months, cost)),
            aop_cr: inCr(scopedValues("mis_aop", months, cost)),
            note: "Suggest which cost lines and accounts to investigate, and where cost differs most from the AOP.",
          }}
        />
      </div>
    </>
  );
}
