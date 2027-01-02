// AOP Financials engine — turns the AOP (revenue + cost) plus an opening
// balance sheet and a set of supporting schedules (commission, VPB, lease,
// deferred tax, dividend) into a full Ind-AS P&L, Balance Sheet and Cash Flow,
// phased month-on-month. Double-entry consistent: the balance check ties to the
// opening imbalance only. Pure functions, usable on server or client.

export type Opening = {
  // Opening balance sheet (₹, absolute)
  cash: number;
  receivables: number;
  other_current_assets: number;
  fixed_assets_net: number;
  payables: number;
  other_current_liabilities: number;
  share_capital: number;
  reserves: number;
  // Assumptions
  receivable_days: number;
  payable_days: number;
  depreciation_annual: number;
  tax_rate: number; // %
  capex_annual: number;
  // Supporting schedules
  commission_pct: number; // fees & commission as % of revenue
  vpb_pct: number; // variable pay bonus as % of revenue
  lease_liability_opening: number;
  lease_interest_rate: number; // %
  lease_repayment_annual: number;
  deferred_tax_annual: number; // deferred tax expense for the year
  deferred_tax_asset_opening: number;
  dividend_annual: number;
  goodwill: number;
  financial_assets_nc: number; // non-current financial assets / investments
  investments_current: number;
  // Remaining Ind-AS lines
  acquisition_payable: number; // deferred acquisition consideration (non-current)
  long_term_provision: number; // non-current provisions
  other_financial_liability_nc: number; // other non-current financial liabilities
  mgmt_exception_annual: number; // annual exceptional items (expense)
};

/** `fees` are the distribution fees Retail pays, which are part of fees and commission. People cost is `hiring`, which follows the joining months, and `payroll` of the present team, the same every month.
 *  `direct` is the other cost of the verticals, with what departments charged to them, and `overhead` the rest of mid
 *  office cost and support expenses. */
export type AopInputs = { revenue: number; fees?: number; hiring: number; payroll?: number; direct: number; overhead: number };

export const DEFAULT_OPENING: Opening = {
  cash: 0, receivables: 0, other_current_assets: 0, fixed_assets_net: 0,
  payables: 0, other_current_liabilities: 0, share_capital: 0, reserves: 0,
  receivable_days: 45, payable_days: 30, depreciation_annual: 0, tax_rate: 25, capex_annual: 0,
  commission_pct: 0, vpb_pct: 0,
  lease_liability_opening: 0, lease_interest_rate: 9, lease_repayment_annual: 0,
  deferred_tax_annual: 0, deferred_tax_asset_opening: 0,
  dividend_annual: 0, goodwill: 0, financial_assets_nc: 0, investments_current: 0,
  acquisition_payable: 0, long_term_provision: 0, other_financial_liability_nc: 0, mgmt_exception_annual: 0,
};

export const OPENING_KEYS: (keyof Opening)[] = Object.keys(DEFAULT_OPENING) as (keyof Opening)[];

export type PL = {
  revenue: number; commission: number; employee: number; other: number; totalExpenses: number;
  ebitda: number; depreciation: number; financeCost: number; ebit: number; exceptional: number; pbt: number;
  currentTax: number; deferredTax: number; totalTax: number; pat: number;
  ebitdaMargin: number; patMargin: number;
  vpb: number; /** Commission and variable pay by the schedules, which no other AOP page has. */ schedules: number;
};

export type BS = {
  fixedAssets: number; financialAssetsNC: number; goodwill: number; deferredTaxAsset: number; totalNCA: number;
  investments: number; receivables: number; cash: number; otherCA: number; totalCA: number;
  totalAssets: number;
  shareCapital: number; reserves: number; totalEquity: number;
  leaseNonCurrent: number; acquisitionPayable: number; longTermProvision: number; otherFinancialLiabilityNC: number; totalNCL: number;
  leaseCurrent: number; payables: number; otherCL: number; vpbProvision: number; totalCL: number;
  totalEquityLiab: number; check: number;
};

export type CF = {
  pbt: number; depreciation: number; financeCost: number; deltaReceivables: number; deltaPayables: number; deltaVpb: number;
  operatingCF: number; currentTax: number; investingCF: number; leaseRepayment: number; dividend: number; financingCF: number;
  netCash: number; openingCash: number; closingCash: number;
};

export type MonthRow = {
  label: string;
  revenue: number; commission: number; employee: number; other: number; totalExpenses: number;
  ebitda: number; depreciation: number; financeCost: number; exceptional: number; pbt: number;
  currentTax: number; deferredTax: number; pat: number; cumPat: number; cash: number;
  /** Reserves at the end of the month. */ reserves: number;
};

export type Financials = { pl: PL; bs: BS; cf: CF; monthly: MonthRow[]; openingImbalance: number };

export type SummaryLine = { label: string; v: number; strong?: boolean };
/** The year's three statements in a few rows each, for the Board Presentation. Every group adds up
 *  to its total; a row without an amount is left out. */
export function summaryLines({ pl, bs, cf }: Financials): { pl: SummaryLine[]; assets: SummaryLine[]; funding: SummaryLine[]; cash: SummaryLine[] } {
  const row = (label: string, v: number): SummaryLine[] => (Math.abs(v) >= 1 ? [{ label, v }] : []), total = (label: string, v: number): SummaryLine => ({ label, v, strong: true });
  return {
    pl: [
      total("Revenue", pl.revenue),
      ...row("Fees and commission", -pl.commission), ...row("Employee benefits expenses", -pl.employee), ...row("Other expenses", -pl.other),
      total("EBITDA", pl.ebitda),
      ...row("Depreciation", -pl.depreciation), ...row("Finance cost", -pl.financeCost), ...row("Exceptional items", -pl.exceptional),
      total("Profit before tax", pl.pbt),
      ...row("Tax", -pl.totalTax),
      total("Profit after tax", pl.pat),
    ],
    assets: [
      ...row("Fixed assets", bs.fixedAssets), ...row("Other non-current assets", bs.financialAssetsNC + bs.goodwill + bs.deferredTaxAsset),
      ...row("Receivables", bs.receivables), ...row("Cash and bank", bs.cash), ...row("Other current assets", bs.investments + bs.otherCA),
      total("Total assets", bs.totalAssets),
    ],
    funding: [
      ...row("Share capital and reserves", bs.totalEquity), ...row("Lease liabilities", bs.leaseNonCurrent + bs.leaseCurrent), ...row("Payables", bs.payables),
      ...row("Other liabilities and provisions", bs.acquisitionPayable + bs.longTermProvision + bs.otherFinancialLiabilityNC + bs.otherCL + bs.vpbProvision),
      total("Total equity and liabilities", bs.totalEquityLiab),
    ],
    cash: [
      ...row("Opening cash", cf.openingCash), ...row("Operating activities", cf.operatingCF), ...row("Investing activities", cf.investingCF), ...row("Financing activities", cf.financingCF),
      total("Closing cash", cf.closingCash),
    ],
  };
}

const FY_MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

function normalizeWeights(weights?: number[]): number[] {
  if (!weights || weights.length !== 12) return new Array(12).fill(1 / 12);
  const sum = weights.reduce((s, x) => s + (x || 0), 0);
  if (sum <= 0) return new Array(12).fill(1 / 12);
  return weights.map((x) => (x || 0) / sum);
}

/** `fy` is the plan year, as in "FY 2027-28". `weights` is how revenue falls over its months, April first, and what is
 *  worked out from revenue with it. `joiners` is how new hiring does, and `due` how distribution fees do. Other cost is the
 *  same every month (lib/aop/months.ts). */
export function computeFinancials(aop: AopInputs, o: Opening, fy: string, weights?: number[], joiners?: number[], due?: number[]): Financials {
  const w = normalizeWeights(weights), hired = normalizeWeights(joiners), paid = normalizeWeights(due ?? weights), year = Number(fy.slice(3, 7));
  const revenue = aop.revenue;
  const fees = aop.fees ?? 0, scheduled = (revenue * o.commission_pct) / 100, commission = scheduled + fees;
  const vpb = (revenue * o.vpb_pct) / 100;
  const payroll = aop.payroll ?? 0, employee = aop.hiring + payroll + vpb; // people cost and variable pay
  const other = aop.direct + aop.overhead;
  const totalExpenses = commission + employee + other;
  const ebitda = revenue - totalExpenses;
  const depreciation = o.depreciation_annual;
  const financeCost = (o.lease_liability_opening * o.lease_interest_rate) / 100;
  const leaseRepayment = Math.min(o.lease_repayment_annual, o.lease_liability_opening + financeCost); // never more than is owed
  const ebit = ebitda - depreciation - financeCost; // profit before exceptional items & tax
  const exceptional = o.mgmt_exception_annual; // exceptional charge (cash)
  const pbt = ebit - exceptional; // profit before tax
  const currentTax = pbt > 0 ? (pbt * o.tax_rate) / 100 : 0;
  const deferredTax = o.deferred_tax_annual;
  const totalTax = currentTax + deferredTax;
  const pat = pbt - totalTax;
  const dividend = o.dividend_annual;

  const pl: PL = {
    revenue, commission, employee, other, totalExpenses, ebitda, depreciation, financeCost, ebit, exceptional, pbt,
    currentTax, deferredTax, totalTax, pat,
    ebitdaMargin: revenue > 0 ? (ebitda / revenue) * 100 : 0,
    patMargin: revenue > 0 ? (pat / revenue) * 100 : 0,
    vpb, schedules: scheduled + vpb,
  };

  // Closing balance sheet
  const receivablesCl = (revenue * o.receivable_days) / 365;
  const payablesCl = (totalExpenses * o.payable_days) / 365;
  const fixedCl = o.fixed_assets_net + o.capex_annual - depreciation;
  const leaseClosing = o.lease_liability_opening + financeCost - leaseRepayment;
  const leaseCurrent = Math.max(0, Math.min(o.lease_repayment_annual, leaseClosing));
  const leaseNonCurrent = Math.max(0, leaseClosing - leaseCurrent);
  const vpbProvision = vpb; // accrued, unpaid
  const deferredTaxAsset = o.deferred_tax_asset_opening - deferredTax;
  const reservesCl = o.reserves + pat - dividend;

  // Cash flow → closing cash
  const deltaReceivables = receivablesCl - o.receivables;
  const deltaPayables = payablesCl - o.payables;
  const deltaVpb = vpbProvision - 0;
  const operatingCF = pbt + depreciation + financeCost - deltaReceivables + deltaPayables + deltaVpb - currentTax;
  const investingCF = -o.capex_annual;
  const financingCF = -leaseRepayment - dividend;
  const netCash = operatingCF + investingCF + financingCF;
  const closingCash = o.cash + netCash;

  const totalNCA = fixedCl + o.financial_assets_nc + o.goodwill + deferredTaxAsset;
  const totalCA = o.investments_current + receivablesCl + closingCash + o.other_current_assets;
  const totalAssets = totalNCA + totalCA;
  const totalEquity = o.share_capital + reservesCl;
  const totalNCL = leaseNonCurrent + o.acquisition_payable + o.long_term_provision + o.other_financial_liability_nc;
  const totalCL = leaseCurrent + payablesCl + o.other_current_liabilities + vpbProvision;
  const totalEquityLiab = totalEquity + totalNCL + totalCL;

  const bs: BS = {
    fixedAssets: fixedCl, financialAssetsNC: o.financial_assets_nc, goodwill: o.goodwill, deferredTaxAsset, totalNCA,
    investments: o.investments_current, receivables: receivablesCl, cash: closingCash, otherCA: o.other_current_assets, totalCA,
    totalAssets,
    shareCapital: o.share_capital, reserves: reservesCl, totalEquity,
    leaseNonCurrent, acquisitionPayable: o.acquisition_payable, longTermProvision: o.long_term_provision, otherFinancialLiabilityNC: o.other_financial_liability_nc, totalNCL,
    leaseCurrent, payables: payablesCl, otherCL: o.other_current_liabilities, vpbProvision, totalCL,
    totalEquityLiab, check: totalAssets - totalEquityLiab,
  };

  const cf: CF = {
    pbt, depreciation, financeCost, deltaReceivables, deltaPayables, deltaVpb,
    operatingCF, currentTax, investingCF, leaseRepayment, dividend, financingCF,
    netCash, openingCash: o.cash, closingCash,
  };

  // Monthly phasing
  let cumPat = 0;
  let runCash = o.cash;
  let prevRecv = o.receivables;
  let prevPay = o.payables;
  let prevVpbProv = 0;
  let cumPbt = 0, taxSoFar = 0;
  const monthly: MonthRow[] = FY_MONTHS.map((mm, i) => {
    const rev = revenue * w[i];
    const comm = scheduled * w[i] + fees * paid[i];
    const vpbM = vpb * w[i];
    const emp = aop.hiring * hired[i] + payroll / 12 + vpbM;
    const oth = other / 12;
    const texp = comm + emp + oth;
    const eb = rev - texp;
    const dep = depreciation / 12;
    const fc = financeCost / 12;
    const excM = exceptional / 12;
    const pbtM = eb - dep - fc - excM;
    cumPbt += pbtM;
    const ctax = (Math.max(0, cumPbt) * o.tax_rate) / 100 - taxSoFar; // a loss month gives tax back
    taxSoFar += ctax;
    const dtax = deferredTax / 12;
    const patM = pbtM - ctax - dtax;
    cumPat += patM;
    // monthly cash build
    const recvM = o.receivables + (receivablesCl - o.receivables) * ((i + 1) / 12);
    const payM = o.payables + (payablesCl - o.payables) * ((i + 1) / 12);
    const vpbProvM = vpbProvision * ((i + 1) / 12);
    const dRecv = recvM - prevRecv, dPay = payM - prevPay, dVpbM = vpbProvM - prevVpbProv;
    const opCF = pbtM + dep + fc - dRecv + dPay + dVpbM - ctax;
    const invCF = -o.capex_annual / 12;
    const finCF = -leaseRepayment / 12 - dividend / 12;
    runCash += opCF + invCF + finCF;
    prevRecv = recvM; prevPay = payM; prevVpbProv = vpbProvM;
    const yr = i >= 9 ? year + 1 : year;
    return {
      label: `${mm} ${yr}`,
      revenue: rev, commission: comm, employee: emp, other: oth, totalExpenses: texp,
      ebitda: eb, depreciation: dep, financeCost: fc, exceptional: excM, pbt: pbtM,
      currentTax: ctax, deferredTax: dtax, pat: patM, cumPat, cash: runCash,
      reserves: o.reserves + cumPat - (dividend * (i + 1)) / 12, // follows the profit of each month, so the balance sheet ties
    };
  });

  const openingImbalance =
    (o.cash + o.receivables + o.other_current_assets + o.fixed_assets_net + o.goodwill + o.financial_assets_nc + o.investments_current + o.deferred_tax_asset_opening) -
    (o.payables + o.other_current_liabilities + o.share_capital + o.reserves + o.lease_liability_opening +
      o.acquisition_payable + o.long_term_provision + o.other_financial_liability_nc);

  return { pl, bs, cf, monthly, openingImbalance };
}
