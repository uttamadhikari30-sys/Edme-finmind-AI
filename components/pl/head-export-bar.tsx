"use client";

import { exportTableToCSV, exportTableToPDF } from "@/lib/export";

/**
 * Export bar for the P&L Head statement. Excel is a branded multi-sheet .xlsx
 * built server-side (Sheet 1 = Platform with an in-Excel dropdown to pick the
 * vertical, then one sheet per vertical). The Excel control is a native
 * download link (no async fetch) so the browser downloads it reliably on click.
 * CSV & PDF come from the rendered table.
 */
export default function HeadExportBar({
  title,
  exportKind,
  exportScope = "fy",
  containerRef,
}: {
  title: string;
  exportKind: "mis" | "aop" | "mom";
  exportScope?: string;
  containerRef?: React.RefObject<HTMLElement>;
}) {
  const table = () => containerRef?.current?.querySelector("table") ?? document.querySelector("table");
  const href = `/api/export/head-xlsx?kind=${exportKind}&scope=${encodeURIComponent(exportScope)}`;

  return (
    <div className="flex items-center gap-1.5">
      <a
        href={href}
        download
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-edgreen/40 bg-edgreen/[0.06] text-[11.5px] font-semibold text-edgreen hover:bg-edgreen/[0.12]"
        title="Download a branded multi-sheet Edme Excel (platform + each vertical, with a dropdown)"
      >
        📊 Excel
      </a>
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
