"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { exportTableToCSV, exportTableToExcel, exportTableToPDF } from "@/lib/export";
import { picker, useDrop } from "@/lib/ui/drop";

const FILES = [["Excel", exportTableToExcel], ["CSV", exportTableToCSV], ["PDF", exportTableToPDF]] as const;
const row = "block w-full rounded-md px-3 py-1.5 text-left text-[13.5px] text-ink hover:bg-navy/[0.07] hover:text-navy";

/** The first table inside `containerRef`, or of the page, as a file. */
export default function ExportButtons({ reportName, containerRef, workbook }: { reportName: string; containerRef?: React.RefObject<HTMLElement>; /** Excel is a workbook of its own, made on the server: a plain download link. */ workbook?: { href: string; title: string } }) {
  const { open, setOpen, box } = useDrop(), [busy, setBusy] = useState(false);
  const save = async (to: (typeof FILES)[number][1]) => {
    setOpen(false); setBusy(true);
    try { await to(reportName, (containerRef ? containerRef.current : document)?.querySelector("table") ?? null); } finally { setBusy(false); }
  };
  return (
    <div ref={box} className="relative">
      <button type="button" aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)} className={picker}>{busy ? "Preparing…" : "Export"}<ChevronDown aria-hidden className="h-4 w-4 text-ink-subtle" /></button>
      {open && (
        <div className="absolute right-0 top-full z-[96] mt-1.5 min-w-full rounded-lg border border-[var(--border)] bg-card p-1 shadow-card">
          {FILES.map(([name, to]) => name === "Excel" && workbook
            ? <a key={name} href={workbook.href} title={workbook.title} download onClick={() => setOpen(false)} className={row}>{name}</a>
            : <button key={name} type="button" onClick={() => save(to)} className={row}>{name}</button>)}
        </div>
      )}
    </div>
  );
}
