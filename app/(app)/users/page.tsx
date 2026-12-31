import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import DeptLogins, { type DeptLogin } from "@/components/admin/dept-logins";
import UsersClient from "@/components/admin/users-client";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const me = await requireUser();
  const supabase = createClient();

  const { data: membership, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", me.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;

  if (!membership) return null;
  const isAdmin = ["owner", "cfo"].includes(membership.role);

  const [{ data: members }, { data: invites }, { data: bus }, { data: depts }, { data: mds }] = await Promise.all([
    supabase
      .from("v_org_members_with_email")
      .select("*")
      .order("role"),
    isAdmin
      ? supabase
          .from("org_invites")
          .select("id, email, full_name, role, token, business_unit_id, created_at, accepted_at")
          .eq("org_id", membership.org_id)
          .is("accepted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as any[] }),
    supabase
      .from("business_units")
      .select("id, code, name, manager_user_id, managing_director_id, is_active")
      .eq("org_id", membership.org_id)
      .order("code"),
    isAdmin
      ? supabase.from("dept_users").select("user_id, department, approver, full_name, email, is_active").eq("org_id", membership.org_id).order("department")
      : Promise.resolve({ data: [] as any[] }),
    isAdmin
      ? supabase.from("managing_directors").select("id, name").eq("org_id", membership.org_id).is("user_id", null).order("name")
      : Promise.resolve({ data: [] as any[] }),
  ]);

  return (
    <>
      <PageHeader
        title="Users & Roles"
        subtitle={
          isAdmin
            ? "Manage user access, roles and Business Head assignments."
            : "Users of this workspace. Only administrators can invite users or change roles."
        }
      />
      <UsersClient
        orgId={membership.org_id}
        isAdmin={isAdmin}
        isOwner={membership.role === "owner"}
        members={members ?? []}
        invites={invites ?? []}
        bus={(bus as any[]) ?? []}
        openMds={(mds as any[]) ?? []}
      />
      {isAdmin && <DeptLogins users={((depts as any[]) ?? []) as DeptLogin[]} />}
    </>
  );
}
