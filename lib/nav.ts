/**
 * The one menu definition. The sidebar, the page tabs under the header and the
 * ⌘K search all read from here, so a page is listed once and never drifts.
 *
 * Pages that belong together (e.g. the three reconciliations) share one menu
 * item and appear as tabs at the top of the page.
 */

export type NavPage = { href: string; label: string; kw?: string };
export type NavItem = { id: string; label: string; icon: string; pages: NavPage[] };
export type NavSection = { id: string; label: string; icon: string; items: NavItem[] };

export const HOME: NavPage = { href: "/dashboard", label: "Dashboard", kw: "home kpi" };

const one = (id: string, label: string, icon: string, href: string, kw?: string): NavItem => ({ id, label, icon, pages: [{ href, label, kw }] });

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "intelligence",
    label: "Intelligence",
    icon: "💡",
    items: [
      {
        id: "market-opportunity",
        label: "Market Opportunity",
        icon: "🚀",
        pages: [
          { href: "/market-opportunity", label: "Opportunity", kw: "market opportunity tam segments markets" },
          { href: "/market-opportunity/playbook", label: "Go-to-Market Playbook", kw: "dealer specialty target cost to hit distribution" },
          { href: "/market-opportunity/product-lab", label: "Product Lab", kw: "viral world first products" },
        ],
      },
      one("insurance-market", "Insurance Market", "🏛", "/insurance-market", "news irdai regulator global"),
    ],
  },
  {
    id: "mis",
    label: "MIS",
    icon: "📋",
    items: [
      {
        id: "pl",
        label: "P&L",
        icon: "📋",
        pages: [
          { href: "/pl", label: "P&L Statement", kw: "pnl profit loss ftm ytd" },
          { href: "/mom", label: "Month on Month", kw: "mom p&l trend" },
        ],
      },
      one("le-forecast", "LE & Forecast", "🔮", "/le-forecast", "latest estimate"),
      {
        id: "reconciliation",
        label: "Reconciliation",
        icon: "🔗",
        pages: [
          { href: "/revenue-recon-bridge", label: "Revenue Bridge", kw: "reconciliation recon" },
          { href: "/cost-bridge", label: "Cost Bridge", kw: "reconciliation cost" },
          { href: "/reconciliation-fs", label: "With Financial Statements", kw: "reconciliation fs tie out" },
        ],
      },
      one("mis-deck", "MIS Deck", "📊", "/mis-deck", "ppt presentation slides"),
    ],
  },
  {
    id: "aop",
    label: "AOP",
    icon: "🎯",
    items: [
      {
        id: "aop-build",
        label: "Build",
        icon: "🏗️",
        pages: [
          { href: "/aop-builder", label: "Builder & Budget", kw: "aop annual operating plan" },
          { href: "/aop-costs", label: "Cost Planner", kw: "aop cost finance" },
          { href: "/allocation-rules", label: "Allocation Rules", kw: "cost allocation" },
        ],
      },
      {
        id: "aop-approve",
        label: "Review & Approve",
        icon: "✅",
        pages: [
          { href: "/aop-approvals", label: "Approvals", kw: "aop submit finance board reminder cycle pendency" },
          { href: "/aop-board", label: "Board Review", kw: "aop approval" },
          { href: "/aop-comparison", label: "Comparison", kw: "aop compare scenarios" },
        ],
      },
      {
        id: "aop-fin",
        label: "Financials",
        icon: "📁",
        pages: [
          { href: "/management-pl-mom", label: "Management P&L (MOM)", kw: "aop monthly" },
          { href: "/aop-management-pl", label: "Management P&L (Yearly)", kw: "aop cm1 cm2" },
          { href: "/aop-pl", label: "P&L (Statutory)", kw: "aop profit loss" },
          { href: "/aop-bs", label: "Balance Sheet", kw: "aop" },
          { href: "/aop-cfs", label: "Cash Flow", kw: "aop cfs" },
        ],
      },
      {
        id: "aop-present",
        label: "Present",
        icon: "🎤",
        pages: [
          { href: "/aop-playbook", label: "Playbook", kw: "aop scenario simulator what-if drivers" },
          { href: "/aop-presentation", label: "Presentation", kw: "aop slides" },
          { href: "/aop-board-pack", label: "Board Deck", kw: "aop ppt" },
        ],
      },
    ],
  },
  {
    id: "analytics",
    label: "Analytics",
    icon: "📈",
    items: [
      one("data-cuts", "MIS & AOP Data Cuts", "🧮", "/data-cuts", "new renewal lob geography branch premium brokerage reward yield rm ctc kpi reinsurance corporate retail what-if"),
      one("sales-map", "Sales Map", "🗺️", "/sales-map", "india geography state untapped"),
      {
        id: "performance",
        label: "Performance",
        icon: "🏆",
        pages: [
          { href: "/vertical", label: "Vertical", kw: "performance business unit scorecard" },
          { href: "/branch-performance", label: "Branch", kw: "performance office city" },
          { href: "/industry-performance", label: "Industry", kw: "performance sector" },
        ],
      },
      {
        id: "sales-teams",
        label: "Sales Teams",
        icon: "🧑‍💼",
        pages: [
          { href: "/sales-team-mis", label: "Team MIS", kw: "sales actual" },
          { href: "/sales-team-aop", label: "Team AOP", kw: "sales plan" },
        ],
      },
      one("variance", "Variance", "⚖️", "/variance", "aop vs actual analysis"),
      {
        id: "targets",
        label: "Targets & Variable Pay",
        icon: "💜",
        pages: [
          { href: "/market-to-target", label: "Market to Target", kw: "attainment gap" },
          { href: "/vpb", label: "Variable Pay (VPB)", kw: "incentive bonus payout" },
        ],
      },
      one("renewal-radar", "Renewal Radar", "📡", "/renewal-radar", "expiry retention"),
    ],
  },
  {
    id: "finance",
    label: "Finance Desk",
    icon: "🎚️",
    items: [
      one("cost-control", "Cost Control", "🎚️", "/cost-control", "payroll travel admin cost heads"),
      one("department-costs", "Department Costs", "🧾", "/department-costs", "non payroll vendor admin marketing hr legal compliance it research strategy finance common cost approval"),
      {
        id: "expense-listing",
        label: "Expense Listing",
        icon: "🏢",
        pages: [
          { href: "/admin-expenses", label: "Admin Expenses", kw: "overheads" },
          { href: "/salary-costs", label: "Salary Cost", kw: "payroll headcount" },
        ],
      },
      {
        id: "ledger",
        label: "Ledger",
        icon: "⬆️",
        pages: [
          { href: "/ledger-upload", label: "Ledger Upload", kw: "import" },
          { href: "/adjustments", label: "Adjustment Sheet", kw: "journal" },
        ],
      },
      one("controls", "Control Alerts", "🛡️", "/controls", "checks"),
    ],
  },
  {
    id: "admin",
    label: "Admin",
    icon: "⚙️",
    items: [
      one("users", "Users & Roles", "👤", "/users", "members team permissions department login"),
      one("business-units", "Business Verticals", "🏢", "/business-units", "bu setup"),
      one("audit", "Audit Trail", "📜", "/audit", "log history"),
      one("settings", "Settings", "⚙️", "/settings", "preferences org"),
    ],
  },
];

/** Business Heads only see pages fully scoped to their own vertical. The
 *  middleware enforces the same list on the server. */
export const BH_ALLOWED = ["/dashboard", "/pl", "/mom", "/vertical", "/clients", "/client-movement", "/budget-aop", "/aop-builder", "/le-forecast", "/renewal-radar"];

/** The menu as this role sees it: empty items and sections are dropped. */
export function navFor(role: string): NavSection[] {
  if ((role || "").toLowerCase() !== "bh") return NAV_SECTIONS;
  return NAV_SECTIONS.map((s) => ({
    ...s,
    items: s.items
      .map((i) => ({ ...i, pages: i.pages.filter((p) => BH_ALLOWED.includes(p.href)) }))
      .filter((i) => i.pages.length)
      // A single page left behind reads better under its own name.
      .map((i) => (i.pages.length === 1 && i.label !== i.pages[0].label ? { ...i, label: i.label === "P&L" ? i.label : `${i.label} · ${i.pages[0].label}` } : i)),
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
