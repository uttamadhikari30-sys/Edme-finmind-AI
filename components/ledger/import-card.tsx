"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";

const main = "inline-flex items-center rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-60";
const quiet = "inline-flex items-center rounded-lg border border-[var(--border)] bg-card px-4 py-2 text-[13px] font-semibold text-ink hover:border-navy hover:text-navy disabled:opacity-60";

/** One Excel for the year: download the template, upload it, check it on screen, then confirm.
 *  `url` gives the template and takes the file; without save=1 it only checks. */
export default function ImportCard<Check>({ title, text, url, show, done: say, confirm }: {
  title: string; text: string; url: string; /** What was read, before it is confirmed. */ show: (c: Check) => ReactNode; /** The sentence once it is saved. */ done: (saved: any) => string; confirm: string;
}) {
  const router = useRouter(), pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null), [check, setCheck] = useState<Check | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState("");

  async function send(f: File, save: boolean) {
    setBusy(true); setErr(""); setDone("");
    try {
      const fd = new FormData();
      fd.append("file", f);
      if (save) fd.append("save", "1");
      const r = await fetch(url, { method: "POST", body: fd }), j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { setErr(j.error || "The file could not be uploaded. Please try again."); if (!save) setCheck(null); }
      else if (j.saved) { setDone(say(j)); setCheck(null); setFile(null); router.refresh(); }
      else setCheck(j);
    } catch { setErr("The file could not be uploaded. Please check your connection and try again."); }
    setBusy(false);
    if (pick.current) pick.current.value = "";
  }

  return (
    <Card>
      <CardBody className="py-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-[260px] flex-1">
            <h2 className="font-serif text-[18px] font-semibold text-ink">{title}</h2>
            <p className="mt-1 max-w-[130ch] text-[13.5px] text-ink-muted">{text}</p>
          </div>
          <a href={url} download className={quiet}>Download template</a>
          <button type="button" className={check ? quiet : main} disabled={busy} onClick={() => pick.current?.click()}>{busy && !check ? "Reading…" : check ? "Choose another file" : "Upload completed template"}</button>
          <input ref={pick} type="file" accept=".xlsx" hidden aria-label={`${title}, Excel file`} onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setCheck(null); send(f, false); } }} />
        </div>
        {err && <p role="alert" className="mt-4 rounded-lg border border-edred/25 bg-edred-50 px-3.5 py-2.5 text-[13px] font-medium text-edred">{err}</p>}
        {done && <p role="status" className="mt-4 rounded-lg border border-edgreen/25 bg-edgreen-50 px-3.5 py-2.5 text-[13px] font-medium text-edgreen">{done} <Link href="/dashboard" className="underline">Open the dashboard</Link></p>}
        {check && (
          <div className="mt-5">
            {show(check)}
            <div className="mt-4 flex gap-2"><button type="button" className={main} disabled={busy} onClick={() => file && send(file, true)}>{busy ? "Saving…" : confirm}</button><button type="button" className={quiet} disabled={busy} onClick={() => { setCheck(null); setFile(null); }}>Cancel</button></div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
