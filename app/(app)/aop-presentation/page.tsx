import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import AopPresentationClient, { type PresRow } from "@/components/aop/aop-presentation-client";
import { fetchAopDetails } from "@/lib/aop-details";
import { fyFor } from "@/lib/dept-costs/model";

export const dynamic = "force-dynamic";

const PLAN_FY = fyFor(1);
const BASIS_FY = fyFor(0);

export default async function AopPresentationPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!member) return null;
  const role = (member.role || "").toLowerCase();
  if (role === "bh") redirect("/dashboard");
  const orgId = member.org_id;

  const { data: bus } = await supabase
    .from("business_units")
    .select("id, code, name")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .order("code");

  const { data: basisPol } = await supabase
    .from("policies")
    .select("business_unit_id, brokerage_amt")
    .eq("org_id", orgId)
    .eq("fiscal_year", BASIS_FY);

  const { data: ver } = await supabase
    .from("aop_versions")
    .select("status")
    .eq("org_id", orgId)
    .eq("fiscal_year", PLAN_FY)
    .maybeSingle();
  const status = (((ver as any)?.status as string) || "draft") as string;

  const details = await fetchAopDetails(supabase, orgId, PLAN_FY);

  const ly = new Map<string, number>();
  (basisPol ?? []).forEach((p: any) => {
    ly.set(p.business_unit_id, (ly.get(p.business_unit_id) ?? 0) + (Number(p.brokerage_amt) || 0));
  });

  const rows: PresRow[] = (bus ?? []).map((b: any) => {
    const d = details[b.id];
    return {
      code: b.code,
      name: b.name,
      brokerage: d?.brokerage ?? 0,
      ownCost: d?.ownCost ?? 0,
      midOffice: d?.midOffice ?? 0,
      support: d?.support ?? 0,
      overhead: d?.overhead ?? 0,
      lyBrokerage: ly.get(b.id) ?? 0,
      clientCount: d?.clientCount ?? 0,
    };
  });

  return (
    <AopPresentationClient
      org="Edme Platform MIS"
      planFy={PLAN_FY}
      basisFy={BASIS_FY}
      status={status}
      rows={rows}
    />
  );
}
