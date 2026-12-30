import { createClient } from "@/lib/supabase/server";
import { rowsOf } from "@/lib/supabase/rows";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import BusinessUnitsClient from "@/components/admin/business-units-client";

export const dynamic = "force-dynamic";

export default async function BusinessUnitsPage() {
  const user = await requireUser();
  const supabase = createClient();

  const { data: membership, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;

  const isAdmin = ["owner", "cfo"].includes(membership.role);
  const orgId = membership.org_id;

  const [busQ, { data: members }, companiesQ] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, code, name, description, manager_user_id, is_active, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase.from("v_org_members_with_email").select("user_id, full_name, email, role"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
  ]);
  const bus = rowsOf(busQ), companies = rowsOf(companiesQ);

  return (
    <>
      <PageHeader
        title="Business Verticals"
        subtitle={
          isAdmin
            ? "Maintain verticals and assign Business Heads"
            : "View only. Administrators can make changes."
        }
      />
      <BusinessUnitsClient
        orgId={orgId}
        isAdmin={isAdmin}
        verticals={(bus as any[]) ?? []}
        members={(members as any[]) ?? []}
        companies={(companies as any[]) ?? []}
      />
    </>
  );
}
