import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import DriverAllocationClient from "@/components/allocation/driver-allocation-client";
import { byAopRevenue, RULES_FROM, RULES_START } from "@/lib/allocation/model";
import { ALLOCATION_EDITORS, fyOf, loadAllocation, misBegun } from "@/lib/allocation/server";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { aopRevenue } from "@/lib/pl/head-data";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

export default async function AllocationRulesPage() {
  const user = await requireUser();
  const supabase = createClient();

  const { data: membership, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;
  if ((membership.role || "").toLowerCase() === "bh") redirect("/dashboard");
  const orgId = membership.org_id;

  const [rulesQ, targetsQ, accountsQ, busQ, allocation, cost] = await Promise.all([
    supabase
      .from("allocation_rules")
      .select("*")
      .eq("org_id", orgId)
      .neq("method", "driver")
      .order("priority"),
    supabase
      .from("allocation_rule_targets")
      .select("*"),
    supabase
      .from("chart_of_accounts")
      .select("id, account_code, account_name, account_type")
      .eq("org_id", orgId)
      .order("account_code"),
    supabase
      .from("business_units")
      .select("id, code, name")
      .eq("org_id", orgId)
      .order("code"),
    loadAllocation(supabase, orgId),
    loadCostConfig(supabase, orgId),
  ]);
  const begun = misBegun(), years = { mis: fyOf("mis"), aop: fyOf("aop") };

  return (
    <>
      <PageHeader
        title="Allocation Rules"
        subtitle={`How Mid Office and Support cost reaches the verticals, from ${RULES_FROM}${begun ? "" : `: in the AOP now, in the Latest Estimate and MIS Actual from ${RULES_START}`}`}
        right={membership.role !== "viewer" && <Link href="/aop-allocation" className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy">See the impact on each vertical</Link>}
      />
      <DriverAllocationClient
        {...allocation}
        shares={byAopRevenue(allocation.shares, aopRevenue(cost))}
        cost={cost}
        years={years}
        begun={begun}
        canEdit={ALLOCATION_EDITORS.includes(membership.role)}
        fixed={{ orgId, rules: rowsOf(rulesQ), targets: rowsOf(targetsQ), accounts: rowsOf(accountsQ), bus: rowsOf(busQ) }}
      />
    </>
  );
}
