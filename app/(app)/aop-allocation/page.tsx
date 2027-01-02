import { redirect } from "next/navigation";
import AllocationPLClient from "@/components/allocation/allocation-pl-client";
import PageHeader from "@/components/ui/page-header";
import { baseOf, loadFigures } from "@/lib/allocation/figures";
import { RULES_START } from "@/lib/allocation/model";
import { ALLOCATION_EDITORS, loadAllocation, misBegun } from "@/lib/allocation/server";
import { requireUser } from "@/lib/auth";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { booksOf } from "@/lib/pl/head-data";
import { createClient } from "@/lib/supabase/server";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

/** The AOP of every vertical by the way Mid Office and Support cost is shared: Finance and the CFO try a method, see whom it
 *  hits by how much, and put it into the P&L. */
export default async function AllocationPLPage() {
  const user = await requireUser();
  const supabase = createClient();
  const { data: member, error: unread } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  const role = (member.role || "").toLowerCase();
  if (role === "bh" || role === "viewer") redirect("/dashboard"); // they may not see what the drivers go by
  const orgId = member.org_id;
  const [cost, allocation, all] = await Promise.all([
    loadCostConfig(supabase, orgId, undefined, { aop: true }),
    loadAllocation(supabase, orgId),
    supabase.from("business_units").select("id, code, name, is_active").eq("org_id", orgId).order("code"),
  ]);
  const books = booksOf("aop_plan", cost), base = new Set(books?.units.map((u) => u.id)), units = rowsOf<{ id: string; code: string; name: string; is_active: boolean }>(all as any).filter((u) => u.is_active || base.has(u.id));
  const figures = await loadFigures(supabase, orgId, cost, allocation.volumes, units.filter((u) => u.is_active).map((u) => u.id));

  return (
    <>
      <PageHeader title="Allocation wise P&L" subtitle={`${books?.nextFy ?? ""} · What each way of sharing Mid Office and Support cost means for every vertical`} />
      <AllocationPLClient
        fy={books?.nextFy ?? ""}
        units={units.map(({ id, code, name }) => ({ id, code, name }))}
        base={baseOf(cost, units.map((u) => u.id))}
        figures={figures}
        pools={allocation.pools.filter((p) => p.purpose === "aop")}
        frozen={!!books?.nextFixed}
        misFrom={misBegun() ? "" : RULES_START}
        canEdit={ALLOCATION_EDITORS.includes(role)}
      />
    </>
  );
}
