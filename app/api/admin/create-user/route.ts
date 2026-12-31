import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTempPasswordEmail } from "@/lib/email/send-temp-password";
import { logAudit } from "@/lib/audit";
import { tempPassword } from "@/lib/temp-password";
import { approverLabel, isApprover, isDept } from "@/lib/dept-costs/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/create-user
 * Body: { email, full_name, role, business_unit_id?, managing_director_id? }
 *
 * 1. Verifies the caller is an org admin (owner/cfo).
 * 2. Generates a random 10-char temp password.
 * 3. Uses Supabase service-role admin API to create the user with that password.
 *    - user_metadata.must_change_password = true → forces change on first login.
 * 4. Adds them to org_members with the requested role + assigns vertical if BH. A Managing Director
 *    ("md") is a Business Head without a vertical, linked to their name on Reporting Structure.
 * 5. AUTO-EMAILS the temp password to the new user (via Resend, if RESEND_API_KEY is set).
 * 6. Returns the temp password + email-delivery status so the admin UI can show
 *    confirmation, or fall back to manual share if the email failed.
 *
 * The user is forced to change their password on first login (handled by
 * middleware.ts → /force-password-change route).
 */
export async function POST(req: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    return NextResponse.json(
      {
        error:
          "User creation is not configured on the server. The service key must be added in the hosting settings.",
      },
      { status: 503 }
    );
  }

  // 1. Authenticate the caller and check they're an admin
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
    return NextResponse.json({ error: "Only the Owner or CFO can create users." }, { status: 403 });
  }

  const body = (await req.json()) as {
    email?: string;
    full_name?: string;
    role?: string;
    business_unit_id?: string;
    managing_director_id?: string;
    department?: string;
    approver?: string;
  };

  const email = body.email?.trim().toLowerCase();
  let fullName = body.full_name?.trim() || null;
  const role = body.role?.trim() ?? "viewer";
  const buId = body.business_unit_id || null;

  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (!["owner", "cfo", "ceo", "finance", "bh", "viewer", "dept", "hod", "md"].includes(role)) {
    return NextResponse.json({ error: "Select a valid role." }, { status: 400 });
  }
  if (role === "owner" && callerMember.role !== "owner") {
    return NextResponse.json({ error: "Only an Owner can add another Owner." }, { status: 403 });
  }
  if (role === "bh" && !buId) {
    return NextResponse.json({ error: "Select a vertical for the Business Head." }, { status: 400 });
  }

  // Department logins see the department cost page and nothing else.
  const department = role === "dept" ? body.department : null;
  if (role === "dept" && !isDept(department)) {
    return NextResponse.json({ error: "Choose the department for this login." }, { status: 400 });
  }

  // Department heads approve their departments' cost on that same page.
  const approver = role === "hod" ? body.approver : null;
  if (role === "hod" && !isApprover(approver)) {
    return NextResponse.json({ error: "Choose which head this login is for." }, { status: 400 });
  }
  const portal = role === "dept" || role === "hod";

  // The link to their name opens the AOP of the directors who report to them. Nobody else's vertical changes hands.
  let md: { id: string; name: string } | null = null;
  if (role === "md") {
    const { data, error } = body.managing_director_id
      ? await supabase.from("managing_directors").select("id, name, user_id").eq("org_id", callerMember.org_id).eq("id", body.managing_director_id).maybeSingle()
      : { data: null, error: null };
    if (error || !data) return NextResponse.json({ error: "Choose the Managing Director for this login." }, { status: 400 });
    if (data.user_id) return NextResponse.json({ error: `${data.name} already has a login. It can be changed on Reporting Structure.` }, { status: 409 });
    md = data;
    fullName ??= data.name;
  }

  // 2. Generate temp password — 10 chars, mixed case + digits + symbol
  const password = tempPassword();

  // 3. Create the auth user via Supabase admin API (using service_role key)
  const createRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true, // skip email verification — admin is vouching
      user_metadata: {
        full_name: fullName,
        must_change_password: true,
        // Only decides which page opens first. Access is decided by dept_users.
        ...(portal ? { portal: "department" } : {}),
        created_by: caller.email,
        created_at: new Date().toISOString(),
      },
    }),
  });

  const admin = createAdminClient();
  let newUserId: string;
  let existed = false;
  if (createRes.ok) {
    newUserId = (await createRes.json()).id as string;
  } else {
    const errText = await createRes.text();
    if (!/already (been )?registered|already exists/i.test(errText)) {
      return NextResponse.json({ error: `The user could not be created: ${errText.slice(0, 200)}` }, { status: 500 });
    }
    // The login exists. If it belongs to nobody any more (they were removed
    // earlier), bring it back; otherwise it is managed in the Members list.
    let found: string | null = null;
    for (let page = 1; page <= 20 && !found; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      found = (data?.users as any[] | undefined)?.find((u) => u.email?.toLowerCase() === email)?.id ?? null;
      if (!data || data.users.length < 200) break;
    }
    const [m, d] = found
      ? await Promise.all([admin.from("org_members").select("user_id").eq("user_id", found).limit(1), admin.from("dept_users").select("user_id").eq("user_id", found).limit(1)])
      : [null, null];
    if (!found || !m || !d || m.error || d.error || m.data.length || d.data.length) {
      return NextResponse.json({ error: md ? `${email} already has a login. Please choose it for ${md.name} on Reporting Structure.` : `${email} already has a login. Change their role or vertical in the Members list.` }, { status: 409 });
    }
    const { error } = await admin.auth.admin.updateUserById(found, {
      password,
      user_metadata: { full_name: fullName, must_change_password: true, portal: portal ? "department" : null },
    });
    if (error) return NextResponse.json({ error: `This login could not be restored: ${error.message}` }, { status: 500 });
    newUserId = found;
    existed = true;
  }

  // 4. Add to org_members.
  //    Use the service-role (admin) client: the caller's RLS context only allows
  //    inserting a membership for themselves (`members_insert_self`), so inserting
  //    a row for the NEW user must bypass RLS — otherwise the auth user is created
  //    but left orphaned with no membership (invisible in the users list).
  // A department login is deliberately NOT a member: membership opens company data.
  const { error: memErr } =
    portal
      ? await admin.from("dept_users").insert({ org_id: callerMember.org_id, user_id: newUserId, department, approver, full_name: fullName, email, created_by: caller.id })
      : await admin.from("org_members").insert({ org_id: callerMember.org_id, user_id: newUserId, role: md ? "bh" : role, full_name: fullName, ...(md && { designation: "Managing Director" }) });
  if (memErr) {
    // Roll back the orphaned auth user so the admin can retry cleanly.
    if (!existed) await fetch(`${supabaseUrl}/auth/v1/admin/users/${newUserId}`, {
      method: "DELETE",
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    }).catch(() => {});
    return NextResponse.json(
      { error: `The user could not be added to the organisation: ${memErr.message}` },
      { status: 500 }
    );
  }

  let warning = "";
  // 5. Assign as vertical manager if BH (admin client — bypasses RLS)
  if (role === "bh" && buId) {
    const { data: set, error } = await admin.from("business_units").update({ manager_user_id: newUserId }).eq("id", buId).eq("org_id", callerMember.org_id).select("id");
    if (error || !set?.length) warning = "The user was created, but the vertical could not be assigned. Please assign it on Business Verticals.";
  }
  if (md) {
    const { data: set, error } = await admin.from("managing_directors").update({ user_id: newUserId }).eq("id", md.id).eq("org_id", callerMember.org_id).is("user_id", null).select("id");
    if (error || !set?.length) warning = `The user was created, but the login could not be linked to ${md.name}. Please choose it on Reporting Structure.`;
  }

  // 6. Auto-email the temp password to the new user.
  //    Uses the request origin so the login link matches the deployment (preview,
  //    production, or localhost). Falls back to APP_URL env var if set.
  const origin =
    process.env.APP_URL ||
    req.nextUrl.origin ||
    `${req.headers.get("x-forwarded-proto") ?? "https"}://${req.headers.get("host") ?? ""}`;
  const loginUrl = `${origin.replace(/\/$/, "")}/login`;

  const emailResult = await sendTempPasswordEmail({
    to: email,
    fullName,
    tempPassword: password,
    loginUrl,
    createdBy: caller.email ?? null,
  });

  await logAudit(admin, {
    orgId: callerMember.org_id,
    user: caller,
    role: callerMember.role,
    action: "user.create",
    entity: portal ? "dept_users" : "org_members",
    summary: `Created ${role === "dept" ? `${department} department` : role === "hod" ? approverLabel(approver!) : md ? "Managing Director" : role} user ${email}${fullName ? ` (${fullName})` : ""}`,
    metadata: { email, full_name: fullName, role, department, approver, business_unit_id: buId, managing_director_id: md?.id ?? null, new_user_id: newUserId, email_sent: emailResult.sent },
  });

  return NextResponse.json({
    ok: true,
    user_id: newUserId,
    email,
    full_name: fullName,
    role,
    business_unit_id: buId,
    temp_password: password,
    email_sent: emailResult.sent,
    email_provider: emailResult.provider,
    email_error: emailResult.sent ? null : emailResult.reason ?? null,
    warning: warning || null,
    note: emailResult.sent
      ? "The temporary password has been emailed to the user, who must change it at first sign-in."
      : "Email delivery is not configured. Please share the temporary password securely; the user must change it at first sign-in.",
  });
}
