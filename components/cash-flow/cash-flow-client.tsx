"use client";

import { useRef } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import { SECTION } from "@/components/ui/statement";

export default function CashFlowClient({
  periodLabel,
  ebitda,
}: {
  periodLabel: string;
  ebitda: number;
}) {
  const tableRef = useRef<HTMLDivElement>(null);
  // The typical shares are of a positive EBITDA; a loss carries none of them.
  const base = Math.max(0, ebitda);

  // Operating Activities (indirect method)
  const ebitdaCash = ebitda;
  const workingCapital = -base * 0.16; // assumed -16% of EBITDA tied up in WC
  const taxPaid = -base * 0.06;
  const totalOperating = ebitdaCash + workingCapital + taxPaid;

  // Investing Activities
  const capex = -base * 0.18;
  const investments = -base * 0.04;
  const totalInvesting = capex + investments;

  // Financing
  const loanRepayment = -base * 0.09;
  const dividend = -base * 0.025;
  const totalFinancing = loanRepayment + dividend;

  const netCash = totalOperating + totalInvesting + totalFinancing;

  return (
    <div className="space-y-4">
      <Stats>
        <Stat label="Operating" value={<Money v={totalOperating} />} tone={totalOperating < 0 ? "red" : undefined} />
        <Stat label="Investing" value={<Money v={totalInvesting} />} />
        <Stat label="Financing" value={<Money v={totalFinancing} />} />
        <Stat label="Net cash flow" value={<Money v={netCash} />} tone={netCash < 0 ? "red" : undefined} sub="Estimate" />
      </Stats>

      {/* Detailed Cash Flow table */}
      <Card>
        <CardHeader
          title={`Cash flow estimate, ${periodLabel}`}
          right={<ExportButtons reportName={`Cash Flow estimate ${periodLabel}`} containerRef={tableRef} />}
        />
        <CardBody className="p-0">
          <div ref={tableRef} className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th style={{ width: "20%" }}>Category</th>
                  <th>Description</th>
                  <th className="r">Amount</th>
                </tr>
              </thead>
              <tbody>
                {/* A. OPERATING */}
                <SectionRow label="A. Operating activities" />
                <DataRow desc="Total Operating CF" amount={totalOperating} bold />
                <DataRow desc="EBITDA (Cash)" amount={ebitdaCash} />
                <DataRow desc="Working Capital Changes" amount={workingCapital} />
                <DataRow desc="Tax Paid" amount={taxPaid} />

                {/* B. INVESTING */}
                <SectionRow label="B. Investing activities" />
                <DataRow desc="Total Investing" amount={totalInvesting} bold />
                <DataRow desc="Capital Expenditure" amount={capex} />
                <DataRow desc="Investments" amount={investments} />

                {/* C. FINANCING */}
                <SectionRow label="C. Financing activities" />
                <DataRow desc="Total Financing" amount={totalFinancing} bold />
                <DataRow desc="Loan Repayment" amount={loanRepayment} />
                <DataRow desc="Dividend" amount={dividend} />

                {/* NET CASH FLOW */}
                <tr className="bg-navy-50 border-y border-navy/25 font-bold text-ink">
                  <td colSpan={2}>Net cash flow</td>
                  <td className={`r font-mono ${netCash < 0 ? "text-edred" : ""}`}>
                    <Money v={netCash} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <div className="px-1 text-[12.5px] text-ink-subtle">
        EBITDA is that of the P&amp;L. Working capital, tax, capex, loan and dividend are industry-typical shares of EBITDA, not company figures. For a cash flow based on your opening balances, refer to <a href="/aop-pl?statement=cfs" className="text-navy font-semibold hover:underline">Financials as per Companies Act</a>.
      </div>
    </div>
  );
}

function SectionRow({ label }: { label: string }) {
  return (
    <tr>
      <td colSpan={3} className={SECTION}>{label}</td>
    </tr>
  );
}

/** A total of its part, or one of the lines that make it up. */
function DataRow({ desc, amount, bold }: { desc: string; amount: number; bold?: boolean }) {
  return (
    <tr>
      <td></td>
      <td className={bold ? "font-semibold text-ink" : "!pl-7 text-ink-muted"}>{desc}</td>
      <td className={`r font-mono text-ink ${bold ? "font-semibold" : ""}`}><Money v={amount} /></td>
    </tr>
  );
}
