import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import PageHeader from "@/components/ui/page-header";
import AuditTrail, { type AuditRow } from "@/components/settings/audit-trail";

export const dynamic = "force-dynamic";

const ADMIN_ROLES = ["owner", "cfo", "ceo"];

export default async function AuditPage() {
  const user = await requireUser();
  const supabase = createClient();
  const { data: membership } = await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .single();

  const role = (membership?.role as string | undefined)?.toLowerCase();
  const isAdmin = !!role && ADMIN_ROLES.includes(role);

  let auditRows: AuditRow[] = [];
  if (isAdmin && membership?.org_id) {
    const { data } = await supabase
      .from("audit_log")
      .select("id, created_at, actor_email, actor_name, actor_role, action, entity, summary, metadata")
      .eq("org_id", membership.org_id)
      .order("created_at", { ascending: false })
      .limit(500);
    auditRows = (data as AuditRow[]) ?? [];
  }

  return (
    <>
      <PageHeader title="Audit Trail" subtitle="Who changed what across the Edme Platform — every posting, approval and edit." />

      {isAdmin ? (
        <AuditTrail rows={auditRows} />
      ) : (
        <Card>
          <CardHeader title="Audit Trail" tag={{ label: "Admins only", tone: "navy" }} />
          <CardBody>
            <p className="text-sm text-ink-muted">
              The audit trail records who changed what across the workspace. It is visible to Owner, CFO and CEO roles.
            </p>
          </CardBody>
        </Card>
      )}
    </>
  );
}
