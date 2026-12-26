import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import DimensionPerfClient from "@/components/sales/dimension-perf-client";
import { loadSalesData, rollup, totals } from "@/lib/sales/policy-rollups";

export const dynamic = "force-dynamic";

export default async function IndustryPerformancePage() {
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
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");
  const orgId = member.org_id;

  const data = await loadSalesData(supabase, orgId);
  const rows = rollup(data.rows, (r) => r.industry, (x) => x);
  const tot = totals(data.rows);

  return (
    <>
      <PageHeader title="Industry Performance" subtitle="Revenue (brokerage), GWP, yield & growth by client industry from policies placed in the last 12 months" />
      <DimensionPerfClient rows={rows} totals={tot} dimLabel="industries" dimHeader="INDUSTRY" />
    </>
  );
}
