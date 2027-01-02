"use client";

import ImportCard from "@/components/ledger/import-card";
import Money from "@/components/ui/money";
import UnitName from "@/components/ui/unit-name";
import type { AopFileRead } from "@/lib/ledger/aop-file";

type Check = Omit<AopFileRead, "lines"> & { /** What it replaces: none, sample, or the date of the last file. */ before: string };

/** This year's AOP by vertical, account and month from one Excel. */
export default function AopFile({ fy }: { fy: string }) {
  return (
    <ImportCard<Check>
      title={`Import the ${fy} AOP`} url="/api/ledger/aop" confirm="Confirm and load" done={(j) => `The ${j.fy} AOP is loaded. Every report now compares actuals with it.`}
      text="A single workbook with one row for each vertical and account and one column for each month. It becomes the AOP that every report compares actuals with."
      show={(c) => (
        <>
          <div className="flex flex-wrap gap-x-10 gap-y-3">
            {[["AOP revenue", c.revenue], ["AOP cost", c.cost], ["AOP EBITDA", c.revenue - c.cost]].filter(([, v], i) => i < 2 ? v : c.revenue && c.cost).map(([label, v]) => <div key={label}><p className="text-[13px] text-ink-muted">{label}</p><p className="font-mono text-[24px] font-semibold text-ink"><Money v={v} /></p></div>)}
          </div>
          <div className="mt-3 max-h-[420px] overflow-auto rounded-lg border border-[var(--border)]">
            <table className="fm-table">
              <thead><tr><th>Vertical</th><th className="r">Revenue</th><th className="r">Cost</th><th className="r">EBITDA</th></tr></thead>
              <tbody>{c.units.map((u) => <tr key={u.name}><td className="font-semibold text-ink"><UnitName name={u.name} /></td><td className="r">{u.revenue ? <Money v={u.revenue} /> : "—"}</td><td className="r">{u.cost ? <Money v={u.cost} /> : "—"}</td><td className="r font-semibold">{c.revenue && c.cost ? <Money v={u.revenue - u.cost} /> : "—"}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3 max-w-[130ch] text-[13px] text-ink-muted">
            {c.before === "sample" ? "The sample AOP is replaced. " : c.before !== "none" ? `The AOP loaded on ${c.before} is replaced. ` : ""}
            {!c.cost && c.before !== "none" ? "The file holds revenue only, so the AOP cost stays as it is. " : !c.revenue && c.before !== "none" ? "The file holds cost only, so the AOP revenue stays as it is. " : ""}
            {c.spread > 0 && `${c.spread} ${c.spread === 1 ? "row was" : "rows were"} given for the year only and ${c.spread === 1 ? "is" : "are"} spread evenly over the months. `}
            {c.partial.length > 0 && `${c.partial.slice(0, 4).join(", ")}${c.partial.length > 4 ? ` and ${c.partial.length - 4} more` : ""}. `}
            Please confirm that the file is in rupees, not lakh.
          </p>
        </>
      )}
    />
  );
}
