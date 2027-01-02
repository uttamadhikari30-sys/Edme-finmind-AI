import { redirect } from "next/navigation";
import AllocationPLClient from "@/components/allocation/allocation-pl-client";
import PageHeader from "@/components/ui/page-header";
import { loadSharing } from "@/lib/allocation/sharing";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** The AOP of every vertical by the way Mid Office and Support cost is shared: Finance and the CFO choose the drivers, see
 *  whom they hit by how much, and put them into the P&L. */
export default async function AllocationPLPage() {
  const user = await requireUser();
  const supabase = createClient();
  const { data: member, error: unread } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  const role = (member.role || "").toLowerCase();
  if (role === "bh" || role === "viewer") redirect("/dashboard"); // they may not see what the drivers go by
  const { volumes: _, ...data } = await loadSharing(supabase, member.org_id, role);

  return (
    <>
      <PageHeader title="Allocation wise P&L" subtitle={`AOP ${data.fy}. Choose what each cost is shared by; the impact on every vertical shows at once`} />
      <AllocationPLClient data={data} />
    </>
  );
}
