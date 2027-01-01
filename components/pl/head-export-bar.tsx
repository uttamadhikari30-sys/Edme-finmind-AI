"use client";

import { exportTableToCSV, exportTableToPDF } from "@/lib/export";
import { useTeamName } from "@/components/shell/org-context";

/**
 * Export bar for the P&L Head statement. Excel is a branded multi-sheet .xlsx
 * built server-side (Sheet 1 = Platform with in-Excel dropdowns to pick the
 * company and the vertical, then one sheet per vertical). The Excel control is a native
 * download link (no async fetch) so the browser downloads it reliably on click.
 * CSV & PDF come from the rendered table.
 */
export default function HeadExportBar({
  title,
  exportKind,
  exportScope = "fy",
  exportView = "normal",
  exportOf,
  containerRef,
}: {
  title: string;
  exportKind: "mis" | "aop" | "mom";
  exportScope?: string;
  /** "paper" adds the consultation paper columns to the AOP workbook. */
  exportView?: "normal" | "paper";
  /** The figures of the monthly workbook. */
  exportOf?: string;
  containerRef?: React.RefObject<HTMLElement>;
}) {
  const team = useTeamName(), table = () => containerRef?.current?.querySelector("table") ?? document.querySelector("table");
  const href = `/api/export/head-xlsx?kind=${exportKind}&scope=${encodeURIComponent(exportScope)}${exportView === "paper" ? "&view=paper" : ""}${exportOf ? `&of=${exportOf}` : ""}`;

  return (
    <div className="flex items-center gap-1.5">
      <a
        href={href}
        download
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-card text-[11.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy"
        title={`Download the Excel workbook: ${team ? "all your verticals, with a choice of vertical" : "the platform, with a choice of company and vertical"}, and a sheet for each vertical`}
      >
        Excel
      </a>
      <button
        onClick={() => exportTableToCSV(title, table())}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-card text-[11.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy"
      >
        CSV
      </button>
      <button
        onClick={() => exportTableToPDF(title, table())}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-card text-[11.5px] font-semibold text-ink-muted hover:border-edred hover:text-edred"
      >
        PDF
      </button>
    </div>
  );
}
