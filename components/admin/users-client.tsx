"use client";

import { ask } from "@/lib/ui/ask";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import EditUser, { type EditedUser } from "@/components/admin/edit-user";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";
import { ROLE_LABEL } from "@/lib/roles";
import { createClient } from "@/lib/supabase/client";
import { dbMessage } from "@/lib/supabase/message";
import { ROLES } from "@/lib/users/logins";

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
};

const ACTION = "text-[12.5px] font-semibold text-navy hover:underline disabled:opacity-50";

/** Open invitations, and everyone who belongs to the company. */
export default function UsersClient({ me, isAdmin, isOwner, members, invites, bus }: {
  /** The id of the person looking. */
  me: string;
  isAdmin: boolean;
  isOwner: boolean;
  members: Member[];
  invites: Invite[];
  bus: { id: string; code: string; name: string }[];
}) {
  const router = useRouter();
  const supabase = createClient();
  // The database holds the same rule: only an Owner can add, change or remove an Owner.
  const roles = isOwner ? ROLES : ROLES.filter((r) => r.id !== "owner");
  const canEdit = (m: Member) => isAdmin && (isOwner || m.role !== "owner");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<EditedUser | null>(null);
  const setErr = (text: string) => setMsg({ ok: false, text });
  const owners = members.filter((m) => m.role === "owner").length;

  async function removeMember(member: Member) {
    if (member.role === "owner" && owners < 2) return setErr("This is the only Owner. Please assign another Owner first.");
    if (!(await ask({ title: "Remove this user?", text: `${member.email} will lose access to the platform. What they entered is kept.`, action: "Remove", danger: true }))) return;
    setBusy(true);
    setMsg(null);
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

  const linkOf = (i: Invite) => `${window.location.origin}/accept-invite?token=${i.token}`;
  async function resend(i: Invite) {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.auth.signInWithOtp({ email: i.email, options: { shouldCreateUser: true, emailRedirectTo: linkOf(i), data: { full_name: i.full_name } } });
    setBusy(false);
    setMsg(error ? { ok: false, text: `The invitation email was not sent. ${error.message}` } : { ok: true, text: `An email with a sign-in link was sent to ${i.email}.` });
  }
  async function revokeInvite(id: string) {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from("org_invites").delete().eq("id", id);
    setBusy(false);
    if (error) setErr(dbMessage(error, "The invitation was not withdrawn. Please try again."));
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {msg && <div role="status" className={`rounded-lg border px-3 py-2 text-[12.5px] font-medium ${msg.ok ? "border-edgreen/40 text-edgreen" : "border-edred/40 text-edred"}`}>{msg.text}</div>}

      {isAdmin && invites.length > 0 && (
        <Card>
          <CardHeader title="Pending invitations" tag={{ label: `${invites.length}` }} />
          <CardBody className="overflow-x-auto p-0">
            <table className="fm-table">
              <thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Vertical</th><th>Created</th><th /></tr></thead>
              <tbody>
                {invites.map((i) => {
                  const unit = bus.find((b) => b.id === i.business_unit_id);
                  return (
                    <tr key={i.id}>
                      <td>{i.email}</td>
                      <td className="text-ink-muted">{i.full_name ?? "—"}</td>
                      <td><span className="pill pill-navy">{ROLE_LABEL[i.role] ?? i.role}</span></td>
                      <td className="text-[12.5px] text-ink-muted">{unit ? `${unit.name} (${unit.code})` : "—"}</td>
                      <td className="text-ink-muted">{dayLabel(istDate(i.created_at))}</td>
                      <td>
                        <div className="flex justify-end gap-4 whitespace-nowrap">
                          <button onClick={() => resend(i)} disabled={busy} className={ACTION}>Resend email</button>
                          <button onClick={() => navigator.clipboard?.writeText(linkOf(i))} className={ACTION}>Copy link</button>
                          <button onClick={() => revokeInvite(i.id)} disabled={busy} className={`${ACTION} !text-[var(--red)]`}>Withdraw</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Members" tag={{ label: `${members.length}` }} />
        <CardBody className="overflow-x-auto p-0">
          <table className="fm-table">
            <thead><tr><th>Email</th><th>Name</th><th>Dept / Designation</th><th>Role</th><th>Last sign-in</th>{isAdmin && <th />}</tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.user_id}>
                  <td className="font-semibold">{m.email}</td>
                  <td className="text-ink-muted">{m.full_name ?? "—"}</td>
                  <td className="text-[12.5px] text-ink-muted">{[m.designation, m.department].filter(Boolean).join(", ") || "—"}</td>
                  <td><span className="pill pill-navy">{ROLE_LABEL[m.role] ?? m.role}</span></td>
                  <td className="text-ink-muted">{m.last_sign_in_at ? new Date(m.last_sign_in_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "—"}</td>
                  {isAdmin && (
                    <td>
                      {canEdit(m) && (
                        <div className="flex justify-end gap-4 whitespace-nowrap">
                          <button onClick={() => setEditing({ user_id: m.user_id, email: m.email, full_name: m.full_name, role: m.role, department: m.department, designation: m.designation })} className={ACTION}>Edit</button>
                          <button onClick={() => removeMember(m)} disabled={busy} className={`${ACTION} !text-[var(--red)]`}>Remove</button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {editing && <EditUser user={editing} roles={roles} self={editing.user_id === me} onClose={() => setEditing(null)} />}
    </div>
  );
}
