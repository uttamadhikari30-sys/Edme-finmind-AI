import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AllocationRulesClient from "@/components/allocation/allocation-rules-client";
import DriverAllocationClient from "@/components/allocation/driver-allocation-client";
import { ALLOCATION_EDITORS, fyOf, loadAllocation } from "@/lib/allocation/server";
import { loadCostConfig } from "@/lib/pl/cost-config";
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
  const rules = rowsOf(rulesQ), canEdit = ALLOCATION_EDITORS.includes(membership.role);

  return (
    <>
      <PageHeader
        title="Allocation Rules"
        subtitle="How Mid Office and Support cost is shared across the verticals"
      />
      <DriverAllocationClient {...allocation} cost={cost} years={{ mis: fyOf("mis"), aop: fyOf("aop") }} canEdit={canEdit} />
      <details className="mt-6">
        <summary className="cursor-pointer text-[13.5px] font-semibold text-navy">Fixed percentage rules ({rules.length})</summary>
        <div className="mt-3">
          <AllocationRulesClient
            orgId={orgId}
            rules={rules}
            targets={rowsOf(targetsQ)}
            accounts={rowsOf(accountsQ)}
            bus={rowsOf(busQ)}
            canEdit={canEdit}
          />
        </div>
      </details>
    </>
  );
}
