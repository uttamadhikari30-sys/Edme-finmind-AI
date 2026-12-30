"use client";

import { ask } from "@/lib/ui/ask";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { dbMessage } from "@/lib/supabase/message";
import { APPROVERS, approverLabel, DEPARTMENTS, deptLabel } from "@/lib/dept-costs/model";

export type DeptLogin = { user_id: string; department: string | null; approver: string | null; full_name: string | null; email: string; is_active: boolean };

/** Logins for the departments that submit costs, and the heads who approve them. */
export default function DeptLogins({ users }: { users: DeptLogin[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const none = DEPARTMENTS.filter((d) => !users.some((u) => u.department === d.id && u.is_active)).map((d) => d.label);
  const noHead = APPROVERS.filter((a) => !users.some((u) => u.approver === a.id && u.is_active)).map((a) => a.label);

  async function toggle(u: DeptLogin) {
    if (u.is_active && !(await ask({ title: "Deactivate this login?", text: `${u.email} will no longer be able to sign in. Costs already entered are kept.`, action: "Deactivate", danger: true }))) return;
    setBusy(u.user_id); setMsg(null);
    const { error } = await createClient().rpc("fn_dept_user_active", { p_user: u.user_id, p_active: !u.is_active });
    setMsg(error ? { ok: false, text: dbMessage(error, "The login was not changed. Please try again.") } : null);
    setBusy(null);
    router.refresh();
  }
  async function reset(u: DeptLogin) {
    if (!(await ask({ title: "Create a new password?", text: `The current password of ${u.email} will stop working immediately.`, action: "Create password" }))) return;
    setBusy(u.user_id); setMsg(null);
    const r = await fetch("/api/admin/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: u.user_id }) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? { ok: true, text: `New password for ${u.email}: ${j.password}` } : { ok: false, text: j.error || "The password was not changed. Please try again." });
    setBusy(null);
  }

  return (
    <div className="mt-4">
      <Card>
        <CardHeader title="Department and approver logins" tag={{ label: `${users.length}`, tone: "navy" }} />
        <CardBody className="p-0">
          <p className="px-5 py-3 text-[12.5px] text-ink-muted">
            {none.length ? `No active login yet for ${none.join(", ")}. Add one with “New user” above and choose the Department role.` : "All departments have a login."}
            {noHead.length > 0 && <span className="mt-1 block"><b className="text-ink">Approver missing: {noHead.join(", ")}.</b> Costs remain pending at that step until the head has a login. Select the Department Head role to add one.</span>}
          </p>
          {msg && <p className={`mx-5 mb-3 rounded-lg border px-3 py-2 text-[12.5px] ${msg.ok ? "border-edgreen/40 text-edgreen" : "border-edred/40 text-edred"}`}>{msg.text}</p>}
          {users.length > 0 && (
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead><tr><th>Login for</th><th>Name</th><th>Email</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.user_id}>
                      <td className="font-semibold">{u.approver ? `${approverLabel(u.approver)} (approver)` : deptLabel(u.department ?? "")}</td><td className="text-ink-muted">{u.full_name ?? "—"}</td><td>{u.email}</td>
                      <td><span className={`pill ${u.is_active ? "pill-green" : "pill-navy"}`}>{u.is_active ? "Active" : "Inactive"}</span></td>
                      <td className="text-right whitespace-nowrap">
                        <button disabled={!!busy} onClick={() => reset(u)} className="mr-4 text-[12px] font-semibold text-navy hover:underline disabled:opacity-50">New password</button>
                        <button disabled={!!busy} onClick={() => toggle(u)} className="text-[12px] font-semibold text-navy hover:underline disabled:opacity-50">{u.is_active ? "Deactivate" : "Activate"}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
