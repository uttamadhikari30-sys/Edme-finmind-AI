import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import DriverAllocationClient, { type Show } from "@/components/allocation/driver-allocation-client";
import { RULES_FROM, RULES_START } from "@/lib/allocation/model";
import { misBegun } from "@/lib/allocation/server";
import { loadSharing } from "@/lib/allocation/sharing";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

export default async function AllocationRulesPage({ searchParams }: { searchParams?: { show?: string } }) {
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
  const orgId = membership.org_id, begun = misBegun();

  const [rulesQ, targetsQ, accountsQ, busQ, ...books] = await Promise.all([
    supabase.from("allocation_rules").select("*").eq("org_id", orgId).neq("method", "driver").order("priority"),
    supabase.from("allocation_rule_targets").select("*"),
    supabase.from("chart_of_accounts").select("id, account_code, account_name, account_type").eq("org_id", orgId).order("account_code"),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    loadSharing(supabase, orgId, membership.role),
    ...(begun ? [loadSharing(supabase, orgId, membership.role, "mis")] : []),
  ]);
  const show = (["impact", "volumes", "fixed"] as Show[]).find((x) => x === searchParams?.show);

  return (
    <>
      <PageHeader
        title="Allocation Rules"
        subtitle={`What Mid Office and Support cost is shared by, from ${RULES_FROM}${begun ? "" : `: in the AOP now, in the Latest Estimate and MIS Actual from ${RULES_START}`}`}
        right={membership.role !== "viewer" && <Link href="/aop-allocation" className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy">Open the Allocation wise P&L</Link>}
      />
      <DriverAllocationClient
        books={books.map(({ volumes: _, ...d }) => d)} volumes={books[0].volumes} show={show}
        fixed={{ orgId, rules: rowsOf(rulesQ), targets: rowsOf(targetsQ), accounts: rowsOf(accountsQ), bus: rowsOf(busQ) }}
      />
    </>
  );
}
