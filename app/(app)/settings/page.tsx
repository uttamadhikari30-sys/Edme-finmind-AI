import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/roles";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import PageHeader from "@/components/ui/page-header";
import ChangePassword from "@/components/settings/change-password";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const supabase = createClient();
  const { data: membership, error: unread } = await supabase
    .from("org_members")
    .select("org_id, role, full_name, organizations(name, slug, currency, fiscal_year_start_month, created_at)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (unread) throw unread;

  const org = membership?.organizations as any;

  return (
    <>
      <PageHeader title="Settings" subtitle="Organisation and account settings." />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader title="Organisation" />
          <CardBody>
            <Row label="Name" value={org?.name} />
            <Row label="Currency" value={org?.currency} />
            <Row label="Fiscal year starts" value={new Date(2000, (org?.fiscal_year_start_month ?? 4) - 1).toLocaleString("en-IN", { month: "long" })} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Your account" />
          <CardBody>
            <Row label="Email" value={user.email ?? "—"} />
            <Row label="Display name" value={membership?.full_name ?? (user.user_metadata?.full_name as string) ?? "—"} />
            <Row label="Role" value={ROLE_LABEL[membership?.role] ?? "Member"} />
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Change password" />
        <CardBody>
          <ChangePassword />
        </CardBody>
      </Card>
    </>
  );
}

function Row({ label, value }: { label: string; value: any }) {
  return (
    <div className="flex items-center py-2 border-b border-[var(--border-2)] last:border-0">
      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle w-1/3">{label}</div>
      <div className="text-sm text-ink">{value || "—"}</div>
    </div>
  );
}
