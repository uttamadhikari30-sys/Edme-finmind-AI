"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import ExportButtons from "@/components/ui/export-buttons";
import CompanyVerticalFilter, { type FilterCompany, type FilterVertical } from "@/components/ui/company-vertical-filter";

/** One row above the dashboard: which period, which part of the business, and
 *  export. Both choices live in the address, so a view can be shared. */
export default function DashboardControls({
  period,
  monthLabel,
  verticals = [],
  companies = [],
  lockVertical = false,
  selectedVertical = "",
}: {
  period: "ftm" | "ytd";
  monthLabel: string;
  verticals?: FilterVertical[];
  companies?: FilterCompany[];
  lockVertical?: boolean;
  selectedVertical?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [company, setCompany] = useState<string>(verticals.find((v) => v.id === selectedVertical)?.company_id ?? "");

  function set(key: "bu" | "p", value: string) {
    const params = new URLSearchParams(search?.toString() ?? "");
    if (value) params.set(key, value);
    else params.delete(key);
    const q = params.toString();
    router.push(q ? `${pathname}?${q}` : pathname);
  }

  return (
    <div className="mb-4 flex items-center gap-2 flex-wrap">
      <div className="inline-flex rounded-lg border border-[var(--border)] bg-card p-0.5">
        {([["ftm", `This month · ${monthLabel}`], ["ytd", "Year to date"]] as const).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={period === id}
            onClick={() => set("p", id === "ytd" ? "ytd" : "")}
            className={cn("px-3.5 py-1.5 rounded-md text-[12px] font-semibold transition", period === id ? "bg-navy text-white" : "text-ink-subtle hover:text-navy")}
          >
            {label}
          </button>
        ))}
      </div>
      <CompanyVerticalFilter
        companies={companies}
        verticals={verticals}
        value={lockVertical && verticals[0] ? verticals[0].id : selectedVertical}
        company={company}
        onChange={(v: string) => set("bu", v)}
        onCompanyChange={setCompany}
        consolidatedLabel="Consolidated"
        disabled={lockVertical}
        compact
      />
      <div className="flex-1" />
      <ExportButtons reportName={`Company Dashboard · ${period === "ytd" ? "YTD" : monthLabel}`} />
    </div>
  );
}
