"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Popup from "@/components/ui/popup";
import { tempPassword } from "@/lib/temp-password";
import { DEPT_ACCESS, EMAIL, MIN_PASSWORD, signInDetails, type Access, type ROLES } from "@/lib/users/logins";

export type EditedUser = {
  user_id: string; email: string; full_name: string | null;
  /** A company member has a role; a department login has what it is for. */
  role?: string; department?: string | null; designation?: string | null; access?: Access;
};

/** One place for everything about a user: name, email address, what they may open, and the password. */
export default function EditUser({ user, roles, self, onClose }: { user: EditedUser; roles: typeof ROLES; /** Their own account: no new password is asked for at the next sign-in. */ self: boolean; onClose: () => void }) {
  const router = useRouter();
  const member = user.access === undefined;
  const [f, setF] = useState({ full_name: user.full_name ?? "", email: user.email, department: user.department ?? "", designation: user.designation ?? "", role: user.role ?? "", access: user.access ?? "", password: "" });
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [done, setDone] = useState(false), [copied, setCopied] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF((x) => ({ ...x, [k]: e.target.value })); setErr(null); };
  const email = f.email.trim().toLowerCase(), password = f.password.trim();
  const problem = !f.full_name.trim() ? "Enter the name" : /\s/.test(email) ? "The email address contains a space" : !EMAIL.test(email) ? "Enter a valid email address" : password && password.length < MIN_PASSWORD ? `The password must have at least ${MIN_PASSWORD} characters` : null;
  const changed = !!password || f.full_name.trim() !== (user.full_name ?? "") || email !== user.email.toLowerCase() || f.department !== (user.department ?? "") || f.designation !== (user.designation ?? "") || f.role !== (user.role ?? "") || f.access !== (user.access ?? "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return setErr(`${problem}.`);
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/admin/update-user", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user.user_id, full_name: f.full_name, email, ...(password && { password }), ...(member ? { role: f.role, department: f.department, designation: f.designation } : { access: f.access }) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error || "The user was not changed. Please try again.");
      else { router.refresh(); if (password) setDone(true); else onClose(); }
    } catch { setErr("The user was not changed. Please check your connection and try again."); }
    setBusy(false);
  }

  if (done) return (
    <Popup width="max-w-md" title="Changes saved" sub={email} onClose={onClose}>
      <div className="space-y-3 p-5 text-[13px] text-ink-muted">
        <p>The new password works now, and the earlier one no longer does. {self ? "" : "Please share it securely. They will be asked to set their own at the next sign-in."}</p>
        <div className="flex gap-2">
          {!self && <button type="button" className={QUIET} onClick={() => { navigator.clipboard?.writeText(signInDetails(window.location.origin, email, password)); setCopied(true); }}>{copied ? "Copied" : "Copy sign-in details"}</button>}
          <button type="button" className={QUIET} onClick={onClose}>Close</button>
        </div>
      </div>
    </Popup>
  );
  return (
    <Popup width="max-w-md" title="Edit user" sub={user.full_name || user.email} onClose={onClose}>
      <form onSubmit={save} className="space-y-3 p-5" autoComplete="off">
        <Field label="Full name"><input className={INPUT} value={f.full_name} onChange={set("full_name")} /></Field>
        <Field label="Email address"><input className={INPUT} type="text" inputMode="email" autoComplete="off" spellCheck={false} value={f.email} onChange={set("email")} /></Field>
        {member ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Department"><input className={INPUT} value={f.department} onChange={set("department")} placeholder="e.g. Corporate" /></Field>
              <Field label="Designation"><input className={INPUT} value={f.designation} onChange={set("designation")} placeholder="e.g. Business Head" /></Field>
            </div>
            <Field label="Role"><select className={INPUT} value={f.role} onChange={set("role")}>{roles.map((r) => <option key={r.id} value={r.id}>{r.label}: {r.desc}</option>)}</select></Field>
          </>
        ) : (
          <Field label="Login for"><AccessSelect groups={DEPT_ACCESS} value={f.access} onChange={(access) => setF((x) => ({ ...x, access }))} /></Field>
        )}
        <Field label="New password">
          <PasswordInput value={f.password} onChange={(password) => { setF((x) => ({ ...x, password })); setErr(null); }} show={show} setShow={setShow} placeholder="Leave blank to keep the current one" />
        </Field>
        <div className="flex items-start justify-between gap-4 text-[12.5px] leading-relaxed text-ink-subtle">
          <span>{self ? "This is your own account." : "They will be asked to set their own at the next sign-in."}</span>
          <button type="button" className="whitespace-nowrap font-semibold text-navy hover:underline" onClick={() => { setF((x) => ({ ...x, password: tempPassword() })); setShow(true); setErr(null); }}>Generate a password</button>
        </div>
        {err && <p role="alert" className="rounded-lg border border-edred/40 px-3 py-2 text-[12.5px] font-medium text-edred">{err}</p>}
        <button type="submit" disabled={busy || !changed} className="w-full rounded-lg bg-navy py-2.5 text-[13px] font-semibold text-white hover:bg-navy-800 disabled:opacity-50">{busy ? "Saving…" : "Save changes"}</button>
      </form>
    </Popup>
  );
}

export const QUIET = "rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy disabled:opacity-50";
export const INPUT = "w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-navy focus:bg-card";

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-[12.5px] font-medium text-ink-muted">{label}</span><span className="mt-1 block">{children}</span></label>;
}

export function AccessSelect({ groups, value, onChange, label }: { groups: typeof DEPT_ACCESS; value: Access; onChange: (a: Access) => void; label?: string }) {
  return (
    <select aria-label={label} className={INPUT} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose</option>
      {groups.map((g) => <optgroup key={g.label} label={g.label}>{g.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>)}
    </select>
  );
}

export function PasswordInput({ value, onChange, show, setShow, placeholder }: { value: string; onChange: (v: string) => void; show: boolean; setShow: (v: boolean) => void; placeholder?: string }) {
  return (
    <span className="relative block">
      <input className={`${INPUT} pr-14`} type={show ? "text" : "password"} autoComplete="new-password" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-3 text-[12.5px] font-semibold text-navy hover:underline">{show ? "Hide" : "Show"}</button>
    </span>
  );
}
