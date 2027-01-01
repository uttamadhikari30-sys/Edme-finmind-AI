"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import Money from "@/components/ui/money";

type Check = { rows: number; added: number; changed: number; same: number; renewed: number; lost: number; brokerage: number; open: number; assumed: number; clients: number; sample: number; kept: number };
const main = "inline-flex items-center rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-60";
const quiet = "inline-flex items-center rounded-lg border border-[var(--border)] bg-card px-4 py-2 text-[13px] font-semibold text-ink hover:border-navy hover:text-navy disabled:opacity-60";
const num = (n: number) => n.toLocaleString("en-IN"), many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;

/** The policy list from one Excel: checked on screen first, then saved. */
export default function ImportPolicies({ sample, last }: { /** Sample policies still in the list. */ sample: number; /** "27 Dec 2026", or null before the first import. */ last: string | null }) {
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<string[]>([]);
  const [done, setDone] = useState<Check | null>(null);

  async function send(f: File, save: boolean) {
    setBusy(true); setErrs([]); setDone(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      if (save) fd.append("save", "1");
      const r = await fetch("/api/policies", { method: "POST", body: fd }), j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { setErrs(j.errors ?? [j.error ?? "The file could not be uploaded. Please try again."]); if (!save) setCheck(null); }
      else if (j.saved) { setDone(j); setCheck(null); setFile(null); router.refresh(); }
      else setCheck(j);
    } catch { setErrs(["The file could not be uploaded. Please check your connection and try again."]); }
    setBusy(false);
    if (pick.current) pick.current.value = "";
  }

  return (
    <section id="import" className="mb-4 scroll-mt-20"><Card>
      <CardBody className="py-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-[260px] flex-1">
            <h2 className="font-serif text-[18px] font-semibold text-ink">Import policy list</h2>
            <p className="mt-1 max-w-[130ch] text-[13.5px] text-ink-muted">New policies are added, and policies already in the list are updated by policy number. To update renewals, two columns are enough: Policy Number and Renewal Status.
              {sample > 0 ? ` The first import replaces the ${num(sample)} sample policies.` : last && ` Last imported on ${last}.`}</p>
          </div>
          <a href="/api/policies" download className={quiet}>{sample > 0 ? "Download template" : "Download policy list"}</a>
          <button type="button" className={check ? quiet : main} disabled={busy} onClick={() => pick.current?.click()}>{busy && !check ? "Reading…" : check ? "Choose another file" : "Upload Excel"}</button>
          <input ref={pick} type="file" accept=".xlsx" hidden aria-label="Policy list Excel" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setCheck(null); send(f, false); } }} />
        </div>
        {errs.length > 0 && <div role="alert" className="mt-4 rounded-lg border border-edred/25 bg-edred-50 px-3.5 py-2.5 text-[13px] font-medium text-edred">
          {errs.length === 1 ? errs[0] : <><p className="font-semibold">Nothing has been saved. Please correct these points and upload the file again.</p><ul className="mt-1 list-disc space-y-0.5 pl-5">{errs.map((e) => <li key={e}>{e}</li>)}</ul></>}
        </div>}
        {done && <p role="status" className="mt-4 rounded-lg border border-edgreen/25 bg-edgreen-50 px-3.5 py-2.5 text-[13px] font-medium text-edgreen">The policy list has been imported: {num(done.added)} added, {num(done.changed)} updated.</p>}
        {check && (
          <div className="mt-5 border-t border-[var(--border-2)] pt-4">
            <dl className="flex flex-wrap gap-x-10 gap-y-3">
              {([["Policies in the file", num(check.rows)], ["To add", num(check.added)], ["To update", num(check.changed)], ["No change", num(check.same)], ["Total brokerage", <Money key="b" v={check.brokerage} />]] as [string, React.ReactNode][]).map(([t, v]) => (
                <div key={t}><dt className="text-[12.5px] text-ink-muted">{t}</dt><dd className="font-mono text-[20px] font-semibold text-ink">{v}</dd></div>
              ))}
            </dl>
            <ul className="mt-4 max-w-[130ch] list-disc space-y-1 pl-5 text-[13.5px] text-ink">
              {check.sample > 0 && <li><b className="font-semibold">{many(check.sample, "sample policy", "sample policies")} will be removed.</b> Every page that uses the policy list will then show only imported policies.</li>}
              {(check.renewed > 0 || check.lost > 0) && <li>{[check.renewed > 0 && `${many(check.renewed, "policy", "policies")} will be marked renewed`, check.lost > 0 && `${check.renewed > 0 ? num(check.lost) : many(check.lost, "policy will be", "policies will be")} marked lost`].filter(Boolean).join(" and ")}.</li>}
              {check.clients > 0 && <li>{many(check.clients, "new client", "new clients")} will be added.</li>}
              {check.assumed > 0 && <li>{many(check.assumed, "open policy has", "open policies have")} no chance of renewal in the file, so 70% will be used.</li>}
              {check.kept > 0 && <li>{many(check.kept, "policy that is not in the file stays as it is", "policies that are not in the file stay as they are")}.</li>}
              <li>Please confirm that the amounts are in rupees, not lakh.</li>
            </ul>
            <div className="mt-4 flex gap-2">
              <button type="button" className={main} disabled={busy || check.added + check.changed === 0} onClick={() => file && send(file, true)}>{busy ? "Saving…" : check.added + check.changed === 0 ? "Nothing to import" : "Confirm and import"}</button>
              <button type="button" className={quiet} disabled={busy} onClick={() => { setCheck(null); setFile(null); }}>Cancel</button>
            </div>
          </div>
        )}
      </CardBody>
    </Card></section>
  );
}
