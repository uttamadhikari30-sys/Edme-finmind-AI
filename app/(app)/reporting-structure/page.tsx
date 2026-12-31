import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import ReportingStructureClient from "@/components/admin/reporting-structure-client";
import { loadReportingSetup } from "@/lib/aop/managing-directors";

export const dynamic = "force-dynamic";

export default async function ReportingStructurePage() {
  const user = await requireUser();
  const supabase = createClient();
  const { data: m, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!m) return null;
  const [data, { data: people }] = await Promise.all([
    loadReportingSetup(supabase, (m as any).org_id),
    supabase.from("v_org_members_with_email").select("user_id, full_name, email, role"),
  ]);
  return (
    <>
      <PageHeader title="Reporting Structure" subtitle={data.ready ? "Who reports to which Managing Director, how the verticals are grouped for the P&L, and which branch belongs to which director" : "Which director reports to which Managing Director, and which branch belongs to which director"} />
      <ReportingStructureClient data={data} people={(people as any[]) ?? []} canEdit={["owner", "cfo"].includes((m as any).role)} />
    </>
  );
}
