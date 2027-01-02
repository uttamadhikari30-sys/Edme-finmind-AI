import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AddUsers from "@/components/admin/add-users";
import DeptLogins, { type DeptLogin } from "@/components/admin/dept-logins";
import UsersClient from "@/components/admin/users-client";
import { unitLabel } from "@/lib/scope";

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

  const people = (members as any[]) ?? [], units = (bus as any[]) ?? [], logins = ((depts as any[]) ?? []) as DeptLogin[], isOwner = membership.role === "owner";
  const nameOf = (id: string | null) => { const p = people.find((m) => m.user_id === id); return p ? p.full_name ?? p.email : null; };
  const active = units.filter((b) => b.is_active);
  return (
    <>
      {isAdmin ? (
        <AddUsers
          title="Users & Roles"
          subtitle="Add users, and change their name, email address, role or password."
          orgId={membership.org_id}
          isOwner={isOwner}
          taken={[...people, ...logins].map((p) => p.email).filter(Boolean)}
          verticals={active.map((b) => ({ id: b.id, code: b.code, name: b.name, head: nameOf(b.manager_user_id) }))}
          directors={((mds as any[]) ?? []).map((d) => ({ id: d.id, name: d.name, verticals: active.filter((b) => b.managing_director_id === d.id).map(unitLabel).join(", ") }))}
        />
      ) : (
        <PageHeader title="Users & Roles" subtitle="Users of this workspace. Only administrators can add users or change roles." />
      )}
      <div className="space-y-4">
        <UsersClient me={me.id} isAdmin={isAdmin} isOwner={isOwner} members={people} invites={invites ?? []} bus={units} />
        {isAdmin && <DeptLogins users={logins} />}
      </div>
    </>
  );
}
