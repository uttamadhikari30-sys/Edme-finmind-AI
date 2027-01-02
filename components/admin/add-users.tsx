"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import PageHeader from "@/components/ui/page-header";
import { AccessSelect, Field, INPUT, PasswordInput, QUIET } from "@/components/admin/edit-user";
import { createClient } from "@/lib/supabase/client";
import { dbMessage } from "@/lib/supabase/message";
import { accessBody, accessGroups, accessLabel, accessNotes, MIN_PASSWORD, personProblem, readPeople, ROLES, signInDetails, type Choices, type Person } from "@/lib/users/logins";

type Row = Person & { key: number; /** Why the server did not make it. */ refused?: string };
type Made = { email: string; name: string; access: string; /** Made here, or the one typed for everyone. */ password: string; typed: boolean; emailed: boolean; warning: string | null };
const LINK = "text-[12.5px] font-semibold text-navy hover:underline disabled:opacity-50";

/** The heading of the page with its one button, and the form behind it: one person or a whole list, what each login
 *  is for, and the password to start with. */
export default function AddUsers({ title, subtitle, orgId, taken, ...choices }: { title: string; subtitle: string; orgId: string; /** Addresses that have a login. */ taken: string[] } & Choices) {
  const [open, setOpen] = useState(false), [mode, setMode] = useState<"login" | "link">("login");
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} right={!open && <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white hover:bg-navy-800">Add users</button>} />
      {open && (
        <Card className="mb-4">
          <CardHeader title="Add users" right={<button type="button" onClick={() => setOpen(false)} className={QUIET}>Close</button>} />
          <CardBody className="space-y-4">
            <Choice<"login" | "link"> label="How they join" value={mode} options={[{ id: "login", label: "Create logins" }, { id: "link", label: "Send an invitation link" }]} onChange={setMode} />
            {mode === "login" ? <CreateLogins taken={taken} {...choices} /> : <InviteByLink orgId={orgId} {...choices} />}
          </CardBody>
        </Card>
      )}
    </>
  );
}

function CreateLogins({ taken, ...choices }: { taken: string[] } & Choices) {
  const router = useRouter(), next = useRef(1), blank = (): Row => ({ key: next.current++, name: "", email: "", access: "" });
  const [rows, setRows] = useState<Row[]>(() => [{ key: 0, name: "", email: "", access: "" }]);
  const [list, setList] = useState<string | null>(null), [password, setPassword] = useState(""), [show, setShow] = useState(false);
  const [asked, setAsked] = useState(false), [at, setAt] = useState<number | null>(null), [err, setErr] = useState<string | null>(null), [made, setMade] = useState<Made[]>([]), [copied, setCopied] = useState<string | null>(null);
  const groups = accessGroups(choices), known = [...taken, ...made.map((m) => m.email)], empty = (r: Row) => !r.name.trim() && !r.email.trim() && !r.access;
  const people = rows.filter((r) => !empty(r)), problem = (r: Row) => r.refused ?? personProblem(r, people, known);
  const typed = password.trim(), short = typed.length > 0 && typed.length < MIN_PASSWORD, notes = accessNotes(people.map((r) => r.access), choices), busy = at !== null;
  const change = (key: number, v: Partial<Person>) => { setErr(null); setRows((all) => all.map((r) => (r.key === key ? { ...r, ...v, refused: undefined } : r))); };

  function addList() {
    const found = readPeople(list ?? "", choices);
    if (!found.length) return setErr("No person was found in this list. Write one person per line: name, email address, and what the login is for.");
    setRows((all) => [...all.filter((r) => !empty(r)), ...found.map((p) => ({ ...p, key: next.current++ }))]);
    setList(null); setErr(null); setAsked(true);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setAsked(true); setErr(null);
    if (!people.length) return setErr("Enter at least one person.");
    // A line that was refused before may be sent again as it is.
    if (people.some((r) => personProblem(r, people, known))) return setErr("Please correct the marked lines first.");
    if (short) return setErr(`The starting password must have at least ${MIN_PASSWORD} characters.`);
    const left: Row[] = [];
    // One after the other: each is complete or not made at all, and the list shows how far it is.
    for (const [i, r] of people.entries()) {
      setAt(i + 1);
      const email = r.email.trim().toLowerCase();
      try {
        const res = await fetch("/api/admin/create-user", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, full_name: r.name.trim() || null, ...(typed && { password: typed }), ...accessBody(r.access) }) });
        const j = await res.json().catch(() => ({}));
        if (res.ok) setMade((m) => [...m, { email, name: j.full_name ?? r.name.trim(), access: accessLabel(r.access, groups), password: j.temp_password ?? typed, typed: !!typed, emailed: !!j.email_sent, warning: j.warning ?? null }]);
        else left.push({ ...r, refused: j.error || "This user was not created. Please try again." });
      } catch { left.push({ ...r, refused: "This user was not created. Please check your connection and try again." }); }
    }
    setAt(null);
    setRows(left.length ? left : [blank()]);
    setAsked(left.length > 0);
    if (left.length) setErr(`${left.length === 1 ? "One user was" : `${left.length} users were`} not created. The reason is given at the line.`);
    router.refresh();
  }

  return (
    <>
      <form onSubmit={create} className="space-y-4" autoComplete="off">
        <div className="space-y-2.5">
          <div className={`hidden text-[12.5px] font-medium text-ink-muted md:grid ${GRID}`}><span>Full name</span><span>Email address</span><span>Login for</span><span /></div>
          {rows.map((r, i) => {
            const wrong = (asked || r.refused) && !empty(r) ? problem(r) : null;
            return (
              <div key={r.key}>
                <fieldset disabled={busy} className={`grid grid-cols-1 gap-2 max-md:rounded-lg max-md:border max-md:border-[var(--border)] max-md:p-3 ${GRID}`}>
                  <input aria-label={`Full name, line ${i + 1}`} placeholder="Full name" className={INPUT} value={r.name} onChange={(e) => change(r.key, { name: e.target.value })} />
                  <input aria-label={`Email address, line ${i + 1}`} placeholder="name@company.com" inputMode="email" autoComplete="off" spellCheck={false} className={INPUT} value={r.email} onChange={(e) => change(r.key, { email: e.target.value })} />
                  <AccessSelect label={`Login for, line ${i + 1}`} groups={groups} value={r.access} onChange={(access) => change(r.key, { access, ...(access.startsWith("md:") && !r.name.trim() && { name: choices.directors.find((d) => `md:${d.id}` === access)?.name ?? "" }) })} />
                  <button type="button" aria-label={`Remove line ${i + 1}`} onClick={() => setRows((all) => (all.length > 1 ? all.filter((x) => x.key !== r.key) : [blank()]))} className={`${LINK} text-left md:text-right`}>Remove</button>
                </fieldset>
                {wrong && <p role="alert" className="mt-1 text-[12.5px] font-medium text-edred">{wrong.replace(/\.?$/, ".")}</p>}
              </div>
            );
          })}
          <div className="flex flex-wrap gap-x-5 gap-y-1 pt-0.5">
            <button type="button" disabled={busy} className={LINK} onClick={() => setRows((all) => [...all, blank()])}>Add another person</button>
            {list === null && <button type="button" disabled={busy} className={LINK} onClick={() => setList("")}>Paste a list</button>}
          </div>
        </div>

        {list !== null && (
          <div className="rounded-[10px] border border-[var(--border)] p-4">
            <Field label="One person per line: name, email address, what the login is for. Three columns copied from Excel work too.">
              <textarea autoFocus rows={6} spellCheck={false} className={`${INPUT} font-mono text-[12.5px]`} value={list} onChange={(e) => setList(e.target.value)} placeholder={"Full name, name@company.com, Marketing\nFull name, name@company.com, CHRO"} />
            </Field>
            <div className="mt-2.5 flex gap-2"><button type="button" onClick={addList} className={QUIET}>Add to the form</button><button type="button" onClick={() => setList(null)} className={QUIET}>Cancel</button></div>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-x-6 gap-y-2 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <Field label="Starting password"><PasswordInput value={password} onChange={setPassword} show={show} setShow={setShow} placeholder="Leave blank to generate one each" /></Field>
          <p className="text-[12.5px] leading-relaxed text-ink-muted md:pt-6">{short ? <span className="font-medium text-edred">At least {MIN_PASSWORD} characters.</span> : <>The same for everyone in this form. Left blank, each person gets a different one. Everybody sets their own password at the first sign-in.</>}</p>
        </div>
        {notes.length > 0 && <ul className="space-y-1 text-[12.5px] leading-relaxed text-ink-muted">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {err && <p role="alert" className="rounded-lg border border-edred/40 px-3 py-2 text-[12.5px] font-medium text-edred">{err}</p>}
        <button type="submit" disabled={busy} className="rounded-lg bg-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
          {busy ? `Creating ${at} of ${people.length}…` : people.length > 1 ? `Create ${people.length} users` : "Create user"}
        </button>
      </form>

      {made.length > 0 && (
        <div role="status" className="rounded-[10px] border border-edgreen/40">
          <div className="px-4 py-3">
            <div className="text-[13.5px] font-semibold text-edgreen">{made.length === 1 ? "1 user created" : `${made.length} users created`}</div>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted">
              {made.every((m) => m.emailed) ? "Their sign-in details were sent by email." : "No email was sent, so please share the sign-in details with them securely."}{made.some((m) => !m.typed) && " A generated password is displayed only once."}
            </p>
          </div>
          <div className="overflow-x-auto border-t border-[var(--border-2)]">
            <table className="fm-table">
              <thead><tr><th>Name</th><th>Email</th><th>Login for</th><th>Password</th><th /></tr></thead>
              <tbody>
                {made.map((m) => (
                  <tr key={m.email}>
                    <td className="font-semibold">{m.name || "—"}{m.warning && <div className="text-[12.5px] font-medium text-edred">{m.warning}</div>}</td><td>{m.email}</td><td className="text-ink-muted">{m.access}</td>
                    <td>{m.typed ? <span className="text-ink-muted">Starting password</span> : <code className="select-all font-mono font-semibold text-ink">{m.password}</code>}</td>
                    <td className="text-right"><button type="button" className={`${LINK} whitespace-nowrap`} onClick={() => { navigator.clipboard?.writeText(signInDetails(window.location.origin, m.email, m.password)); setCopied(m.email); }}>{copied === m.email ? "Copied" : "Copy sign-in details"}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
const GRID = "md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1.5fr)_64px] md:items-center md:gap-3";

/** The person opens a link and joins with the role chosen here. For company roles only. */
function InviteByLink({ orgId, isOwner, verticals }: { orgId: string } & Choices) {
  const router = useRouter(), supabase = createClient();
  const [f, setF] = useState({ email: "", full_name: "", role: "finance", business_unit_id: "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [sent, setSent] = useState<{ email: string; link: string; emailed: boolean } | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null); setSent(null);
    const email = f.email.trim().toLowerCase(), full_name = f.full_name.trim() || null;
    // The invitation carries the role and the vertical; the link adds them when it is opened.
    const { data, error } = await supabase.from("org_invites").insert({ org_id: orgId, email, full_name, role: f.role, business_unit_id: f.role === "bh" ? f.business_unit_id : null }).select().single();
    if (error || !data) { setBusy(false); return setErr(error ? dbMessage(error, "The invitation was not created. Please try again.") : "The invitation was not created. Please try again."); }
    const link = `${window.location.origin}/accept-invite?token=${data.token}`;
    const { error: unsent } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: link, data: { full_name } } });
    setBusy(false); setSent({ email, link, emailed: !unsent });
    setF({ email: "", full_name: "", role: "finance", business_unit_id: "" });
    router.refresh();
  }

  const head = verticals.find((v) => v.id === f.business_unit_id)?.head;
  return (
    <form onSubmit={send} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Email address"><input type="email" required className={INPUT} value={f.email} onChange={set("email")} placeholder="name@company.com" /></Field>
        <Field label="Full name"><input className={INPUT} value={f.full_name} onChange={set("full_name")} placeholder="Optional" /></Field>
        <Field label="Role"><select className={INPUT} value={f.role} onChange={set("role")}>{ROLES.filter((r) => isOwner || r.id !== "owner").map((r) => <option key={r.id} value={r.id}>{r.label}: {r.desc}</option>)}</select></Field>
      </div>
      {f.role === "bh" && (
        <Field label="Vertical">
          <select required className={INPUT} value={f.business_unit_id} onChange={set("business_unit_id")}><option value="">Choose</option>{verticals.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.code})</option>)}</select>
          <span className="mt-1.5 block text-[12.5px] text-ink-muted">A Business Head sees and submits their own vertical only.{head ? ` This replaces ${head}.` : ""}</span>
        </Field>
      )}
      {err && <p role="alert" className="rounded-lg border border-edred/40 px-3 py-2 text-[12.5px] font-medium text-edred">{err}</p>}
      <button type="submit" disabled={busy} className="rounded-lg bg-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">{busy ? "Sending…" : "Send invitation"}</button>
      {sent && (
        <div role="status" className="rounded-[10px] border border-edgreen/40 p-4">
          <div className="text-[13.5px] font-semibold text-edgreen">{sent.emailed ? `An email with a sign-in link was sent to ${sent.email}` : `Invitation created. Please share this link with ${sent.email}`}</div>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 break-all rounded border border-[var(--border)] px-2 py-1.5 font-mono text-[12px]">{sent.link}</code>
            <button type="button" onClick={() => navigator.clipboard?.writeText(sent.link)} className={QUIET}>Copy</button>
          </div>
          <p className="mt-1.5 text-[12.5px] text-ink-muted">The link stays valid until it is accepted.</p>
        </div>
      )}
    </form>
  );
}
