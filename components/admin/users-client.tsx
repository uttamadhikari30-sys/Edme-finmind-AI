"use client";

import { ask } from "@/lib/ui/ask";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { APPROVERS, DEPARTMENTS, DEPT_COST_TITLE, deptLabel } from "@/lib/dept-costs/model";
import { ROLE_LABEL } from "@/lib/roles";
import { createClient } from "@/lib/supabase/client";
import { dbMessage } from "@/lib/supabase/message";

const ROLES = [
  { id: "owner",   label: "Owner",         desc: "Full control of the workspace" },
  { id: "cfo",     label: "CFO",           desc: "Full data access and user management" },
  { id: "ceo",     label: "CEO",           desc: "View access to all data and Board reports" },
  { id: "finance", label: "Finance",       desc: "Post entries, reconcile, generate reports" },
  { id: "bh",      label: "Business Head", desc: "Access to own vertical and AOP submission" },
  { id: "viewer",  label: "Viewer",        desc: "View access across the workspace" },
];

const ROLE_TONE: Record<string, "navy" | "green" | "red" | "gold"> = {
  owner: "navy",
  cfo: "navy",
  ceo: "gold",
  finance: "green",
  bh: "navy",
  viewer: "gold",
};

type Member = {
  org_id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  last_sign_in_at: string | null;
  department?: string | null;
  designation?: string | null;
};

type Invite = {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  token: string;
  business_unit_id: string | null;
  created_at: string;
  accepted_at: string | null;
};

type BU = {
  id: string;
  code: string;
  name: string;
  manager_user_id: string | null;
  managing_director_id?: string | null;
  is_active: boolean;
};

export default function UsersClient({
  orgId,
  isAdmin,
  isOwner,
  members,
  invites,
  bus,
  openMds,
}: {
  orgId: string;
  isAdmin: boolean;
  isOwner: boolean;
  members: Member[];
  invites: Invite[];
  bus: BU[];
  /** Managing Directors on Reporting Structure who have no login yet. */
  openMds: { id: string; name: string }[];
}) {
  const router = useRouter();
  const supabase = createClient();
  // The database holds the same rule: only an Owner can add, change or remove an Owner.
  const roles = isOwner ? ROLES : ROLES.filter((r) => r.id !== "owner");
  const canEdit = (m: Member) => isAdmin && (isOwner || m.role !== "owner");
  const [showInvite, setShowInvite] = useState(false);
  const [mode, setMode] = useState<"direct" | "invite-link">("direct");
  const [inv, setInv] = useState({
    email: "",
    full_name: "",
    role: "finance",
    business_unit_id: "",
    department: "", approver: "", md: "",
  });
  const directors = bus.filter((b) => b.is_active && inv.md && b.managing_director_id === inv.md).map((b) => b.name).join(", ");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ email: string; link: string; emailSent: boolean } | null>(null);
  const [directSuccess, setDirectSuccess] = useState<{
    email: string;
    full_name: string | null;
    role: string;
    temp_password: string;
    email_sent: boolean;
    email_error: string | null;
  } | null>(null);

  // ── Edit member panel ──────────────────────────────────────────────
  const [editing, setEditing] = useState<Member | null>(null);
  const [editForm, setEditForm] = useState({ full_name: "", department: "", designation: "", role: "viewer" });
  const [resetPwd, setResetPwd] = useState("");
  const [resetResult, setResetResult] = useState<string | null>(null);

  function openEdit(m: Member) {
    setEditing(m);
    setEditForm({
      full_name: m.full_name ?? "",
      department: m.department ?? "",
      designation: m.designation ?? "",
      role: m.role,
    });
    setResetPwd("");
    setResetResult(null);
    setErr(null);
  }

  async function saveMember(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase
      .from("org_members")
      .update({
        full_name: editForm.full_name.trim() || null,
        department: editForm.department.trim() || null,
        designation: editForm.designation.trim() || null,
        role: editForm.role,
      })
      .eq("org_id", editing.org_id)
      .eq("user_id", editing.user_id)
      .select("user_id");
    setBusy(false);
    if (error || !data?.length) {
      setErr(error ? dbMessage(error, "The user was not changed. Please try again.") : "No changes were made.");
      return;
    }
    setEditing(null);
    router.refresh();
  }

  async function doResetPassword() {
    if (!editing) return;
    setBusy(true);
    setErr(null);
    setResetResult(null);
    const res = await fetch("/api/admin/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: editing.user_id, new_password: resetPwd }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setErr(data?.error ?? "Password reset failed");
      return;
    }
    setResetResult(data.password);
  }

  async function createUserDirect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setSuccess(null);
    setDirectSuccess(null);

    if (inv.role === "bh" && !inv.business_unit_id) {
      setBusy(false);
      setErr("Please select a vertical for the Business Head.");
      return;
    }

    if (inv.role === "dept" && !inv.department) {
      setBusy(false);
      setErr("Please choose the department for this login.");
      return;
    }

    if (inv.role === "hod" && !inv.approver) {
      setBusy(false);
      setErr("Please choose which head this login is for.");
      return;
    }

    const res = await fetch("/api/admin/create-user", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: inv.email.trim().toLowerCase(),
        full_name: inv.full_name || null,
        role: inv.role,
        business_unit_id: inv.role === "bh" ? inv.business_unit_id : null,
        managing_director_id: inv.role === "md" ? inv.md : null,
        department: inv.role === "dept" ? inv.department : null,
        approver: inv.role === "hod" ? inv.approver : null,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setErr(data?.error ?? "Could not create user");
      return;
    }
    setDirectSuccess({
      email: data.email,
      full_name: data.full_name,
      role: data.role,
      temp_password: data.temp_password,
      email_sent: Boolean(data.email_sent),
      email_error: data.email_error ?? null,
    });
    setErr(data.warning ?? null);
    setInv({ email: "", full_name: "", role: "finance", business_unit_id: "", department: "", approver: "", md: "" });
    router.refresh();
  }

  async function createInvite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setSuccess(null);

    if (inv.role === "bh" && !inv.business_unit_id) {
      setBusy(false);
      setErr("Please select a vertical for the Business Head.");
      return;
    }

    const cleanEmail = inv.email.trim().toLowerCase();

    // 1. Insert the invite record (this carries role + token + optional vertical)
    const { data: invite, error } = await supabase
      .from("org_invites")
      .insert({
        org_id: orgId,
        email: cleanEmail,
        full_name: inv.full_name || null,
        role: inv.role,
        business_unit_id: inv.role === "bh" ? inv.business_unit_id : null,
      })
      .select()
      .single();

    if (error || !invite) {
      setBusy(false);
      setErr(error ? dbMessage(error, "The invitation was not created. Please try again.") : "The invitation was not created. Please try again.");
      return;
    }

    const link = `${window.location.origin}/accept-invite?token=${invite.token}`;

    // 2. Trigger Supabase to send a one-time login email (magic link / OTP)
    //    Supabase will create the auth user on first click of the link.
    //    The link redirects to our /accept-invite page which auto-binds the role.
    const { error: otpErr } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: link,
        data: { full_name: inv.full_name || null },
      },
    });

    setBusy(false);
    setSuccess({
      email: cleanEmail,
      link,
      emailSent: !otpErr,
    });
    setInv({ email: "", full_name: "", role: "finance", business_unit_id: "", department: "", approver: "", md: "" });
    router.refresh();
  }

  async function resendOtp(invite: Invite) {
    setBusy(true);
    setErr(null);
    const link = `${window.location.origin}/accept-invite?token=${invite.token}`;
    const { error } = await supabase.auth.signInWithOtp({
      email: invite.email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: link,
        data: { full_name: invite.full_name },
      },
    });
    setBusy(false);
    if (error) {
      setErr(`The invitation email was not sent. ${error.message}`);
    } else {
      setSuccess({ email: invite.email, link, emailSent: true });
    }
  }

  const owners = members.filter((m) => m.role === "owner").length;

  async function changeRole(member: Member, newRole: string) {
    if (member.role === "owner" && newRole !== "owner" && owners < 2) return setErr("This is the only Owner. Please assign another Owner first.");
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase
      .from("org_members")
      .update({ role: newRole })
      .eq("org_id", member.org_id)
      .eq("user_id", member.user_id)
      .select("user_id");
    setBusy(false);
    if (error || !data?.length) setErr(error ? dbMessage(error, "The role was not changed. Please try again.") : "No changes were made. Only the Owner or CFO can change roles.");
    router.refresh();
  }

  async function removeMember(member: Member) {
    if (member.role === "owner" && owners < 2) return setErr("This is the only Owner. Please assign another Owner first.");
    if (!(await ask({ title: "Remove this user?", text: `${member.email} will lose access to the platform. What they entered is kept.`, action: "Remove", danger: true }))) return;
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase
      .from("org_members")
      .delete()
      .eq("org_id", member.org_id)
      .eq("user_id", member.user_id)
      .select("user_id");
    setBusy(false);
    if (error || !data?.length) setErr(error ? dbMessage(error, "The user was not removed. Please try again.") : "No user was removed. You cannot remove your own account.");
    router.refresh();
  }

  async function revokeInvite(id: string) {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.from("org_invites").delete().eq("id", id);
    setBusy(false);
    if (error) setErr(dbMessage(error, "The invitation was not withdrawn. Please try again."));
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {err && (
        <div className="text-[12px] font-medium text-edred bg-edred-50 border border-edred/20 rounded-lg px-3 py-2">
          {err}
        </div>
      )}

      {isAdmin && (
        <Card>
          <CardHeader
            title="Add a user"
            tag={{ label: "Admin", tone: "purple" }}
            right={
              <button
                onClick={() => setShowInvite((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-navy text-white text-xs font-semibold hover:bg-navy-800"
              >
                {showInvite ? "Hide form" : "New user"}
              </button>
            }
          />
          {showInvite && (
            <CardBody className="border-b border-[var(--border-2)] pb-0">
              <div className="flex gap-2 p-1 rounded-lg bg-bg-alt border border-[var(--border)] mb-4">
                <button
                  onClick={() => setMode("direct")}
                  className={`flex-1 py-2 px-3 rounded-md text-[12.5px] font-semibold transition ${
                    mode === "direct" ? "bg-navy text-white shadow-soft" : "text-ink-muted hover:text-navy"
                  }`}
                >
                  Create user with a temporary password
                </button>
                <button
                  onClick={() => {
                    setMode("invite-link");
                    if (["dept", "hod", "md"].includes(inv.role)) setInv({ ...inv, role: "finance" });
                  }}
                  className={`flex-1 py-2 px-3 rounded-md text-[12.5px] font-semibold transition ${
                    mode === "invite-link" ? "bg-navy text-white shadow-soft" : "text-ink-muted hover:text-navy"
                  }`}
                >
                  Send invitation link
                </button>
              </div>
            </CardBody>
          )}
          {showInvite && (
            <CardBody>
              <form
                onSubmit={mode === "direct" ? createUserDirect : createInvite}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Field label="Email">
                    <input
                      type="email"
                      required
                      value={inv.email}
                      onChange={(e) => setInv({ ...inv, email: e.target.value })}
                      placeholder="name@edmeinsurance.com"
                      className={inpCls}
                    />
                  </Field>
                  <Field label="Full name">
                    <input
                      type="text"
                      value={inv.full_name}
                      onChange={(e) => setInv({ ...inv, full_name: e.target.value })}
                      placeholder="Optional"
                      className={inpCls}
                    />
                  </Field>
                  <Field label="Role">
                    <select
                      value={inv.role}
                      onChange={(e) =>
                        setInv({
                          ...inv,
                          role: e.target.value,
                          business_unit_id: e.target.value === "bh" ? inv.business_unit_id : "",
                        })
                      }
                      className={inpCls}
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>{r.label} — {r.desc}</option>
                      ))}
                      {mode === "direct" && openMds.length > 0 && <option value="md">Managing Director: access to the verticals that report to them, and AOP approval</option>}
                      {mode === "direct" && <option value="dept">Department: enters its own costs only</option>}
                      {mode === "direct" && <option value="hod">Department Head: approves department costs only</option>}
                    </select>
                  </Field>
                </div>

                {inv.role === "dept" && (
                  <div className="rounded-xl border-2 border-navy/30 bg-navy-50/40 px-4 py-3.5">
                    <Field label="Department">
                      <select value={inv.department} onChange={(e) => setInv({ ...inv, department: e.target.value })} required className={inpCls}>
                        <option value="">Select department</option>
                        {DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                      </select>
                    </Field>
                    <div className="text-[12px] text-ink-muted mt-2">
                      This login opens {DEPT_COST_TITLE} for that department. It cannot see the P&amp;L, other departments or any other company data.
                    </div>
                  </div>
                )}

                {inv.role === "hod" && (
                  <div className="rounded-xl border-2 border-navy/30 bg-navy-50/40 px-4 py-3.5">
                    <Field label="Approver">
                      <select value={inv.approver} onChange={(e) => setInv({ ...inv, approver: e.target.value })} required className={inpCls}>
                        <option value="">Select head</option>
                        {APPROVERS.map((a) => <option key={a.id} value={a.id}>{a.label} — approves {a.departments.map(deptLabel).join(", ")}</option>)}
                      </select>
                    </Field>
                    <div className="text-[12px] text-ink-muted mt-2">
                      This login approves or sends back those departments&apos; costs before they reach Finance and the CFO. It cannot see the P&amp;L or any other company data.
                    </div>
                  </div>
                )}

                {inv.role === "md" && (
                  <div className="rounded-xl border-2 border-navy/30 bg-navy-50/40 px-4 py-3.5">
                    <Field label="Managing Director">
                      <select value={inv.md} onChange={(e) => setInv({ ...inv, md: e.target.value })} required className={inpCls}>
                        <option value="">Select Managing Director</option>
                        {openMds.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </Field>
                    <div className="text-[12px] text-ink-muted mt-2">
                      {inv.md && !directors ? "No director reports to them yet. Assign the directors on Reporting Structure. " : `This login shows ${directors || "the verticals that report to them"}, and approves or sends back their AOP before it reaches Finance. `}
                      Every Business Head keeps their own login and vertical.
                    </div>
                  </div>
                )}

                {/* Vertical selector — only shown for Business Head role */}
                {inv.role === "bh" && (
                  <div className="rounded-xl border-2 border-navy/30 bg-navy-50/40 px-4 py-3.5">
                    <div className="text-[11px] uppercase tracking-[1.5px] font-bold text-navy mb-1.5">
                      Assign vertical · <span className="text-edred">required for a Business Head</span>
                    </div>
                    <select
                      value={inv.business_unit_id}
                      onChange={(e) => setInv({ ...inv, business_unit_id: e.target.value })}
                      required
                      className={inpCls + " mt-1"}
                    >
                      <option value="">Select vertical</option>
                      {bus
                        .filter((b) => b.is_active)
                        .map((b) => {
                          const taken = members.find((m) => m.user_id === b.manager_user_id);
                          return (
                            <option key={b.id} value={b.id}>
                              {b.code} · {b.name}
                              {taken ? `  (currently: ${taken.full_name ?? taken.email})` : ""}
                            </option>
                          );
                        })}
                    </select>
                    <div className="text-[11px] text-ink-muted mt-1.5">
                      On accept, the invitee becomes Manager of this vertical and sees only their
                      vertical&apos;s P&amp;L / performance / VPB. If the vertical already has a
                      manager, this new BH replaces them.
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-edred text-white px-5 py-2.5 text-sm font-semibold hover:bg-edred-600 disabled:opacity-60 shadow-soft"
                  >
                    {busy
                      ? mode === "direct"
                        ? "Creating…"
                        : "Sending…"
                      : mode === "direct"
                      ? "Create user and generate password"
                      : "Send invitation"}
                  </button>
                </div>
              </form>

              {directSuccess && (
                <div className="mt-4 rounded-xl bg-edgreen-50 border border-edgreen/30 px-4 py-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="text-[13px] font-bold text-edgreen">
                      {directSuccess.email_sent
                        ? `User created. A temporary password has been emailed to ${directSuccess.email}`
                        : `User created. Please share these credentials with ${directSuccess.email}`}
                    </div>
                  </div>
                  {directSuccess.email_sent ? (
                    <div className="text-[11.5px] text-ink-muted mb-3 leading-relaxed">
                      The user will be <b>required to change the password</b> at first sign-in. The temporary password is also shown below in case the email is not received.
                    </div>
                  ) : directSuccess.email_error ? (
                    <div className="text-[11px] text-edred bg-edred-50 border border-edred/20 rounded-lg px-3 py-2 mb-3 leading-relaxed">
                      <b>Email not sent automatically.</b> {directSuccess.email_error} Please share the temporary password below.
                    </div>
                  ) : null}
                  <div className="space-y-2.5 bg-card border border-edgreen/30 rounded-lg p-3 font-mono text-[12px]">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] uppercase tracking-wider text-ink-subtle w-24">Email</span>
                      <code className="flex-1">{directSuccess.email}</code>
                      <button
                        onClick={() => navigator.clipboard?.writeText(directSuccess.email)}
                        className="text-[11px] font-bold px-2 py-1 rounded bg-navy text-white"
                      >
                        Copy
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] uppercase tracking-wider text-ink-subtle w-24">Temporary password</span>
                      <code className="flex-1 font-bold text-edred select-all">{directSuccess.temp_password}</code>
                      <button
                        onClick={() => navigator.clipboard?.writeText(directSuccess.temp_password)}
                        className="text-[11px] font-bold px-2 py-1 rounded bg-edred text-white"
                      >
                        Copy
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] uppercase tracking-wider text-ink-subtle w-24">Login URL</span>
                      <code className="flex-1 text-[11px] truncate">
                        {typeof window !== "undefined" ? window.location.origin : ""}/login
                      </code>
                      <button
                        onClick={() =>
                          navigator.clipboard?.writeText(`${window.location.origin}/login`)
                        }
                        className="text-[11px] font-bold px-2 py-1 rounded bg-navy text-white"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 text-[11px] text-ink-muted leading-relaxed">
                    This temporary password is shown <b>once</b>. Please share it securely. The user will be <b>required to change it</b> at first sign-in.
                  </div>
                  <button
                    onClick={() => {
                      const msg = `Welcome to FINMIND AI!\n\nLogin URL: ${window.location.origin}/login\nEmail: ${directSuccess.email}\nTemporary password: ${directSuccess.temp_password}\n\nYou will be asked to set your own password at first sign-in.`;
                      navigator.clipboard?.writeText(msg);
                    }}
                    className="mt-3 px-3 py-1.5 rounded-lg bg-edgreen text-white text-[11.5px] font-semibold hover:brightness-110"
                  >
                    Copy message
                  </button>
                </div>
              )}

              {success && (
                <div className="mt-4 rounded-xl bg-edgreen-50 border border-edgreen/30 px-4 py-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="text-[13px] font-bold text-edgreen">
                      {success.emailSent
                        ? `Sign-in email sent to ${success.email}`
                        : `Invitation created. Please share this link with ${success.email}`}
                    </div>
                  </div>
                  {success.emailSent && (
                    <div className="text-[11.5px] text-ink-muted mb-3">
                      They will receive an email with a sign-in link that adds them to the workspace with the selected role.
                    </div>
                  )}
                  <div className="text-[11px] uppercase tracking-wider font-bold text-edgreen mb-1.5">
                    Backup link (valid until accepted)
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-[11px] bg-card border border-edgreen/30 rounded px-2 py-1.5 font-mono break-all">
                      {success.link}
                    </code>
                    <button
                      onClick={() => navigator.clipboard?.writeText(success.link)}
                      className="text-[11px] font-semibold px-2.5 py-1.5 rounded bg-edgreen text-white hover:brightness-110"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              )}
            </CardBody>
          )}
        </Card>
      )}

      {/* Pending invites */}
      {isAdmin && invites.length > 0 && (
        <Card>
          <CardHeader title="Pending invitations" tag={{ label: `${invites.length}`, tone: "gold" }} />
          <CardBody className="p-0">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Vertical</th>
                  <th>Created</th>
                  <th colSpan={3}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invites.map((i) => {
                  const link = typeof window !== "undefined"
                    ? `${window.location.origin}/accept-invite?token=${i.token}`
                    : "";
                  const assignedBu = bus.find((b) => b.id === i.business_unit_id);
                  return (
                    <tr key={i.id}>
                      <td>{i.email}</td>
                      <td className="text-ink-muted">{i.full_name ?? "—"}</td>
                      <td><span className={`pill pill-${ROLE_TONE[i.role] || "navy"}`}>{ROLE_LABEL[i.role] ?? i.role}</span></td>
                      <td className="text-[11.5px]">
                        {assignedBu ? (
                          <span>
                            <span className="font-mono text-navy font-bold">{assignedBu.code}</span>{" "}
                            <span className="text-ink-muted">{assignedBu.name}</span>
                          </span>
                        ) : (
                          <span className="text-ink-subtle">—</span>
                        )}
                      </td>
                      <td className="text-ink-muted">{new Date(i.created_at).toLocaleDateString()}</td>
                      <td>
                        <button
                          onClick={() => resendOtp(i)}
                          disabled={busy}
                          className="text-[11px] text-navy font-semibold hover:underline disabled:opacity-50"
                        >
                          Resend email
                        </button>
                      </td>
                      <td>
                        <button
                          onClick={() => navigator.clipboard?.writeText(link)}
                          className="text-[11px] text-navy font-semibold hover:underline"
                          title={link}
                        >
                          Copy link
                        </button>
                      </td>
                      <td>
                        <button
                          onClick={() => revokeInvite(i.id)}
                          className="text-[11px] text-edred font-semibold hover:underline"
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      {/* Members */}
      <Card>
        <CardHeader title="Members" tag={{ label: `${members.length}`, tone: "navy" }} />
        <CardBody className="p-0">
          <table className="fm-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Name</th>
                <th>Dept / Designation</th>
                <th>Role</th>
                <th>Last sign-in</th>
                {isAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.user_id}>
                  <td className="font-semibold">{m.email}</td>
                  <td className="text-ink-muted">{m.full_name ?? "—"}</td>
                  <td className="text-[11.5px]">
                    {m.department || m.designation ? (
                      <span>
                        {m.designation && <span className="font-semibold text-ink">{m.designation}</span>}
                        {m.designation && m.department && <span className="text-ink-subtle"> · </span>}
                        {m.department && <span className="text-ink-muted">{m.department}</span>}
                      </span>
                    ) : (
                      <span className="text-ink-subtle">—</span>
                    )}
                  </td>
                  <td>
                    {canEdit(m) ? (
                      <select
                        value={m.role}
                        onChange={(e) => changeRole(m, e.target.value)}
                        className="rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[11.5px] focus:border-navy outline-none"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>{r.label}</option>
                        ))}
                      </select>
                    ) : (
                      <span className={`pill pill-${ROLE_TONE[m.role] || "navy"}`}>{ROLE_LABEL[m.role] ?? m.role}</span>
                    )}
                  </td>
                  <td className="text-ink-muted">
                    {m.last_sign_in_at ? new Date(m.last_sign_in_at).toLocaleString() : "—"}
                  </td>
                  {isAdmin && (
                    <td>
                      {canEdit(m) && <div className="flex items-center gap-3 justify-end">
                        <button
                          onClick={() => openEdit(m)}
                          className="text-[11px] text-navy font-semibold hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => removeMember(m)}
                          className="text-[11px] text-edred font-semibold hover:underline"
                        >
                          Remove
                        </button>
                      </div>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {/* ── Edit member modal ──────────────────────────────────────── */}
      {editing && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={() => setEditing(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-card rounded-2xl shadow-deep border border-[var(--border)] max-h-[90vh] overflow-y-auto animate-fade-up"
          >
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between bg-gradient-to-br from-navy to-navy-800 text-white rounded-t-2xl">
              <div>
                <div className="font-serif text-[17px] font-bold leading-none">Edit member</div>
                <div className="text-[11px] text-white/70 mt-1">{editing.email}</div>
              </div>
              <button onClick={() => setEditing(null)} className="px-1 text-[13px] font-semibold text-white/80 hover:text-white">
                Close
              </button>
            </div>

            <form onSubmit={saveMember} className="p-5 space-y-3">
              <Field label="Full name">
                <input
                  className={inpCls}
                  value={editForm.full_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="e.g. Asheesh Handa"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Department">
                  <input
                    className={inpCls}
                    value={editForm.department}
                    onChange={(e) => setEditForm((f) => ({ ...f, department: e.target.value }))}
                    placeholder="e.g. Corporate"
                  />
                </Field>
                <Field label="Designation">
                  <input
                    className={inpCls}
                    value={editForm.designation}
                    onChange={(e) => setEditForm((f) => ({ ...f, designation: e.target.value }))}
                    placeholder="e.g. Business Head"
                  />
                </Field>
              </div>
              <Field label="Role">
                <select
                  className={inpCls}
                  value={editForm.role}
                  onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label} — {r.desc}
                    </option>
                  ))}
                </select>
              </Field>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-navy text-white font-semibold text-[13px] py-2.5 hover:bg-navy-800 disabled:opacity-60"
              >
                {busy ? "Saving…" : "Save changes"}
              </button>
            </form>

            {/* Reset password */}
            <div className="px-5 pb-5">
              <div className="rounded-xl border border-edred/20 bg-edred-50/50 p-4">
                <div className="text-[11px] uppercase tracking-[1.5px] font-bold text-edred mb-2">
                  Reset password
                </div>
                <div className="flex items-center gap-2">
                  <input
                    className={inpCls}
                    value={resetPwd}
                    onChange={(e) => setResetPwd(e.target.value)}
                    placeholder="New password (min 8)"
                  />
                  <button
                    type="button"
                    onClick={doResetPassword}
                    disabled={busy || resetPwd.trim().length < 8}
                    className="flex-shrink-0 px-3 py-2 rounded-lg bg-edred text-white text-[12px] font-semibold hover:bg-edred-600 disabled:opacity-50"
                  >
                    Reset
                  </button>
                </div>
                {resetResult && (
                  <div className="mt-2 text-[11.5px] text-edgreen font-semibold">
                    Password set to <code className="font-mono bg-card px-1.5 py-0.5 rounded border border-edgreen/30">{resetResult}</code>. Please share it with the user securely.
                  </div>
                )}
                <div className="mt-2 text-[11px] text-ink-muted leading-relaxed">
                  Sets the password now. They choose their own the next time they sign in.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const inpCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-navy focus:bg-card outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[11px] uppercase tracking-[1.5px] font-bold text-ink-subtle">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}
