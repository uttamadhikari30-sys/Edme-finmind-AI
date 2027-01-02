/**
 * The one menu definition. The sidebar, the page tabs under the header and the
 * Ctrl K search all read from here, so a page is listed once and never drifts.
 *
 * Pages that belong together (e.g. the three reconciliations) share one menu
 * item and appear as tabs at the top of the page.
 */

import { DEPT_COST_TITLE } from "@/lib/dept-costs/model";

export type NavPage = { href: string; label: string; kw?: string; hideFrom?: string[] };
export type NavItem = { id: string; label: string; pages: NavPage[]; hideFrom?: string[] };
export type NavSection = { id: string; label: string; items: NavItem[] };

export const HOME: NavPage = { href: "/dashboard", label: "Dashboard", kw: "home kpi" };

const one = (id: string, label: string, href: string, kw?: string): NavItem => ({ id, label, pages: [{ href, label, kw }] });

const hide = (hideFrom: string[], item: NavItem): NavItem => ({ ...item, hideFrom });

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "intelligence",
    label: "Intelligence",
    items: [
      {
        id: "market-opportunity",
        label: "Market Opportunity",
        pages: [
          { href: "/market-opportunity", label: "Market Opportunity", kw: "tam segments markets" },
          { href: "/market-opportunity/playbook", label: "Go-to-Market Playbook", kw: "dealer specialty target cost to hit distribution" },
          { href: "/market-opportunity/product-lab", label: "Product Innovation", kw: "viral world first products" },
        ],
      },
      one("insurance-market", "Insurance Market", "/insurance-market", "news irdai regulator global"),
    ],
  },
  {
    id: "mis",
    label: "MIS",
    items: [
      {
        id: "pl",
        label: "P&L",
        pages: [
          { href: "/pl", label: "P&L Statement", kw: "pnl profit loss ftm ytd" },
          { href: "/pl-builder", label: "P&L Builder", kw: "ask create any p&l retail reinsurance corporate asset new teams managing director group what-if structure" },
          { href: "/mom", label: "Month on Month", kw: "mom p&l trend" },
          { href: "/cash-flow", label: "Cash Flow", kw: "cash movement" },
        ],
      },
      one("le-forecast", "Latest Estimate", "/le-forecast", "forecast outlook year end full year"),
      {
        id: "reconciliation",
        label: "Reconciliation",
        pages: [
          { href: "/revenue-recon-bridge", label: "Revenue Bridge", kw: "reconciliation recon" },
          { href: "/cost-bridge", label: "Cost Bridge", kw: "reconciliation cost" },
          { href: "/reconciliation-fs", label: "MIS to Statutory", kw: "reconciliation fs tie out" },
        ],
      },
      {
        id: "mis-deck",
        label: "Reports",
        pages: [
          { href: "/mis-deck", label: "MIS Presentation", kw: "ppt powerpoint download presentation slides" },
          { href: "/board-reports", label: "Monthly Reports", kw: "board pack pdf excel download" },
        ],
      },
    ],
  },
  {
    id: "aop",
    label: "AOP",
    items: [
      {
        id: "aop-build",
        label: "Preparation",
        pages: [
          { href: "/aop-builder", label: "AOP Builder", kw: "aop annual operating plan enter submit change plan client new business hiring direct cost consultation paper" },
          { href: "/aop-targets", label: "AOP Targets", kw: "company target top down stretch growth set allocate new business required" },
        ],
      },
      {
        id: "aop-approve",
        label: "Review & Approve",
        pages: [
          { href: "/md-review", label: "Managing Director P&L", kw: "md director approve plan return combined aop" },
          { href: "/aop-approvals", label: "AOP Approvals", kw: "approve plan return submit finance board reminder cycle due date pendency add mid office support cost freeze cost planner" },
          { href: "/aop-board", label: "Board Review", kw: "aop approval approve aop freeze aop reopen aop sign off" },
          { href: "/aop-comparison", label: "AOP Comparison", kw: "aop compare scenarios" },
        ],
      },
      {
        id: "aop-fin",
        label: "Financials (AOP)",
        pages: [
          { href: "/aop-allocation", label: "Allocation wise P&L", kw: "shared by driver drivers method mix percent mid office support common cost payroll non payroll change allocation rule impact vertical compare push", hideFrom: ["viewer"] },
          { href: "/aop-management-pl", label: "AOP P&L (Yearly)", kw: "management cm1 cm2 net revenue distribution fees" },
          { href: "/aop-phasing", label: "Monthly Phasing", kw: "percentage new business by month break annual aop months seasonality joining month renewal date enter change", hideFrom: ["ceo", "viewer"] },
          { href: "/management-pl-mom", label: "AOP P&L (Monthly)", kw: "management monthly" },
          { href: "/aop-pl", label: "Financials as per Companies Act", kw: "aop statutory p&l profit loss balance sheet bs opening cash flow cfs schedule iii" },
        ],
      },
      {
        id: "aop-present",
        label: "Presentation",
        pages: [
          { href: "/aop-playbook", label: "Scenario Analysis", kw: "aop scenario simulator what-if drivers" },
          { href: "/aop-presentation", label: "Scenario Presentation", kw: "aop slides" },
          { href: "/aop-board-pack", label: "Board Presentation", kw: "aop ppt powerpoint download" },
        ],
      },
    ],
  },
  {
    id: "analytics",
    label: "Analytics",
    items: [
      one("data-cuts", "MIS & AOP Data Cuts", "/data-cuts", "new renewal lob geography branch premium brokerage reward yield rm ctc kpi reinsurance corporate retail what-if"),
      one("sales-map", "Sales Map", "/sales-map", "india geography state untapped"),
      {
        id: "performance",
        label: "Performance",
        pages: [
          { href: "/vertical", label: "Vertical Performance", kw: "business unit scorecard" },
          { href: "/branch-performance", label: "Branch Performance", kw: "office city" },
          { href: "/industry-performance", label: "Industry Performance", kw: "sector" },
        ],
      },
      {
        id: "sales-teams",
        label: "Sales Teams",
        pages: [
          { href: "/sales-team-mis", label: "Sales Team MIS", kw: "actual" },
          { href: "/sales-team-aop", label: "Sales Team AOP", kw: "plan" },
        ],
      },
      one("variance", "Variance", "/variance", "aop vs actual analysis"),
      {
        id: "targets",
        label: "Targets & Variable Pay",
        pages: [
          { href: "/market-to-target", label: "Performance to Target", kw: "attainment gap shortfall variance explanation submit approve explanation recovery commitment path to aop renewals new business required" },
          { href: "/vpb", label: "Variable Pay (VPB)", kw: "incentive bonus payout" },
        ],
      },
      {
        id: "renewal-radar",
        label: "Clients & Renewals",
        pages: [
          { href: "/renewal-radar", label: "Renewal Radar", kw: "expiry retention import upload policy list register excel" },
          { href: "/clients", label: "Clients", kw: "customers book status" },
          { href: "/client-movement", label: "Client Acquisition & Attrition", kw: "movement added lapsed" },
        ],
      },
    ],
  },
  {
    id: "finance",
    label: "Finance Desk",
    items: [
      {
        id: "rule-engine",
        label: "Rule Engine",
        pages: [
          { href: "/rule-engine", label: "Rule Engine", kw: "all rules change rules settings limits threshold conversion consultation paper cap distribution fees rate shortfall explanation status growth margin pool mis actual aop latest estimate le" },
          { href: "/rule-engine/allocation", label: "Allocation Rules", kw: "cost allocation change allocation driver drivers enter volumes mix percent mid office support share" },
          { href: "/rule-engine/expense-heads", label: "Expense Heads", kw: "cost heads change split template upload" },
          { href: "/rule-engine/variable-pay", label: "VPB Tiers", kw: "variable pay incentive bonus change tier rules" },
          { href: "/rule-engine/adjustments", label: "Adjustment Sheet", kw: "accrual prepaid add adjustment entry", hideFrom: ["ceo", "viewer"] },
        ],
      },
      {
        id: "cost-control",
        label: "Cost Control",
        pages: [{ href: "/cost-control", label: "Cost Control", kw: "control sheet aop actual mis month on month payroll non payroll travel admin administrative expenses overheads cost heads" }],
      },
      hide(["viewer", "ceo"], one("department-costs", DEPT_COST_TITLE, "/department-costs", "costs expenses vendor enter submit approve cost upload excel actual freeze admin marketing hr legal compliance it research strategy finance common cost approval")),
      hide(["viewer", "ceo"], one("payroll-cost", "Payroll Cost", "/salary-costs", "payroll salary enter fixed pay variable pay ctc vertical code upload excel actual freeze")),
      one("ledger", "Ledger Upload", "/ledger-upload", "upload actual revenue cost aop excel import account codes trial balance general ledger sunsystem"),
      one("month-close", "Month Close", "/month-close", "close books month sign off lock reopen month control alerts checks"),
    ],
  },
  {
    id: "admin",
    label: "Admin",
    items: [
      one("users", "Users & Roles", "/users", "add members team permissions change role department login password"),
      {
        id: "business-units",
        label: "Business Verticals",
        pages: [
          { href: "/business-units", label: "Business Verticals", kw: "bu setup add edit vertical" },
          { href: "/reporting-structure", label: "Reporting Structure", kw: "managing director md vertical assign branch mapping reports to main business grouping change asset new teams" },
        ],
      },
      hide(["finance", "viewer"], one("audit", "Audit Trail", "/audit", "log history")),
      one("settings", "Settings", "/settings", "preferences org change own password"),
    ],
  },
];

/** Business Heads only see pages fully scoped to their own vertical, and Managing Directors to theirs. The
 *  middleware enforces the same list on the server. */
export const BH_ALLOWED = ["/dashboard", "/pl", "/pl-builder", "/mom", "/vertical", "/clients", "/client-movement", "/aop-builder", "/department-costs", "/le-forecast", "/renewal-radar", "/market-to-target", "/md-review"];

/** What decides the menu besides the role. */
export type Viewer = { /** Directors report to this person. */ isMd?: boolean; /** Runs no vertical, so there is no AOP and no Sales Team cost for them to enter. */ noPlan?: boolean; /** Has more than one vertical. */ structure?: unknown };
/** The menu as this login sees it. Empty items and sections are dropped. */
export function navFor(role: string, { isMd, noPlan, structure }: Viewer = {}): NavSection[] {
  const r = (role || "").toLowerCase(), not = [!isMd && "/md-review", noPlan && "/aop-builder", noPlan && "/department-costs", !structure && "/pl-builder"];
  if (r !== "bh") return NAV_SECTIONS.map((s) => ({ ...s, items: s.items.filter((i) => !i.hideFrom?.includes(r)).map((i) => ({ ...i, pages: i.pages.filter((p) => !p.hideFrom?.includes(r)) })) }));
  return NAV_SECTIONS.map((s) => ({
    ...s,
    items: s.items
      .map((i) => ({ ...i, pages: i.pages.filter((p) => BH_ALLOWED.includes(p.href) && !not.includes(p.href)) }))
      .filter((i) => i.pages.length)
      // A single page left behind goes by its own name.
      .map((i) => (i.pages.length === 1 ? { ...i, label: i.pages[0].label } : i)),
  })).filter((s) => s.items.length);
}

/** Section, item and page for a path. The longest matching address wins, so
 *  /market-opportunity/playbook is not mistaken for /market-opportunity. */
export function locate(sections: NavSection[], pathname: string) {
  let best: { section: NavSection; item: NavItem; page: NavPage } | null = null;
  for (const section of sections)
    for (const item of section.items)
      for (const page of item.pages)
        if ((pathname === page.href || pathname.startsWith(page.href + "/")) && page.href.length > (best?.page.href.length ?? 0)) best = { section, item, page };
  return best;
}
