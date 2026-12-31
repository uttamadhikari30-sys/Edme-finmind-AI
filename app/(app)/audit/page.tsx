import { createClient } from "@/lib/supabase/server";
import { rowsOf } from "@/lib/supabase/rows";
import { requireUser } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import PageHeader from "@/components/ui/page-header";
import AuditTrail, { type AuditRow } from "@/components/settings/audit-trail";

export const dynamic = "force-dynamic";

const ADMIN_ROLES = ["owner", "cfo", "ceo"];
/** The latest entries, as many as one read of the database returns comfortably. */
const MOST = 500;

export default async function AuditPage() {
  const user = await requireUser();
  const supabase = createClient();
  const { data: membership, error: unread } = await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (unread) throw unread;

  const role = (membership?.role as string | undefined)?.toLowerCase();
  const isAdmin = !!role && ADMIN_ROLES.includes(role);

  let auditRows: AuditRow[] = [];
  if (isAdmin && membership?.org_id) {
    const log = await supabase
      .from("audit_log")
      .select("id, created_at, actor_email, actor_name, actor_role, action, entity, summary, metadata")
      .eq("org_id", membership.org_id)
      .order("created_at", { ascending: false })
      .limit(MOST);
    auditRows = rowsOf<AuditRow>(log as any);
  }

  return (
    <>
      <PageHeader title="Audit Trail" subtitle="A complete record of every posting, approval and change across the Edme Platform." />

      {isAdmin ? (
        <AuditTrail rows={auditRows} most={MOST} />
      ) : (
        <Card>
          <CardHeader title="Audit Trail" tag={{ label: "Restricted to administrators", tone: "navy" }} />
          <CardBody>
            <p className="text-sm text-ink-muted">
              The audit trail records every change made in the workspace. It is available to the Owner, CFO and CEO.
            </p>
          </CardBody>
        </Card>
      )}
    </>
  );
}
