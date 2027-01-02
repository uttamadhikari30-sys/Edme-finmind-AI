"use client";

import ImportCard from "@/components/ledger/import-card";
import Money from "@/components/ui/money";

type Check = { total: number; sample: number; earlier: number; kept: number; /** Months left empty whose sample revenue goes as well. */ rest: string[]; months: { label: string; total: number; verticals: number; blank: string[] }[] };

/** Actual revenue for the year from one Excel. */
export default function ActualRevenue() {
  return (
    <ImportCard<Check>
      title="Import actual revenue" url="/api/ledger/revenue" confirm="Confirm and post" done={(j) => `Actual revenue has been imported for ${j.months.join(", ")}.`}
      text="A single workbook for the year, with one row for each vertical and one column for each month. The first file replaces all sample revenue. A later file replaces only the months it holds."
      show={(check) => (
        <>
          <p className="text-[13px] text-ink-muted">Total revenue in the file</p>
          <p className="font-mono text-[26px] font-semibold text-ink"><Money v={check.total} /></p>
          <div className="mt-3 overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="fm-table">
              <thead><tr><th>Month</th><th className="r act">Actual revenue</th><th className="r">Verticals</th><th>Left blank</th></tr></thead>
              <tbody>{check.months.map((m) => <tr key={m.label}><td className="font-semibold text-ink">{m.label}</td><td className="r font-semibold"><Money v={m.total} /></td><td className="r">{m.verticals}</td><td className="text-[12.5px] text-ink-muted">{m.blank.length ? `${m.blank.join(", ")}: counted as nil` : "None"}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3 max-w-[130ch] text-[13px] text-ink-muted">
            {check.sample > 0 && `The sample revenue is taken out of every report${check.rest.length ? `, including ${check.rest.join(", ")}, which this file leaves empty` : ""}. `}
            {check.earlier > 0 && "Revenue imported earlier for these months will be replaced. "}
            {check.kept > 0 && `${check.kept} journal ${check.kept === 1 ? "entry" : "entries"} posted manually ${check.kept === 1 ? "stays" : "stay"} in addition. `}
            Please confirm that the file is in rupees, not lakh.
          </p>
        </>
      )}
    />
  );
}
