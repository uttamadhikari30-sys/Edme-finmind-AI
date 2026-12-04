"use client";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { Financials, Opening } from "@/lib/aop-financials";

const MONTH_LABELS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const Lk = (v: number) => (v === 0 ? "—" : `${v < 0 ? "−" : ""}₹${(Math.abs(v) / 1e5).toFixed(1)}`);
const LkT = (v: number) => `${v < 0 ? "−" : ""}₹${(Math.abs(v) / 1e5).toFixed(2)} L`;

type Line = { name: string; monthly: number[]; isTotal?: boolean; indent?: boolean; fy?: "sum" | "last" | "first" };
type Section = { label: string; lines: Line[] };

function sum(a: number[]) { return a.reduce((s, x) => s + x, 0); }
function cum(a: number[], i: number) { return a.slice(0, i + 1).reduce((s, x) => s + x, 0); }

const Z = new Array(12).fill(0);
const neg = (a: number[]) => a.map((x) => -x);
const add = (...arrs: number[][]) => Z.map((_, i) => arrs.reduce((s, a) => s + (a[i] || 0), 0));

// Build the sectioned monthly line items in the Ind-AS statement format used in
// the Edme Excel workbook. Lines the engine computes are populated; schedule-fed
// lines (deferred tax, lease, goodwill, finance cost, etc.) show as nil for now.
function buildSections(view: "pl" | "bs" | "cfs", fin: Financials, o: Opening): Section[] {
  const m = fin.monthly;
  const rev = m.map((x) => x.revenue);
  const opex = m.map((x) => x.opex);
  const dep = m.map((x) => x.depreciation);
  const pat = m.map((x) => x.pat);
  const ebitda = m.map((x) => x.ebitda);
  const ebit = m.map((x) => x.ebit);
  const tax = m.map((x) => x.tax);
  const bhShare = fin.pl.totalOpex > 0 ? fin.pl.bhCost / fin.pl.totalOpex : 0;
  const bh = opex.map((x) => x * bhShare);
  const ovh = opex.map((x, i) => x - bh[i]);

  if (view === "pl") {
    return [
      { label: "Revenue", lines: [
        { name: "Revenue from operations", monthly: rev, indent: true },
        { name: "Total Revenue", monthly: rev, isTotal: true },
      ] },
      { label: "Expenses", lines: [
        { name: "(a) Fees and commission expense", monthly: Z, indent: true },
        { name: "(b) Employee benefits expenses", monthly: neg(bh), indent: true },
        { name: "(d) Other expenses", monthly: neg(ovh), indent: true },
        { name: "Total Expenses", monthly: neg(opex), isTotal: true },
      ] },
      { label: "Earnings", lines: [
        { name: "EIBTA (EBITDA)", monthly: ebitda, isTotal: true },
        { name: "Other income", monthly: Z, indent: true },
        { name: "Depreciation and amortisation", monthly: neg(dep), indent: true },
        { name: "Finance cost (lease liabilities)", monthly: Z, indent: true },
        { name: "Profit / (Loss) before tax", monthly: ebit, isTotal: true },
      ] },
      { label: "Tax", lines: [
        { name: "(a) Current tax", monthly: neg(tax), indent: true },
        { name: "(b) Deferred tax (net)", monthly: Z, indent: true },
        { name: "Total Tax", monthly: neg(tax), isTotal: true },
        { name: "Profit / (Loss) after tax", monthly: pat, isTotal: true },
      ] },
    ];
  }

  // Shared working-capital build (used by BS snapshots and CFS flows)
  const recvYE = fin.bs.receivables, payYE = fin.bs.payables;
  const annualRev = sum(rev) || 1, annualOpex = sum(opex) || 1;
  const recvM = m.map((_, i) => (cum(rev, i) / annualRev) * recvYE);
  const payM = m.map((_, i) => (cum(opex, i) / annualOpex) * payYE);
  const capexM = m.map(() => o.capex_annual / 12);

  if (view === "cfs") {
    const dRecv = recvM.map((v, i) => v - (i === 0 ? o.receivables : recvM[i - 1]));
    const dPay = payM.map((v, i) => v - (i === 0 ? o.payables : payM[i - 1]));
    const opBeforeWC = add(ebit, dep);
    const cashFromOps = m.map((_, i) => opBeforeWC[i] - dRecv[i] + dPay[i]);
    const netOps = m.map((_, i) => cashFromOps[i] - tax[i]);
    const netInv = neg(capexM);
    const netChange = add(netOps, netInv);
    const closing = m.map((x) => x.cash);
    const opening = closing.map((v, i) => (i === 0 ? o.cash : closing[i - 1]));
    return [
      { label: "(A) Cash flow from operating activities", lines: [
        { name: "Profit before tax", monthly: ebit, indent: true },
        { name: "Add: Depreciation and amortisation", monthly: dep, indent: true },
        { name: "Finance cost / interest (non-cash adj.)", monthly: Z, indent: true },
        { name: "Operating profit before working-capital changes", monthly: opBeforeWC, isTotal: true },
        { name: "(Increase) / Decrease in trade receivables", monthly: neg(dRecv), indent: true },
        { name: "Increase / (Decrease) in trade payables", monthly: dPay, indent: true },
        { name: "Cash generated from operations", monthly: cashFromOps, isTotal: true },
        { name: "Income taxes paid", monthly: neg(tax), indent: true },
        { name: "Net cash from operating activities", monthly: netOps, isTotal: true },
      ] },
      { label: "(B) Cash flow from investing activities", lines: [
        { name: "Purchase of property, plant & equipment", monthly: netInv, indent: true },
        { name: "Net cash used in investing activities", monthly: netInv, isTotal: true },
      ] },
      { label: "(C) Cash flow from financing activities", lines: [
        { name: "Repayment of lease liability / dividend", monthly: Z, indent: true },
        { name: "Net cash from financing activities", monthly: Z, isTotal: true },
      ] },
      { label: "Net change in cash", lines: [
        { name: "Net increase / (decrease) in cash", monthly: netChange, isTotal: true },
        { name: "Opening cash & equivalents", monthly: opening, indent: true, fy: "first" },
        { name: "Closing cash & equivalents", monthly: closing, isTotal: true, fy: "last" },
      ] },
    ];
  }

  // Balance Sheet — Ind-AS structure, month-end closing snapshots
  const cashM = m.map((x) => x.cash);
  const fixedM = m.map((_, i) => o.fixed_assets_net + (o.capex_annual - o.depreciation_annual) * ((i + 1) / 12));
  const ocaM = m.map(() => o.other_current_assets);
  const oclM = m.map(() => o.other_current_liabilities);
  const scM = m.map(() => o.share_capital);
  const resM = m.map((x) => o.reserves + x.cumPat);
  const totalNCA = fixedM;
  const totalCA = add(recvM, cashM, ocaM);
  const totalAssets = add(totalNCA, totalCA);
  const totalEquity = add(scM, resM);
  const totalCL = add(payM, oclM);
  const totalEqLiab = add(totalEquity, totalCL);
  const check = m.map((_, i) => totalAssets[i] - totalEqLiab[i]);
  return [
    { label: "Assets — Non-current", lines: [
      { name: "(a) Fixed assets (net)", monthly: fixedM, indent: true },
      { name: "(b) Financial assets (non-current)", monthly: Z, indent: true },
      { name: "(c) Goodwill", monthly: Z, indent: true },
      { name: "(d) Deferred tax assets (net)", monthly: Z, indent: true },
      { name: "Total Non-Current Assets", monthly: totalNCA, isTotal: true },
    ] },
    { label: "Assets — Current", lines: [
      { name: "(i) Investments", monthly: Z, indent: true },
      { name: "(ii) Trade and other receivables", monthly: recvM, indent: true },
      { name: "(iii) Cash and cash equivalents", monthly: cashM, indent: true },
      { name: "(b) Other current assets", monthly: ocaM, indent: true },
      { name: "Total Current Assets", monthly: totalCA, isTotal: true },
      { name: "Total Assets", monthly: totalAssets, isTotal: true },
    ] },
    { label: "Equity", lines: [
      { name: "(a) Equity share capital", monthly: scM, indent: true },
      { name: "(b) Other equity (reserves)", monthly: resM, indent: true },
      { name: "Total Equity", monthly: totalEquity, isTotal: true },
    ] },
    { label: "Liabilities", lines: [
      { name: "Non-current (lease, acquisition, provisions)", monthly: Z, indent: true },
      { name: "(i) Lease liabilities (current)", monthly: Z, indent: true },
      { name: "(ii) Trade and other payables", monthly: payM, indent: true },
      { name: "(b) Other current liabilities", monthly: oclM, indent: true },
      { name: "Total Current Liabilities", monthly: totalCL, isTotal: true },
      { name: "Total Equity and Liabilities", monthly: totalEqLiab, isTotal: true },
      { name: "Check (Assets − Equity & Liab.)", monthly: check, indent: true },
    ] },
  ];
}

export default function EngineStatementTable({
  title, fyLabel, view, fin, opening,
}: {
  title: string; fyLabel: string; view: "pl" | "bs" | "cfs"; fin: Financials; opening: Opening;
}) {
  const sections = buildSections(view, fin, opening);
  return (
    <Card>
      <CardHeader title={title} tag={{ label: fyLabel, tone: "green" }} />
      <CardBody className="p-0">
        <div className="overflow-x-auto">
          <table className="fm-table">
            <thead>
              <tr>
                <th className="sticky left-0 bg-navy z-10" style={{ minWidth: 240 }}>Particulars</th>
                {MONTH_LABELS.map((l, i) => <th key={l} className="r">{l}{i >= 9 ? " '28" : " '27"}</th>)}
                <th className="r bg-navy-800">FY Total</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((sec) => (
                <StatementSection key={sec.label} sec={sec} view={view} />
              ))}
            </tbody>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}

function StatementSection({ sec, view }: { sec: Section; view: string }) {
  return (
    <>
      <tr>
        <td colSpan={14} className="bg-navy-50 text-[10.5px] font-bold uppercase tracking-[1.5px] text-navy py-2">{sec.label}</td>
      </tr>
      {sec.lines.map((ln) => {
        // Balance-sheet lines are point-in-time (year-end); flows sum across months.
        const mode = ln.fy ?? (view === "bs" ? "last" : "sum");
        const fyTotal = mode === "last" ? ln.monthly[ln.monthly.length - 1] : mode === "first" ? ln.monthly[0] : sum(ln.monthly);
        return (
          <tr key={ln.name} className={ln.isTotal ? "bg-navy-50/40 font-bold border-y border-navy/15" : ""}>
            <td className={`sticky left-0 z-10 ${ln.isTotal ? "bg-navy-50 text-navy" : `bg-white text-ink-muted ${ln.indent ? "pl-5" : ""}`}`}>
              {ln.name}
            </td>
            {ln.monthly.map((v, i) => (
              <td key={i} className={`r font-mono ${ln.isTotal ? "font-bold text-navy" : v < 0 ? "text-edred" : "text-navy"}`}>{Lk(v)}</td>
            ))}
            <td className={`r font-mono font-bold bg-navy-50/30 ${fyTotal < 0 ? "text-edred" : "text-navy"}`}>{LkT(fyTotal)}</td>
          </tr>
        );
      })}
    </>
  );
}
