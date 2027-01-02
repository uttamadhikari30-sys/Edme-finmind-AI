"use client";

import ExportButtons from "@/components/ui/export-buttons";
import { useTeamName } from "@/components/shell/org-context";

/** The exports of a P&L statement. Excel is the branded workbook made on the server: a first sheet with its own lists
 *  for company and vertical, then a sheet for each vertical. CSV and PDF are the table on the page. */
export default function HeadExportBar({ title, exportKind, exportScope = "fy", exportView = "normal", exportOf, company = "", vertical = "", containerRef }: {
  title: string; exportKind: "mis" | "aop" | "mom"; exportScope?: string;
  /** "paper" adds the consultation paper columns to the AOP workbook. */ exportView?: "normal" | "paper";
  /** The figures of the monthly workbook. */ exportOf?: string;
  /** What is chosen on the page: the first sheet opens on it. */ company?: string; vertical?: string;
  containerRef?: React.RefObject<HTMLElement>;
}) {
  const team = useTeamName();
  return (
    <ExportButtons reportName={title} containerRef={containerRef} workbook={{
      href: `/api/export/head-xlsx?kind=${exportKind}&scope=${encodeURIComponent(exportScope)}${exportView === "paper" ? "&view=paper" : ""}${exportOf ? `&of=${exportOf}` : ""}${company ? `&company=${encodeURIComponent(company)}` : ""}${vertical ? `&vertical=${encodeURIComponent(vertical)}` : ""}`,
      title: `The Excel workbook: ${team ? "all your verticals, with a choice of vertical" : "the platform, with a choice of company and vertical"}, and a sheet for each vertical`,
    }} />
  );
}
