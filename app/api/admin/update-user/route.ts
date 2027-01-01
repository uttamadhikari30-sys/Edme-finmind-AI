import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authAdmin } from "@/lib/supabase/auth-admin";
import { dbMessage } from "@/lib/supabase/message";
import { logAudit } from "@/lib/audit";
import { approverLabel, deptLabel, isApprover } from "@/lib/dept-costs/model";
import { accessBody, EMAIL, hasLogin, MIN_PASSWORD, ROLES } from "@/lib/users/logins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = { user_id?: string; full_name?: string; email?: string; password?: string; role?: string; department?: string; designation?: string; access?: string };
const no = (error: string, status: number) => NextResponse.json({ error }, { status });
const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : undefined);

/**
 * POST /api/admin/update-user
 * Body: { user_id } and what changes: full_name, email, password; for a company member also role, department
 * and designation; for a department login also access ("dept:hr", "hod:chro").
 *
 * Owner / CFO only, and only an Owner changes an Owner. The sign-in address and password are held by Supabase
 * Auth, the rest by org_members or dept_users: both change, or neither. The password is never logged.
 */
export async function POST(req: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return no("Changing users is not configured on the server. The service key must be added in the hosting settings.", 503);

  const supabase = createClient();
  const { data: { user: caller } } = await supabase.auth.getUser();
  if (!caller) return no("Your session has ended. Please sign in again.", 401);
  const { data: me } = await supabase.from("org_members").select("org_id, role").eq("user_id", caller.id).limit(1).maybeSingle();
  if (!me || !["owner", "cfo"].includes(me.role)) return no("Only the Owner or CFO can change users.", 403);

  const body = (await req.json().catch(() => ({}))) as Body;
  if (!body.user_id) return no("Choose the user to change.", 400);
  const [asMember, asDept] = await Promise.all([
    supabase.from("v_org_members_with_email").select("user_id, full_name, email, role, department, designation").eq("org_id", me.org_id).eq("user_id", body.user_id).maybeSingle(),
    supabase.from("dept_users").select("user_id, full_name, email, department, approver").eq("org_id", me.org_id).eq("user_id", body.user_id).maybeSingle(),
  ]);
  if (asMember.error || asDept.error) return no("The user could not be read. Please try again.", 500);
  const m = asMember.data as any, d = m ? null : (asDept.data as any), was = m ?? d;
  if (!was) return no("This user was not found in your company.", 404);
  if (m?.role === "owner" && me.role !== "owner") return no("Only an Owner can change an Owner.", 403);

  // What is asked for, checked before anything is changed.
  const name = text(body.full_name), email = text(body.email)?.toLowerCase(), password = typeof body.password === "string" ? body.password.trim() : "";
  if (name === "") return no("Enter the name.", 400);
  if (email !== undefined && !EMAIL.test(email)) return no("Enter a valid email address.", 400);
  if (password && password.length < MIN_PASSWORD) return no(`The password must have at least ${MIN_PASSWORD} characters.`, 400);

  const row: Record<string, string | null> = {};
  if (name !== undefined && name !== (was.full_name ?? "")) row.full_name = name;
  const newEmail = email !== undefined && email !== String(was.email ?? "").toLowerCase() ? email : null;
  if (m) {
    for (const k of ["department", "designation"] as const) { const v = text(body[k]); if (v !== undefined && v !== (m[k] ?? "")) row[k] = v || null; }
    if (body.role !== undefined && body.role !== m.role) {
      if (!ROLES.some((r) => r.id === body.role)) return no("Select a valid role.", 400);
      if (body.role === "owner" && me.role !== "owner") return no("Only an Owner can add another Owner.", 403);
      row.role = body.role;
    }
  } else {
    if (newEmail) row.email = newEmail;
    if (body.access !== undefined) {
      const to = accessBody(body.access), department = to.role === "dept" ? to.department : null, approver = to.role === "hod" ? to.approver : null;
      if (!hasLogin(department) && !isApprover(approver)) return no("Choose what the login is for.", 400);
      if (department !== d.department || approver !== d.approver) { row.department = department; row.approver = approver; }
    }
  }
  if (!Object.keys(row).length && !newEmail && !password) return NextResponse.json({ ok: true, changed: false });

  // A member is changed as the person asking, so the database's own rules and audit entry for roles apply.
  const db: any = m ? supabase : createAdminClient();
  const put = (values: Record<string, unknown>) => db.from(m ? "org_members" : "dept_users").update(values).eq("org_id", me.org_id).eq("user_id", was.user_id).select("user_id");
  if (Object.keys(row).length) {
    const { data, error } = await put(row);
    if (error || !data?.length) return no(error ? dbMessage(error, "The user was not changed. Please try again.") : "The user was not changed. Please try again.", 409);
  }
  if (newEmail || password || row.full_name) {
    const r = await authAdmin("PUT", `/${was.user_id}`, {
      ...(newEmail && { email: newEmail, email_confirm: true }),
      ...(password && { password }),
      // Metadata is merged, so their other details stay. They choose their own password next.
      user_metadata: { ...(row.full_name && { full_name: row.full_name }), ...(password && was.user_id !== caller.id && { must_change_password: true }) },
    });
    if (r.error) {
      if (Object.keys(row).length) await put(Object.fromEntries(Object.keys(row).map((k) => [k, was[k] ?? null])));
      return no(r.error, r.taken ? 409 : 500);
    }
  }

  const login = (x: { department: string | null; approver: string | null }) => (x.approver ? `${approverLabel(x.approver)} (approver)` : deptLabel(x.department ?? ""));
  const moved = !m && ("department" in row || "approver" in row), after = { ...was, ...row, email: newEmail ?? was.email };
  const what = [row.full_name && "name", newEmail && "email address", password && "password", moved && "login", m && ("department" in row || "designation" in row) && "department or designation"].filter(Boolean);
  // The database records a change of role itself.
  if (what.length) await logAudit(supabase, {
    orgId: me.org_id, user: caller, role: me.role, action: "user.update", entity: m ? "org_members" : "dept_users",
    summary: `Changed the ${what.join(", ").replace(/, ([^,]*)$/, " and $1")} of ${was.full_name || was.email}`,
    metadata: {
      target_user_id: was.user_id, target_email: after.email,
      ...(row.full_name && { earlier_name: was.full_name, new_name: row.full_name }), ...(newEmail && { earlier_email: was.email, new_email: newEmail }),
      ...(moved && { earlier_login: login(was), new_login: login(after) }),
    },
  });
  return NextResponse.json({ ok: true, changed: true });
}
