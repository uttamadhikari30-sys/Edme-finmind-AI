import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import SalesMapClient from "@/components/geo/sales-map-client";
import { NOT_TAGGED } from "@/lib/sales/data-cuts";
import { loadSalesData, rollup, totals, type Rollup } from "@/lib/sales/policy-rollups";

export const dynamic = "force-dynamic";

export default async function SalesMapPage({ searchParams }: { searchParams: { /** A state to start on, from a link. */ state?: string } }) {
  await requireUser();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member, error } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");
  const orgId = member.org_id;

  const data = await loadSalesData(supabase, orgId);
  const branchName = Object.fromEntries(data.branches.map((b) => [b.id, b.name]));
  const buName = Object.fromEntries(data.bus.map((b) => [b.id, b.name]));

  const byState = rollup(data.rows, (r) => r.state, (s) => s);
  const tot = totals(data.rows);

  const drill: Record<string, { branches: Rollup[]; industries: Rollup[]; verticals: Rollup[] }> = {};
  for (const s of byState) {
    const rs = data.rows.filter((r) => (r.state || NOT_TAGGED) === s.key);
    drill[s.key] = {
      branches: rollup(rs, (r) => r.branch_id, (id) => branchName[id] ?? "—"),
      industries: rollup(rs, (r) => r.industry, (x) => x),
      verticals: rollup(rs, (r) => r.business_unit_id, (id) => buName[id] ?? "—"),
    };
  }

  return (
    <>
      <PageHeader
        title="Sales Map"
        subtitle={`Revenue (brokerage) by state, ${data.label} · Select a state to view its branches, industries and sales heads`}
      />
      <SalesMapClient key={searchParams.state ?? ""} open={searchParams.state} byState={byState} drill={drill} total={tot.revenue} totals={tot} period={data.label} />
    </>
  );
}
