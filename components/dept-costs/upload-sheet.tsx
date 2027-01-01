"use client";

import { useRef, useState } from "react";
import type { FileRow } from "@/lib/dept-costs/read-sheet";
import type { SheetId } from "@/lib/dept-costs/model";
import { Btn } from "@/components/dept-costs/cost-sheet";

/** Fills next year's AOP from the sheet's own Excel. Nothing is saved until they save. */
export default function UploadSheet({ department, onRows, onError }: {
  department: SheetId; onRows: (rows: FileRow[], note: string, heads: { ytd: string | null; left: string | null }) => void; onError: (m: string | null) => void;
}) {
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function send(file: File) {
    setBusy(true); onError(null);
    try {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ file, department })) fd.append(k, v);
      const r = await fetch("/api/dept-costs/read", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) onError(j.error || "The file could not be uploaded. Please try again.");
      else onRows(j.rows, `${j.rows.length} line${j.rows.length === 1 ? "" : "s"} read from ${file.name}.${j.ignored ? ` ${j.ignored} for other departments were excluded.` : ""} Please review and save.`, { ytd: j.ytdHead ?? null, left: j.leftHead ?? null });
    } catch { onError("The file could not be uploaded. Please check your connection and try again."); }
    setBusy(false);
    if (pick.current) pick.current.value = "";
  }
  return (
    <>
      <Btn busy={busy} onClick={() => pick.current?.click()}>{busy ? "Reading…" : "Upload Excel"}</Btn>
      <input ref={pick} type="file" accept=".xlsx" hidden aria-label="Excel file" onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); }} />
    </>
  );
}
