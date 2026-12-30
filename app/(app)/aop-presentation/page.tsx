import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import AopPresentationClient from "@/components/aop/aop-presentation-client";
import { planYear } from "@/lib/aop/plan-year";
import { loadAopSummary } from "@/lib/aop/summary";

export const dynamic = "force-dynamic";

export default async function AopPresentationPage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: member, error: unread } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");

  const { fy: planFy, basis } = await planYear(supabase, member.org_id);
  const { rows, version } = await loadAopSummary(supabase, member.org_id, planFy);
  return <AopPresentationClient planFy={planFy} basisFy={basis} status={version} rows={rows.filter((r) => r.revenue > 0 || r.ownCost > 0 || r.overhead > 0)} />;
}
