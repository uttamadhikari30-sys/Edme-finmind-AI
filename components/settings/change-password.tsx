"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function ChangePassword() {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const box = "mt-1 w-full rounded-lg border border-[var(--border)] bg-bg-alt px-3 py-2 text-[13.5px] text-ink outline-none focus:border-navy";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 10) return setMsg({ ok: false, text: "Use at least 10 characters." });
    if (password !== again) return setMsg({ ok: false, text: "The two passwords are not the same." });
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password, data: { must_change_password: false, password_changed_at: new Date().toISOString() } });
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Your password is changed." });
    if (!error) { setPassword(""); setAgain(""); }
  }

  return (
    <form onSubmit={save} className="max-w-md space-y-3">
      <label className="block text-[12.5px] font-semibold text-ink-muted">New password<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={box} /></label>
      <label className="block text-[12.5px] font-semibold text-ink-muted">New password again<input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={box} /></label>
      <button type="submit" disabled={busy || !password} className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Change password"}</button>
      {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-edgreen" : "text-edred"}`}>{msg.text}</p>}
    </form>
  );
}
