"use client";

import { exportTableToCSV, exportTableToPDF } from "@/lib/export";
import { exportHeadExcel } from "@/lib/pl/export-head-excel";
import type { HeadCol } from "@/lib/pl/head-render";

/**
 * Export bar for the P&L Head statement. Excel is a branded, styled .xls built
 * from the structured head data (Edme colours, real ₹ Cr numbers); CSV & PDF
 * come from the rendered table.
 */
export default function HeadExportBar({
  title,
  subtitle,
  columns,
  containerRef,
}: {
  title: string;
  subtitle: string;
  columns: HeadCol[];
  containerRef?: React.RefObject<HTMLElement>;
}) {
  const table = () => containerRef?.current?.querySelector("table") ?? document.querySelector("table");

  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={() => exportHeadExcel(title, subtitle, columns)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-edgreen/40 bg-edgreen/[0.06] text-[11.5px] font-semibold text-edgreen hover:bg-edgreen/[0.12]"
        title="Download a branded Edme Excel workbook"
      >
        📊 Excel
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
