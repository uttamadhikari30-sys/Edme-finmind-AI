"use client";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { Financials, Opening } from "@/lib/aop-financials";

const MONTH_LABELS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const Lk = (v: number) => (Math.abs(v) < 1 ? "—" : `${v < 0 ? "−" : ""}₹${(Math.abs(v) / 1e5).toFixed(1)}`);
const LkT = (v: number) => `${v < 0 ? "−" : ""}₹${(Math.abs(v) / 1e5).toFixed(2)} L`;

type Line = { name: string; monthly: number[]; isTotal?: boolean; indent?: boolean; fy?: "sum" | "last" | "first" };
type Section = { label: string; lines: Line[] };

const Z = new Array(12).fill(0);
const neg = (a: number[]) => a.map((x) => -x);
const add = (...arrs: number[][]) => Z.map((_, i) => arrs.reduce((s, a) => s + (a[i] || 0), 0));
function sum(a: number[]) { return a.reduce((s, x) => s + x, 0); }
// linear ramp from opening to year-end across the 12 months (month-end i)
const lerp = (open: number, close: number) => Z.map((_, i) => open + (close - open) * ((i + 1) / 12));

// Build the sectioned monthly line items in the Ind-AS format of the Edme Excel
// workbook, mapped from the engine output (incl. commission, VPB, lease, deferred
// tax and dividend schedules). Unmodeled lines remain nil.
function buildSections(view: "pl" | "bs" | "cfs", fin: Financials, o: Opening, before?: Financials): Section[] {
  const m = fin.monthly;

  if (view === "pl") {
    return [
      { label: "Revenue", lines: [
        ...(before
          ? [
              { name: "Revenue before consultation paper", monthly: before.monthly.map((x) => x.revenue), indent: true },
              { name: "Consultation paper impact", monthly: m.map((x, i) => x.revenue - before.monthly[i].revenue), indent: true },
            ]
          : [{ name: "Revenue from operations", monthly: m.map((x) => x.revenue), indent: true }]),
        { name: "Total Revenue", monthly: m.map((x) => x.revenue), isTotal: true },
      ] },
      { label: "Expenses", lines: [
        { name: "(a) Fees and commission expense", monthly: neg(m.map((x) => x.commission)), indent: true },
        { name: "(b) Employee benefits expenses", monthly: neg(m.map((x) => x.employee)), indent: true },
        { name: "(d) Other expenses", monthly: neg(m.map((x) => x.other)), indent: true },
        { name: "Total Expenses", monthly: neg(m.map((x) => x.totalExpenses)), isTotal: true },
      ] },
      { label: "Earnings", lines: [
        { name: "EIBTA (EBITDA)", monthly: m.map((x) => x.ebitda), isTotal: true },
        { name: "Other income", monthly: Z, indent: true },
        { name: "Depreciation and amortisation", monthly: neg(m.map((x) => x.depreciation)), indent: true },
        { name: "Finance cost (lease liabilities)", monthly: neg(m.map((x) => x.financeCost)), indent: true },
        { name: "Profit before exceptional items and tax", monthly: m.map((x) => x.ebitda - x.depreciation - x.financeCost), isTotal: true },
        { name: "Exceptional items", monthly: neg(m.map((x) => x.exceptional)), indent: true },
        { name: "Profit / (Loss) before tax", monthly: m.map((x) => x.pbt), isTotal: true },
      ] },
      { label: "Tax", lines: [
        { name: "(a) Current tax", monthly: neg(m.map((x) => x.currentTax)), indent: true },
        { name: "(b) Deferred tax (net)", monthly: neg(m.map((x) => x.deferredTax)), indent: true },
        { name: "Total Tax", monthly: neg(m.map((x) => x.currentTax + x.deferredTax)), isTotal: true },
        { name: "Profit / (Loss) after tax", monthly: m.map((x) => x.pat), isTotal: true },
      ] },
    ];
  }

  // Monthly balance-sheet snapshots (linear to year-end; cash & reserves exact)
  const cashM = m.map((x) => x.cash);
  const recvM = lerp(o.receivables, fin.bs.receivables);
  const payM = lerp(o.payables, fin.bs.payables);
  const fixedM = lerp(o.fixed_assets_net, fin.bs.fixedAssets);
  const dtaM = lerp(o.deferred_tax_asset_opening, fin.bs.deferredTaxAsset);
  const resYE = lerp(o.reserves, fin.bs.reserves);
  const vpbProvM = lerp(0, fin.bs.vpbProvision);
  const leaseCurrM = lerp(0, fin.bs.leaseCurrent);
  const leaseNCM = lerp(o.lease_liability_opening, fin.bs.leaseNonCurrent);
  const finAssetsM = Z.map(() => fin.bs.financialAssetsNC);
  const goodwillM = Z.map(() => fin.bs.goodwill);
  const invM = Z.map(() => fin.bs.investments);
  const ocaM = Z.map(() => fin.bs.otherCA);
  const oclM = Z.map(() => fin.bs.otherCL);
  const scM = Z.map(() => fin.bs.shareCapital);
  const acqPayM = Z.map(() => fin.bs.acquisitionPayable);
  const ltProvM = Z.map(() => fin.bs.longTermProvision);
  const ofnlM = Z.map(() => fin.bs.otherFinancialLiabilityNC);

  if (view === "bs") {
    const totalNCA = add(fixedM, finAssetsM, goodwillM, dtaM);
    const totalCA = add(invM, recvM, cashM, ocaM);
    const totalAssets = add(totalNCA, totalCA);
    const totalEquity = add(scM, resYE);
    const totalNCL = add(leaseNCM, acqPayM, ltProvM, ofnlM);
    const totalCL = add(leaseCurrM, payM, oclM, vpbProvM);
    const totalEqLiab = add(totalEquity, totalNCL, totalCL);
    const check = Z.map((_, i) => totalAssets[i] - totalEqLiab[i]);
    return [
      { label: "Assets — Non-current", lines: [
        { name: "(a) Fixed assets (net)", monthly: fixedM, indent: true },
        { name: "(b) Financial assets (non-current)", monthly: finAssetsM, indent: true },
        { name: "(c) Goodwill", monthly: goodwillM, indent: true },
        { name: "(d) Deferred tax assets (net)", monthly: dtaM, indent: true },
        { name: "Total Non-Current Assets", monthly: totalNCA, isTotal: true },
      ] },
      { label: "Assets — Current", lines: [
        { name: "(i) Investments", monthly: invM, indent: true },
        { name: "(ii) Trade and other receivables", monthly: recvM, indent: true },
        { name: "(iii) Cash and cash equivalents", monthly: cashM, indent: true },
        { name: "(b) Other current assets", monthly: ocaM, indent: true },
        { name: "Total Current Assets", monthly: totalCA, isTotal: true },
        { name: "Total Assets", monthly: totalAssets, isTotal: true },
      ] },
      { label: "Equity", lines: [
        { name: "(a) Equity share capital", monthly: scM, indent: true },
        { name: "(b) Other equity (reserves)", monthly: resYE, indent: true },
        { name: "Total Equity", monthly: totalEquity, isTotal: true },
      ] },
      { label: "Liabilities — Non-current", lines: [
        { name: "Lease liabilities (non-current)", monthly: leaseNCM, indent: true },
        { name: "Acquisition consideration payable", monthly: acqPayM, indent: true },
        { name: "Long-term provisions", monthly: ltProvM, indent: true },
        { name: "Other financial liabilities (non-current)", monthly: ofnlM, indent: true },
        { name: "Total Non-Current Liabilities", monthly: totalNCL, isTotal: true },
      ] },
      { label: "Liabilities — Current", lines: [
        { name: "Lease liabilities (current)", monthly: leaseCurrM, indent: true },
        { name: "Trade and other payables", monthly: payM, indent: true },
        { name: "Other current liabilities", monthly: oclM, indent: true },
        { name: "Short-term provisions (VPB)", monthly: vpbProvM, indent: true },
        { name: "Total Current Liabilities", monthly: totalCL, isTotal: true },
        { name: "Total Equity and Liabilities", monthly: totalEqLiab, isTotal: true },
        { name: "Check (Assets − Equity & Liab.)", monthly: check, indent: true },
      ] },
    ];
  }

  // Cash flow — monthly flows
  const pbt = m.map((x) => x.pbt);
  const dep = m.map((x) => x.depreciation);
  const fc = m.map((x) => x.financeCost);
  const ctax = m.map((x) => x.currentTax);
  const dRecv = recvM.map((v, i) => v - (i === 0 ? o.receivables : recvM[i - 1]));
  const dPay = payM.map((v, i) => v - (i === 0 ? o.payables : payM[i - 1]));
  const dVpb = vpbProvM.map((v, i) => v - (i === 0 ? 0 : vpbProvM[i - 1]));
  const opBeforeWC = add(pbt, dep, fc);
  const cashFromOps = Z.map((_, i) => opBeforeWC[i] - dRecv[i] + dPay[i] + dVpb[i]);
  const netOps = Z.map((_, i) => cashFromOps[i] - ctax[i]);
  const capexM = Z.map(() => o.capex_annual / 12);
  const netInv = neg(capexM);
  const repayM = Z.map(() => o.lease_repayment_annual / 12);
  const divM = Z.map(() => o.dividend_annual / 12);
  const netFin = Z.map((_, i) => -repayM[i] - divM[i]);
  const netChange = add(netOps, netInv, netFin);
  const closing = cashM;
  const opening = closing.map((v, i) => (i === 0 ? o.cash : closing[i - 1]));
  return [
    { label: "(A) Cash flow from operating activities", lines: [
      { name: "Profit before tax", monthly: pbt, indent: true },
      { name: "Add: Depreciation and amortisation", monthly: dep, indent: true },
      { name: "Add: Finance cost (lease interest)", monthly: fc, indent: true },
      { name: "Operating profit before working-capital changes", monthly: opBeforeWC, isTotal: true },
      { name: "(Increase) / Decrease in trade receivables", monthly: neg(dRecv), indent: true },
      { name: "Increase / (Decrease) in trade payables", monthly: dPay, indent: true },
      { name: "Increase in provisions (VPB)", monthly: dVpb, indent: true },
      { name: "Cash generated from operations", monthly: cashFromOps, isTotal: true },
      { name: "Income taxes paid", monthly: neg(ctax), indent: true },
      { name: "Net cash from operating activities", monthly: netOps, isTotal: true },
    ] },
    { label: "(B) Cash flow from investing activities", lines: [
      { name: "Purchase of property, plant & equipment", monthly: netInv, indent: true },
      { name: "Net cash used in investing activities", monthly: netInv, isTotal: true },
    ] },
    { label: "(C) Cash flow from financing activities", lines: [
      { name: "Repayment of lease liability", monthly: neg(repayM), indent: true },
      { name: "Payment of dividend", monthly: neg(divM), indent: true },
      { name: "Net cash used in financing activities", monthly: netFin, isTotal: true },
    ] },
    { label: "Net change in cash", lines: [
      { name: "Net increase / (decrease) in cash", monthly: netChange, isTotal: true },
      { name: "Opening cash & equivalents", monthly: opening, indent: true, fy: "first" },
      { name: "Closing cash & equivalents", monthly: closing, isTotal: true, fy: "last" },
    ] },
  ];
}

export default function EngineStatementTable({
  title, fyLabel, view, fin, opening, before,
}: {
  title: string; fyLabel: string; view: "pl" | "bs" | "cfs"; fin: Financials; opening: Opening;
  /** The plan without the consultation paper, to show its impact in the P&L. */
  before?: Financials;
}) {
  const sections = buildSections(view, fin, opening, before);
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
              {sections.map((sec) => <StatementSection key={sec.label} sec={sec} view={view} />)}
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
        <td colSpan={14} className="bg-navy-50 text-[11px] font-bold uppercase tracking-[1.5px] text-navy py-2">{sec.label}</td>
      </tr>
      {sec.lines.map((ln) => {
        const mode = ln.fy ?? (view === "bs" ? "last" : "sum");
        const fyTotal = mode === "last" ? ln.monthly[ln.monthly.length - 1] : mode === "first" ? ln.monthly[0] : sum(ln.monthly);
        return (
          <tr key={ln.name} className={ln.isTotal ? "bg-navy-50/40 font-bold border-y border-navy/15" : ""}>
            <td className={`sticky left-0 z-10 ${ln.isTotal ? "bg-navy-50 text-navy" : `bg-card text-ink-muted ${ln.indent ? "pl-5" : ""}`}`}>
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
