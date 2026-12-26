import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { tempPassword } from "@/lib/temp-password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/reset-password
 * Body: { user_id, new_password? }
 *
 * Owner / CFO only. Resets a workspace member's password via the Supabase
 * service-role admin API. If no password is supplied a strong temp one is
 * generated. Returns the password so the admin can share it with the user.
 */
export async function POST(req: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    return NextResponse.json(
      { error: "Password reset is not configured on the server. The service key must be added in the hosting settings." },
      { status: 503 }
    );
  }

  const supabase = createClient();
  const {
    data: { user: caller },
  } = await supabase.auth.getUser();
  if (!caller) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });

  const { data: callerMember } = await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", caller.id)
    .limit(1)
    .maybeSingle();
  if (!callerMember || !["owner", "cfo"].includes(callerMember.role)) {
    return NextResponse.json({ error: "Only the Owner or CFO can reset passwords." }, { status: 403 });
  }

  const body = (await req.json()) as { user_id?: string; new_password?: string };
  const userId = body.user_id;
  if (!userId) return NextResponse.json({ error: "user_id is required." }, { status: 400 });

  // Target must be a member of the caller's org
  const [{ data: asMember }, { data: asDept }] = await Promise.all([
    supabase.from("org_members").select("user_id, full_name, role").eq("org_id", callerMember.org_id).eq("user_id", userId).maybeSingle(),
    supabase.from("dept_users").select("user_id, full_name").eq("org_id", callerMember.org_id).eq("user_id", userId).maybeSingle(),
  ]);
  const target = asMember ?? asDept;
  if (!target) {
    return NextResponse.json({ error: "User is not a member of your workspace." }, { status: 404 });
  }

  if ((asMember as any)?.role === "owner" && callerMember.role !== "owner") {
    return NextResponse.json({ error: "Only an Owner can reset an Owner's password." }, { status: 403 });
  }

  const supplied = body.new_password?.trim();
  if (supplied && supplied.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }
  const newPassword = supplied && supplied.length >= 8 ? supplied : tempPassword();

  const res = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    // Metadata is merged, so their other details stay. They choose their own next.
    body: JSON.stringify({ password: newPassword, ...(userId === caller.id ? {} : { user_metadata: { must_change_password: true } }) }),
  });

  if (!res.ok) {
    const t = await res.text();
    return NextResponse.json({ error: `The password could not be reset: ${t.slice(0, 200)}` }, { status: 500 });
  }

  await logAudit(supabase, {
    orgId: callerMember.org_id,
    user: caller,
    role: callerMember.role,
    action: "user.reset_password",
    entity: "auth.users",
    summary: `Reset password for ${(target as any).full_name || "a workspace member"}`,
    metadata: { target_user_id: userId, target_name: (target as any).full_name ?? null },
  });

  return NextResponse.json({ ok: true, password: newPassword });
}
