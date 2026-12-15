"use client";

import { useState } from "react";
import { exportTableToCSV, exportTableToPDF } from "@/lib/export";

/**
 * Export bar for the P&L Head statement. Excel is a branded multi-sheet .xlsx
 * built server-side (Sheet 1 = Platform with an in-Excel dropdown to pick the
 * vertical, then one sheet per vertical). CSV & PDF come from the rendered table.
 */
export default function HeadExportBar({
  title,
  exportKind,
  exportScope = "fy",
  containerRef,
}: {
  title: string;
  exportKind: "mis" | "aop";
  exportScope?: string;
  containerRef?: React.RefObject<HTMLElement>;
}) {
  const [busy, setBusy] = useState(false);
  const table = () => containerRef?.current?.querySelector("table") ?? document.querySelector("table");

  async function downloadExcel() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/export/head-xlsx?kind=${exportKind}&scope=${encodeURIComponent(exportScope)}`);
      if (!res.ok) {
        alert("Excel export failed. Please try again.");
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const m = cd.match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = m?.[1] || `${exportKind}-pl-head.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      alert("Excel export failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={downloadExcel}
        disabled={busy}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-edgreen/40 bg-edgreen/[0.06] text-[11.5px] font-semibold text-edgreen hover:bg-edgreen/[0.12] disabled:opacity-60"
        title="Download a branded multi-sheet Edme Excel (platform + each vertical, with a dropdown)"
      >
        {busy ? "⏳ Building…" : "📊 Excel"}
      </button>
      <button
        onClick={() => exportTableToCSV(title, table())}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-card text-[11.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy"
      >
        📄 CSV
      </button>
      <button
        onClick={() => exportTableToPDF(title, table())}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-card text-[11.5px] font-semibold text-ink-muted hover:border-edred hover:text-edred"
      >
        📑 PDF
      </button>
    </div>
  );
}
