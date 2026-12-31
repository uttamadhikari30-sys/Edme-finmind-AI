"use client";

import { useRef } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import Stat from "@/components/ui/stat";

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
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="Operating" value={<Money v={totalOperating} />} tone={totalOperating >= 0 ? "green" : "red"} />
        <Stat label="Investing" value={<Money v={totalInvesting} />} />
        <Stat label="Financing" value={<Money v={totalFinancing} />} />
        <Stat label="Net cash flow" value={<Money v={netCash} />} tone={netCash >= 0 ? "green" : "red"} sub="Estimate" />
      </div>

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
                <SectionRow label="A. OPERATING ACTIVITIES" />
                <DataRow desc="Total Operating CF" amount={totalOperating} bold colorBold />
                <DataRow desc="EBITDA (Cash)" amount={ebitdaCash} indent />
                <DataRow desc="Working Capital Changes" amount={workingCapital} indent />
                <DataRow desc="Tax Paid" amount={taxPaid} indent />

                {/* B. INVESTING */}
                <SectionRow label="B. INVESTING ACTIVITIES" />
                <DataRow desc="Total Investing" amount={totalInvesting} bold colorBold />
                <DataRow desc="Capital Expenditure" amount={capex} indent />
                <DataRow desc="Investments" amount={investments} indent />

                {/* C. FINANCING */}
                <SectionRow label="C. FINANCING ACTIVITIES" />
                <DataRow desc="Total Financing" amount={totalFinancing} bold colorBold />
                <DataRow desc="Loan Repayment" amount={loanRepayment} indent />
                <DataRow desc="Dividend" amount={dividend} indent />

                {/* NET CASH FLOW */}
                <tr className="bg-edgreen-50/60 border-y-2 border-edgreen/40 font-bold">
                  <td colSpan={2} className="uppercase tracking-[1.5px] text-[12px] text-edgreen pl-4">
                    <span className="inline-block w-1 h-5 bg-edgreen rounded mr-2 align-middle" />
                    NET CASH FLOW
                  </td>
                  <td className={`r font-mono text-[14px] ${netCash >= 0 ? "text-edgreen" : "text-edred"}`}>
                    <Money v={netCash} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <div className="text-[11px] text-ink-subtle italic px-2">
        EBITDA is that of the P&amp;L. Working capital, tax, capex, loan and dividend are industry-typical shares of EBITDA, not company figures. For a cash flow based on your opening balances, refer to <a href="/aop-cfs" className="text-navy font-semibold hover:underline">AOP Cash Flow</a>.
      </div>
    </div>
  );
}

function SectionRow({ label }: { label: string }) {
  return (
    <tr>
      <td colSpan={3} className="bg-navy-50/60 text-[11px] font-bold uppercase tracking-[1.5px] text-navy py-2 pl-3">
        {label}
      </td>
    </tr>
  );
}

function DataRow({
  desc,
  amount,
  bold,
  colorBold,
  indent,
}: {
  desc: string;
  amount: number;
  bold?: boolean;
  colorBold?: boolean;
  indent?: boolean;
}) {
  return (
    <tr>
      <td></td>
      <td className={`${bold ? "font-bold text-navy" : indent ? "pl-6 text-ink-muted" : "text-ink-muted"}`}>{desc}</td>
      <td
        className={`r font-mono ${
          colorBold
            ? amount >= 0
              ? "text-edgreen font-bold"
              : "text-edred font-bold"
            : amount >= 0
            ? "text-navy"
            : "text-edred"
        }`}
      >
        <Money v={amount} />
      </td>
    </tr>
  );
}
