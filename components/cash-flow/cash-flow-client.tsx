"use client";

import { useRef } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs, compactLakhs } from "@/lib/currency";
import ExportButtons from "@/components/ui/export-buttons";
import Stat from "@/components/ui/stat";

export default function CashFlowClient({
  periodLabel,
  ebitda,
}: {
  periodLabel: string;
  ebitda: number;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);

  // Operating Activities (indirect method)
  const ebitdaCash = ebitda;
  const workingCapital = -ebitda * 0.16; // assumed -16% of EBITDA tied up in WC
  const taxPaid = ebitda > 0 ? -ebitda * 0.06 : 0;
  const totalOperating = ebitdaCash + workingCapital + taxPaid;

  // Investing Activities
  const capex = -ebitda * 0.18;
  const investments = ebitda > 0 ? -ebitda * 0.04 : 0;
  const totalInvesting = capex + investments;

  // Financing
  const loanRepayment = ebitda > 0 ? -ebitda * 0.09 : 0;
  const dividend = ebitda > 0 ? -ebitda * 0.025 : 0;
  const totalFinancing = loanRepayment + dividend;

  const netCash = totalOperating + totalInvesting + totalFinancing;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="Operating" value={formatCurrencyLakhs(totalOperating, currency)} tone={totalOperating >= 0 ? "green" : "red"} />
        <Stat label="Investing" value={formatCurrencyLakhs(totalInvesting, currency)} />
        <Stat label="Financing" value={formatCurrencyLakhs(totalFinancing, currency)} />
        <Stat label="Net cash flow" value={formatCurrencyLakhs(netCash, currency)} tone={netCash >= 0 ? "green" : "red"} sub="Estimate" />
      </div>

      {/* Detailed Cash Flow table */}
      <Card>
        <CardHeader
          title={`Cash flow estimate · ${periodLabel}`}
          right={<ExportButtons reportName={`Cash Flow · ${periodLabel}`} containerRef={tableRef} />}
        />
        <CardBody className="p-0">
          <div ref={tableRef} className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th style={{ width: "20%" }}>Category</th>
                  <th>Description</th>
                  <th className="r">Amount ({currency.symbol}L)</th>
                </tr>
              </thead>
              <tbody>
                {/* A. OPERATING */}
                <SectionRow label="A. OPERATING ACTIVITIES" />
                <DataRow desc="Total Operating CF" amount={totalOperating} currency={currency} bold colorBold />
                <DataRow desc="EBITDA (Cash)" amount={ebitdaCash} currency={currency} indent />
                <DataRow desc="Working Capital Changes" amount={workingCapital} currency={currency} indent />
                <DataRow desc="Tax Paid" amount={taxPaid} currency={currency} indent />

                {/* B. INVESTING */}
                <SectionRow label="B. INVESTING ACTIVITIES" />
                <DataRow desc="Total Investing" amount={totalInvesting} currency={currency} bold colorBold />
                <DataRow desc="Capital Expenditure" amount={capex} currency={currency} indent />
                <DataRow desc="Investments" amount={investments} currency={currency} indent />

                {/* C. FINANCING */}
                <SectionRow label="C. FINANCING ACTIVITIES" />
                <DataRow desc="Total Financing" amount={totalFinancing} currency={currency} bold colorBold />
                <DataRow desc="Loan Repayment" amount={loanRepayment} currency={currency} indent />
                <DataRow desc="Dividend" amount={dividend} currency={currency} indent />

                {/* NET CASH FLOW */}
                <tr className="bg-edgreen-50/60 border-y-2 border-edgreen/40 font-bold">
                  <td colSpan={2} className="uppercase tracking-[1.5px] text-[12px] text-edgreen pl-4">
                    <span className="inline-block w-1 h-5 bg-edgreen rounded mr-2 align-middle" />
                    NET CASH FLOW
                  </td>
                  <td className={`r font-mono text-[14px] ${netCash >= 0 ? "text-edgreen" : "text-edred"}`}>
                    {compactLakhs(netCash, currency)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <div className="text-[11px] text-ink-subtle italic px-2">
        EBITDA comes from the ledger. Working capital, tax, capex, loan and dividend are industry-typical shares of EBITDA, not company figures. For a cash flow based on your opening balances, refer to <a href="/aop-cfs" className="text-navy font-semibold hover:underline">AOP Cash Flow</a>.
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
  currency,
  bold,
  colorBold,
  indent,
}: {
  desc: string;
  amount: number;
  currency: ReturnType<typeof useCurrency>;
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
        {compactLakhs(amount, currency)}
      </td>
    </tr>
  );
}
