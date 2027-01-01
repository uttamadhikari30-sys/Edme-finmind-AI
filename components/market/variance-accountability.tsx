"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { dayLabel } from "@/lib/dept-costs/timeline";
import { useUnsaved } from "@/lib/ui/unsaved";
import { clientsOf, type Renewal } from "@/lib/path-to-aop";
import { cn } from "@/lib/utils";
import { NamedClients, PickClients } from "@/components/market/recovery-clients";
import { CAUSES, clientResult, gapOf, MEASURE, RESULTS, resultOf, STATES, variancePct, type VarianceBoard, type VarianceResponse, type VarianceUnit } from "@/lib/variance";

const ORDER = ["returned", "explain", "md_review", "cfo_review", "running", "accepted", "awaiting", "ok"];
const field = "mt-1 block w-full rounded-lg border border-[var(--border)] bg-card px-3 py-2 text-[13.5px] font-normal text-ink outline-none focus:border-navy";
const label = "text-[12.5px] font-semibold text-ink-muted";
const primary = "rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60";
const plain = "rounded-lg border border-[var(--border)] bg-card px-4 py-2 text-[13px] font-semibold text-ink hover:border-navy disabled:opacity-60";
const verticals = (n: number) => `${n} ${n === 1 ? "vertical" : "verticals"}`;
const when = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

type Send = (body: Record<string, unknown>, done: string) => Promise<boolean>;

/** Who is short of AOP, why, what they will recover and by when, and whether they did. */
export default function VarianceAccountability({ board, renewals = [] }: { board: VarianceBoard; /** Open renewals of the verticals this person must explain. */ renewals?: Renewal[] }) {
  const router = useRouter();
  const { units, responses, month, limit, days } = board;
  const first = units.find((u) => u.own && (u.state === "explain" || u.state === "returned"));
  const [open, setOpen] = useState(first?.id ?? "");
  const [clientsOpen, setClientsOpen] = useState("");
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send: Send = async (body, done) => {
    setBusy(true); setMsg(null);
    const res = await fetch("/api/performance/variance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const out = res ? await res.json().catch(() => ({ error: "The server did not respond. Please try again." })) : { error: "The connection was lost. Please try again." };
    setBusy(false);
    setMsg(res?.ok ? { ok: true, text: done } : { ok: false, text: out.error });
    if (res?.ok) router.refresh();
    return !!res?.ok;
  };

  if (!month || !units.length) return null;
  const listed = units.filter((u) => u.state !== "ok").sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || gapOf(b) - gapOf(a));
  const short = units.filter((u) => u.measure && u.state !== "awaiting"), toExplain = units.filter((u) => u.state === "explain" || u.state === "returned"), late = board.today > month.due;
  const promises = responses.filter((r) => r.status === "accepted" && r.amount > 0), due = promises.filter((r) => r.reached), met = due.filter((r) => resultOf(r) === "met");

  return (
    <div id="shortfalls" className="mb-4 scroll-mt-20 space-y-4">
      {msg && <p role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-semibold", msg.ok ? "border-edgreen/20 bg-edgreen-50 text-edgreen" : "border-edred/20 bg-edred-50 text-edred")}>{msg.text}</p>}
      <Card>
        <CardHeader title="Shortfalls against AOP" right={
          board.can_set ? <button onClick={() => setSettings(!settings)} aria-expanded={settings} className="text-[12.5px] font-semibold text-navy hover:underline">Limit {limit}%, reply in {days} working {days === 1 ? "day" : "days"}</button>
            : <span className="text-[12.5px] text-ink-subtle">Limit {limit}%, reply in {days} working {days === 1 ? "day" : "days"}</span>} />
        {settings && <Settings board={board} busy={busy} send={send} close={() => setSettings(false)} />}
        <CardBody className="pb-4">
          <p className="max-w-[130ch] text-[15px] text-ink">
            {short.length === 0 ? <>As at {month.label}, {board.all ? "every vertical is" : units.length === 1 ? `${units[0].name} is` : "every vertical in your team is"} within {limit}% of its AOP.</>
              : <>As at {month.label}, <b className="font-semibold">{units.length === 1 ? `${units[0].name} is` : `${short.length} of ${verticals(units.length)} ${short.length === 1 ? "is" : "are"}`}</b> more than {limit}% below AOP, year to date.</>}
            {toExplain.length > 0 && <> {toExplain.length === 1 ? "One explanation is" : `${toExplain.length} explanations are`} pending, <span className={late ? "font-semibold text-edred" : ""}>{late ? "overdue since" : "due by"} {dayLabel(month.due)}</span>.</>}
            {units.some((u) => u.on_sample) && <span className="text-ink-subtle"> Sample data.</span>}
          </p>
        </CardBody>
        {listed.length > 0 && (
          <div className="overflow-x-auto border-t border-[var(--border-2)] [container-type:inline-size]">
            <table className="fm-table">
              <thead><tr><th>Vertical</th><th className="r">Revenue against AOP</th><th className="r">EBITDA against AOP</th><th className="r">Shortfall</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {listed.map((u) => {
                  const r = responses.find((x) => x.id === u.response_id), on = open === u.id, writes = u.own && (u.state === "explain" || u.state === "returned");
                  const reviews = !!r && ((r.status === "md_review" && (u.led || board.is_owner)) || (r.status === "cfo_review" && board.can_cfo));
                  return (
                    <Fragment key={u.id}>
                      <tr>
                        <td className="min-w-[150px]"><span className="font-semibold text-ink">{u.name}</span>{u.state === "explain" && !u.has_head ? <span className="block text-[12.5px] text-edred">No Business Head login</span> : u.md && <span className="block text-[12.5px] text-ink-subtle">Reports to {u.md}</span>}</td>
                        <Pct v={variancePct(u.revenue, u.revenue_aop)} limit={limit} off={u.state === "awaiting"} />
                        <Pct v={variancePct(u.ebitda, u.ebitda_aop)} limit={limit} off={u.state === "awaiting"} />
                        <td className="r">{u.measure && u.state !== "awaiting" ? <><Money v={gapOf(u)} /><span className="block text-[12.5px] text-ink-subtle">{MEASURE[u.measure]}</span></> : "—"}</td>
                        <td><span className={`pill ${STATES[u.state].pill}`}>{STATES[u.state].label}</span></td>
                        <td className="r">{(writes || r) && <button onClick={() => setOpen(on ? "" : u.id)} aria-expanded={on} className={cn("whitespace-nowrap text-[13px] font-semibold hover:underline", writes || reviews ? "text-edred" : "text-navy")}>{on ? "Close" : writes ? "Explain" : reviews ? "Review" : "View"}</button>}</td>
                      </tr>
                      {on && (writes || r) && <tr><td colSpan={6} className="!whitespace-normal bg-navy/[0.03] !p-0">
                        {/* As wide as the card, not the table, so the form fits a phone. */}
                        <div className="sticky left-0 w-[100cqw]">
                        {writes ? <Explain key={u.state} renewals={renewals} u={u} last={r} board={board} busy={busy} send={send} /> : <Detail r={r!} reviews={reviews} forMd={r!.status === "md_review" && !u.led} today={board.today} busy={busy} send={send} />}
                        </div>
                      </td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {promises.length > 0 && (
        <Card>
          <CardHeader title="Recovery commitments" right={<span className="text-[12.5px] text-ink-subtle">{due.length ? `${met.length} of ${due.length} due ${due.length === 1 ? "commitment" : "commitments"} recovered in full` : "None due yet"}</span>} />
          <div className="overflow-x-auto [container-type:inline-size]">
            <table className="fm-table">
              <thead><tr><th>Vertical</th><th>Explained for</th><th>Main cause</th><th className="r">Committed</th><th>By</th><th>Clients named</th><th className="r">Change in shortfall</th><th>Result</th></tr></thead>
              <tbody>
                {promises.map((r) => {
                  const res = RESULTS[resultOf(r)], named = r.clients ?? [], on = clientsOpen === r.id;
                  return (
                    <Fragment key={r.id}><tr>
                      <td className="font-semibold text-ink">{r.name}</td><td>{r.month}</td><td>{CAUSES[r.cause] ?? r.cause}</td>
                      <td className="r"><Money v={r.amount} /><span className="block text-[12.5px] text-ink-subtle">{MEASURE[r.measure]}</span></td>
                      <td>{monthOf(r.by!)}</td>
                      <td>{named.length === 0 ? "None" : <button onClick={() => setClientsOpen(on ? "" : r.id)} aria-expanded={on} className="whitespace-nowrap text-[13px] font-semibold text-navy hover:underline">{named.filter((c) => clientResult(c) === "renewed").length} of {named.length} renewed</button>}
                        {named.some((c) => c.lost > 0) && <span className="block text-[12.5px] font-semibold text-edred">{named.filter((c) => c.lost > 0).length} with lost renewals</span>}</td>
                      <td className="r">{r.recovered === null ? "—" : Math.abs(r.recovered) < 1 ? "No change" : <span className={r.recovered > 0 ? "text-edgreen" : "text-edred"}><Money v={Math.abs(r.recovered)} /><span className="block text-[12.5px]">{r.recovered > 0 ? "recovered" : "wider"}</span></span>}</td>
                      <td><span className={`pill ${res.pill}`}>{res.label}</span></td>
                    </tr>
                    {on && <tr><td colSpan={8} className="!whitespace-normal bg-navy/[0.03] !p-0"><div className="sticky left-0 w-[100cqw] p-5"><NamedClients clients={named} today={board.today} /></div></td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

const monthOf = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

function Pct({ v, limit, off }: { v: number | null; limit: number; off: boolean }) {
  return <td className={cn("r font-semibold", !off && v !== null && (v < -limit ? "text-edred" : v >= 0 ? "text-edgreen" : "text-ink"))}>{off || v === null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`}</td>;
}

/** The Business Head's form. */
function Explain({ u, last, board, renewals, busy, send }: { renewals: Renewal[]; u: VarianceUnit; last?: VarianceResponse; board: VarianceBoard; busy: boolean; send: Send }) {
  const gap = gapOf(u), months = board.months, full = Math.floor(gap / 1000) / 100; // in lakhs
  const from = { cause: last?.cause ?? "", reason: last?.reason ?? "", action: last?.action ?? "", lakhs: last ? String(last.amount / 1e5) : "", by: last?.by ?? "" };
  const [v, setV] = useState(from);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const before = (last?.clients ?? []).map((c) => c.id);
  const [picked, setPicked] = useState<string[]>(before);
  useUnsaved((JSON.stringify(v) !== JSON.stringify(from) || picked.join() !== before.join()) && !busy);
  const amount = Math.round(Number(v.lakhs) * 1e5), given = v.lakhs.trim() !== "" && Number.isFinite(amount) && amount >= 0;
  const tooMuch = given && amount > Math.ceil(gap);
  // Only what falls due by the promised month can help to meet it.
  const due = v.by ? clientsOf([{ id: u.id, name: u.name, actual: 0, aop: 0 }], renewals.filter((r) => r.expiry <= v.by)) : [];
  const clients = picked.filter((k) => due.some((c) => c.clientId === k));
  const ready = v.cause && v.reason.trim().length >= 10 && v.action.trim().length >= 10 && given && !tooMuch && (amount === 0 || v.by);

  return (
    <form className="grid gap-4 p-5 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (ready) send({ do: "submit", unit: u.id, cause: v.cause, reason: v.reason.trim(), action: v.action.trim(), amount, by: amount > 0 ? v.by : null, clients: amount > 0 ? clients : [] }, `Your explanation has been submitted to ${u.md && !u.led ? u.md : "the CFO"}.`); }}>
      {last?.note && <p className="rounded-lg border border-edred/20 bg-edred-50 px-3 py-2 text-[13px] text-edred md:col-span-2"><b className="font-semibold">Returned{last.note_name ? ` by ${last.note_name}` : ""}:</b> {last.note}</p>}
      <p className="text-[14px] text-ink md:col-span-2">{MEASURE[u.measure!]} is <b className="font-semibold"><Money v={gap} /></b> below AOP for the year to {board.month!.label}.</p>
      <label className={label}>Main cause
        <select required value={v.cause} onChange={set("cause")} className={field}><option value="">Select</option>{Object.entries(CAUSES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>Recovery, ₹ lakh
          <input required inputMode="decimal" type="number" min={0} step="any" value={v.lakhs} onChange={set("lakhs")} aria-invalid={tooMuch} className={field} />
          {tooMuch ? <span className="mt-1 block font-normal text-edred">Cannot exceed the shortfall</span>
            : <button type="button" onClick={() => setV({ ...v, lakhs: String(full) })} className="mt-1 font-semibold text-navy hover:underline">Full shortfall</button>}
        </label>
        <label className={label}>Recover by
          <select required={given && amount > 0} disabled={given && amount === 0} value={v.by} onChange={set("by")} className={cn(field, "disabled:opacity-50")}><option value="">Select</option>{months.map((m) => <option key={m.end} value={m.end}>{m.label}</option>)}</select>
          {given && amount === 0 && <span className="mt-1 block font-normal">No recovery this year</span>}
        </label>
      </div>
      {given && amount > 0 && v.by && <PickClients clients={due} picked={clients} onChange={setPicked} by={monthOf(v.by)} />}
      <label className={label}>Reason for the shortfall<textarea required rows={3} maxLength={2000} value={v.reason} onChange={set("reason")} className={field} /></label>
      <label className={label}>Action to recover it<textarea required rows={3} maxLength={2000} value={v.action} onChange={set("action")} className={field} /></label>
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <button disabled={busy || !ready} className={primary}>{busy ? "Submitting…" : "Submit explanation"}</button>
        <span className="text-[12.5px] text-ink-subtle">{u.md && !u.led ? `${u.md} reviews it first, then the CFO.` : "The CFO reviews it."}</span>
      </div>
    </form>
  );
}

/** What was submitted, and the reviewer's decision. */
function Detail({ r, reviews, forMd, today, busy, send }: { today: string; r: VarianceResponse; reviews: boolean; forMd: boolean; busy: boolean; send: Send }) {
  const [note, setNote] = useState<string | null>(null);
  const toCfo = r.status === "md_review";
  return (
    <div className="space-y-4 p-5">
      {r.status === "returned" && r.note && <p className="text-[13px] text-edred"><b className="font-semibold">Returned{r.note_name ? ` by ${r.note_name}` : ""}:</b> {r.note}</p>}
      <dl className="grid gap-x-8 gap-y-3 text-[13.5px] md:grid-cols-2">
        <Item t="Main cause">{CAUSES[r.cause] ?? r.cause}</Item>
        <Item t="Commitment">{r.amount > 0 ? <>Recover <Money v={r.amount} /> of the <Money v={r.gap} /> {MEASURE[r.measure]} shortfall by {monthOf(r.by!)}</> : "No recovery expected this year"}</Item>
        <Item t="Reason">{r.reason}</Item>
        <Item t="Action">{r.action}</Item>
      </dl>
      {!!r.clients?.length && <div><h4 className="mb-1 text-[12.5px] font-semibold text-ink-muted">Clients this recovery will come from</h4><NamedClients clients={r.clients} today={today} /></div>}
      <p className="text-[12.5px] text-ink-subtle">Submitted by {r.submitted_name || "the Business Head"} on {when(r.submitted_at)}{r.md_at && <>. Reviewed by {r.md_name || "the Managing Director"} on {when(r.md_at)}</>}{r.cfo_at && <>. Accepted by {r.cfo_name || "the CFO"} on {when(r.cfo_at)}</>}.</p>
      {reviews && (
        <div className="flex flex-wrap items-end gap-2">
          {note !== null && <label className={cn(label, "min-w-[240px] flex-1")}>Changes required<textarea autoFocus rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={field} /></label>}
          {note === null
            ? <><button onClick={() => send({ do: "decide", id: r.id, approve: true }, toCfo ? `${r.name}'s explanation has been forwarded to the CFO.` : `${r.name}'s explanation has been accepted.`)} disabled={busy} className={primary}>{busy ? "Saving…" : toCfo ? (forMd ? "Approve for the Managing Director" : "Approve") : "Accept"}</button>
                <button onClick={() => setNote("")} disabled={busy} className={plain}>Return for revision</button></>
            : <><button onClick={() => send({ do: "decide", id: r.id, approve: false, note }, `The explanation was returned to ${r.name}.`)} disabled={busy || !note.trim()} className={primary}>{busy ? "Saving…" : `Return to ${r.name}`}</button>
                <button onClick={() => setNote(null)} disabled={busy} className={plain}>Cancel</button></>}
        </div>
      )}
    </div>
  );
}
const Item = ({ t, children }: { t: string; children: React.ReactNode }) => <div><dt className="text-[12.5px] font-semibold text-ink-muted">{t}</dt><dd className="mt-0.5 max-w-[70ch] whitespace-pre-line break-words text-ink">{children}</dd></div>;

function Settings({ board, busy, send, close }: { board: VarianceBoard; busy: boolean; send: Send; close: () => void }) {
  const [limit, setLimit] = useState(String(board.limit)), [days, setDays] = useState(String(board.days));
  return (
    <form className="flex flex-wrap items-end gap-3 border-b border-[var(--border-2)] bg-navy/[0.03] px-5 py-4" onSubmit={async (e) => { e.preventDefault(); if (await send({ do: "settings", limit: Number(limit), days: Number(days) }, "The settings have been saved.")) close(); }}>
      <label className={label}>Explain when below AOP by more than, %<input required type="number" min={1} max={50} step="0.5" value={limit} onChange={(e) => setLimit(e.target.value)} className={cn(field, "max-w-[160px]")} /></label>
      <label className={label}>Time to reply, working days<input required type="number" min={1} max={30} value={days} onChange={(e) => setDays(e.target.value)} className={cn(field, "max-w-[160px]")} /></label>
      <button disabled={busy} className={primary}>{busy ? "Saving…" : "Save"}</button>
      <button type="button" onClick={close} className={plain}>Cancel</button>
    </form>
  );
}
