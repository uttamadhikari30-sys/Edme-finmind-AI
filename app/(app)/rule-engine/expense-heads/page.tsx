import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import ExpenseHeadsClient from "@/components/rules/expense-heads-client";
import { RULES_FROM } from "@/lib/allocation/model";
import { loadCostConfig } from "@/lib/pl/cost-config";

export const dynamic = "force-dynamic";

export default async function ExpenseHeadsPage() {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const role = ((member as any).role as string).toLowerCase();
  if (role === "bh") redirect("/dashboard");

  return (
    <>
      <PageHeader title="Expense Heads" subtitle={`What Mid Office and Support cost is made of, from ${RULES_FROM}: one setting for the AOP, the Latest Estimate and MIS Actual`} />
      <ExpenseHeadsClient cost={await loadCostConfig(supabase, (member as any).org_id)} canEdit={["owner", "cfo", "finance"].includes(role)} />
    </>
  );
}
