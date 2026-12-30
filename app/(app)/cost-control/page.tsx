import { ASSISTANT } from "@/lib/ui/assistant";
import { rowsOf } from "@/lib/supabase/rows";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import CostControlClient from "@/components/cost/cost-control-client";
import { loadCostConfig } from "@/lib/pl/cost-config";

export const dynamic = "force-dynamic";

export default async function CostControlPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard"); // Finance function
  const orgId = member.org_id;

  const bus = rowsOf(await supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"));
  const cost = await loadCostConfig(supabase, orgId);
  const canEdit = ["owner", "finance"].includes((member.role || "").toLowerCase());

  return (
    <>
      <PageHeader
        title="Cost Control"
        subtitle={`Payroll, travel and administrative cost by Direct, Mid Office and Support. Totals come from the ledger; a change to the split updates MIS, AOP, month-on-month and ${ASSISTANT}.`}
      />
      <CostControlClient bus={bus} cost={cost} canEdit={canEdit} />
    </>
  );
}
