"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  fetchBoardData,
  generateBoardPPT,
  generateBoardPDF,
  generateBoardExcel,
} from "@/lib/reports/board-pack";

type Format = "pptx" | "pdf" | "xlsx";

export default function BoardReportsClient({ orgId }: { orgId: string }) {
  const router = useRouter();
  const supabase = createClient();
  const [busy, setBusy] = useState<Format | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);

  /** Whether the report was added to the history. */
  async function logReport(title: string, format: Format) {
    const { error } = await supabase.from("board_reports").insert({
      org_id: orgId,
      title,
      format,
      status: "ready",
    });
    if (error) console.error("report history", error);
    router.refresh();
    return !error;
  }

  async function handle(format: Format) {
    setBusy(format);
    setErr(null);
    setLastSuccess(null);
    try {
      const data = await fetchBoardData();
      if (!data) return setErr("No month has been posted yet, so there is nothing to report.");
      const title = `Board Pack, ${data.periodLabel}`;
      if (format === "pptx") {
        await generateBoardPPT(data);
      } else if (format === "pdf") {
        generateBoardPDF(data);
      } else {
        await generateBoardExcel(data);
      }
      const kept = await logReport(title, format);
      const done =
        format === "pptx"
          ? "PowerPoint deck downloaded."
          : format === "pdf"
          ? "The print dialog has opened. Select Save as PDF to download."
          : "Excel workbook downloaded.";
      setLastSuccess(kept ? done : `${done} It was not added to the report history.`);
    } catch (e) {
      console.error("monthly report", e);
      setErr("The report could not be prepared. Please try again in a moment.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {err && (
        <div className="mb-3 px-4 py-2 rounded-lg bg-edred-50 border border-edred/30 text-[12px] text-edred font-medium">
          {err}
        </div>
      )}
      {lastSuccess && (
        <div className="mb-3 px-4 py-2 rounded-lg bg-edgreen-50 border border-edgreen/30 text-[12px] text-edgreen font-medium">
          {lastSuccess}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <ReportTile
          title="Board Presentation"
          desc="Presentation with key indicators, monthly trend and vertical performance."
          format="PowerPoint"
          loading={busy === "pptx"}
          onClick={() => handle("pptx")}
        />
        <ReportTile
          title="MIS PDF"
          desc="Print-ready monthly MIS book: executive summary, key indicators and insights, monthly trend and vertical performance. Opens the print dialog."
          format="PDF"
          loading={busy === "pdf"}
          onClick={() => handle("pdf")}
        />
        <ReportTile
          title="MIS Excel"
          desc="Workbook with summary, insights, monthly trend and vertical performance."
          format="Excel"
          loading={busy === "xlsx"}
          onClick={() => handle("xlsx")}
        />
      </div>

      <div className="px-2 mb-4 text-[12.5px] text-ink-subtle">
        Every report is prepared from posted journal entries at the time it is generated.
      </div>
    </>
  );
}

function ReportTile({
  title,
  desc,
  format,
  loading,
  onClick,
}: {
  title: string;
  desc: string;
  format: string;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <div className="bg-card rounded-[14px] p-5 border border-[var(--border)] shadow-soft relative overflow-hidden hover:shadow-card transition-all">
      <div className="font-serif text-[16px] font-bold text-navy">{title}</div>
      <div className="mt-1.5 min-h-[60px] text-[13px] leading-relaxed text-ink-muted">{desc}</div>
      <div className="mt-4 flex items-center gap-2">
        <button
          onClick={onClick}
          disabled={loading}
          className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white shadow-soft hover:bg-navy-800 disabled:opacity-60"
        >
          {loading ? "Preparing…" : `Download ${format}`}
        </button>
      </div>
    </div>
  );
}
