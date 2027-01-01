"use client";

import { ask } from "@/lib/ui/ask";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import EditUser from "@/components/admin/edit-user";
import { createClient } from "@/lib/supabase/client";
import { dbMessage } from "@/lib/supabase/message";
import { hasLogin, ROLES } from "@/lib/users/logins";
import { APPROVERS, approverLabel, DEPARTMENTS, deptLabel } from "@/lib/dept-costs/model";

/** Departments in their usual order, then the heads. */
const place = (u: DeptLogin) => (u.approver ? 100 + APPROVERS.findIndex((a) => a.id === u.approver) : DEPARTMENTS.findIndex((d) => d.id === u.department));
export type DeptLogin = { user_id: string; department: string | null; approver: string | null; full_name: string | null; email: string; is_active: boolean };

/** Logins for the departments that submit costs, and the heads who approve them. */
export default function DeptLogins({ users }: { users: DeptLogin[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<DeptLogin | null>(null);
  // Finance's own cost is entered by the Finance users among the members, and the Sales Team's by the Business Heads.
  const none = DEPARTMENTS.filter((d) => hasLogin(d.id) && d.id !== "finance" && !users.some((u) => u.department === d.id && u.is_active)).map((d) => d.label);
  const noHead = APPROVERS.filter((a) => !users.some((u) => u.approver === a.id && u.is_active)).map((a) => a.label);

  async function toggle(u: DeptLogin) {
    if (u.is_active && !(await ask({ title: "Deactivate this login?", text: `${u.email} will no longer be able to sign in. Costs already entered are kept.`, action: "Deactivate", danger: true }))) return;
    setBusy(true); setErr(null);
    const { error } = await createClient().rpc("fn_dept_user_active", { p_user: u.user_id, p_active: !u.is_active });
    setErr(error ? dbMessage(error, "The login was not changed. Please try again.") : null);
    setBusy(false);
    router.refresh();
  }

  return (
    <Card>
      <CardHeader title="Department and approver logins" tag={{ label: `${users.length}` }} />
      <CardBody className="p-0">
        <p className="px-5 py-3 text-[12.5px] text-ink-muted">
          {none.length ? `No active login yet for ${none.join(", ")}.` : "All departments have a login."}
          {noHead.length > 0 && <span className="mt-1 block"><b className="text-ink">Approver missing: {noHead.join(", ")}.</b> Costs remain pending at that step until the head has a login.</span>}
        </p>
        {err && <p role="alert" className="mx-5 mb-3 rounded-lg border border-edred/40 px-3 py-2 text-[12.5px] text-edred">{err}</p>}
        {users.length > 0 && (
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead><tr><th>Login for</th><th>Name</th><th>Email</th><th>Status</th><th /></tr></thead>
              <tbody>
                {[...users].sort((a, b) => place(a) - place(b) || (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email)).map((u) => (
                  <tr key={u.user_id}>
                    <td className="font-semibold">{u.approver ? `${approverLabel(u.approver)} (approver)` : deptLabel(u.department ?? "")}</td><td className="text-ink-muted">{u.full_name ?? "—"}</td><td>{u.email}</td>
                    <td><span className={`pill ${u.is_active ? "pill-green" : "pill-navy"}`}>{u.is_active ? "Active" : "Inactive"}</span></td>
                    <td className="whitespace-nowrap text-right">
                      <button disabled={busy} onClick={() => setEditing(u)} className="mr-4 text-[12.5px] font-semibold text-navy hover:underline disabled:opacity-50">Edit</button>
                      <button disabled={busy} onClick={() => toggle(u)} className="text-[12.5px] font-semibold text-navy hover:underline disabled:opacity-50">{u.is_active ? "Deactivate" : "Activate"}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
      {editing && <EditUser user={{ user_id: editing.user_id, email: editing.email, full_name: editing.full_name, access: editing.approver ? `hod:${editing.approver}` : `dept:${editing.department}` }} roles={ROLES} self={false} onClose={() => setEditing(null)} />}
    </Card>
  );
}
