"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type NavItem = { id: string; label: string; href?: string; icon?: string; section: string; heading?: boolean; sub?: boolean };

const NAV: NavItem[] = [
  { id: "dashboard", label: "Dashboard", href: "/dashboard", icon: "⬛", section: "OVERVIEW" },

  // 2 · Intelligence
  { id: "market-opportunity", label: "Market Opportunity", href: "/market-opportunity", icon: "🚀", section: "INTELLIGENCE" },
  { id: "distribution-playbook", label: "Go-to-Market Playbook", href: "/market-opportunity/playbook", section: "INTELLIGENCE", sub: true },
  { id: "product-lab", label: "Product Lab", href: "/market-opportunity/product-lab", section: "INTELLIGENCE", sub: true },
  { id: "insurance-market", label: "Insurance Market", href: "/insurance-market", icon: "🏛", section: "INTELLIGENCE" },

  // 3 · MIS
  { id: "pl", label: "P&L Statement", href: "/pl", icon: "📋", section: "MIS" },
  { id: "mom", label: "MoM P&L", href: "/mom", icon: "📅", section: "MIS" },
  { id: "le-forecast", label: "LE & Forecast", href: "/le-forecast", icon: "🔮", section: "MIS" },
  { id: "recon-bridge", label: "Reconciliation Bridge", icon: "🔗", section: "MIS", heading: true },
  { id: "revenue-recon-bridge", label: "Revenue Recon Bridge", href: "/revenue-recon-bridge", section: "MIS", sub: true },
  { id: "cost-bridge", label: "Cost Bridge", href: "/cost-bridge", section: "MIS", sub: true },
  { id: "reconciliation-fs", label: "Reconciliation with FS", href: "/reconciliation-fs", section: "MIS", sub: true },
  { id: "mis-deck", label: "MIS Deck (PPT)", href: "/mis-deck", icon: "📊", section: "MIS" },

  // 4 · Analytics
  { id: "variance", label: "Variance Analysis", href: "/variance", icon: "📈", section: "ANALYTICS" },
  { id: "vertical", label: "Vertical Performance", href: "/vertical", icon: "👥", section: "ANALYTICS" },
  { id: "renewal-radar", label: "Renewal Radar", href: "/renewal-radar", icon: "📡", section: "ANALYTICS" },
  { id: "vpb", label: "Variable Pay (VPB)", href: "/vpb", icon: "💜", section: "ANALYTICS" },
  { id: "market-to-target", label: "Market to Target", href: "/market-to-target", icon: "🎯", section: "ANALYTICS" },

  // 4b · Sales — team MIS/AOP, branch & industry revenue, India geography
  { id: "data-cuts", label: "MIS & AOP Data Cuts", href: "/data-cuts", icon: "🧮", section: "SALES" },
  { id: "sales-team-mis", label: "Sales Team MIS", href: "/sales-team-mis", icon: "🧑‍💼", section: "SALES" },
  { id: "sales-team-aop", label: "Sales Team AOP", href: "/sales-team-aop", icon: "🎯", section: "SALES" },
  { id: "branch-performance", label: "Branch Performance", href: "/branch-performance", icon: "🏢", section: "SALES" },
  { id: "industry-performance", label: "Industry Performance", href: "/industry-performance", icon: "🏭", section: "SALES" },
  { id: "sales-map", label: "Sales Map (India)", href: "/sales-map", icon: "🗺️", section: "SALES" },

  // 5 · AOP (Annual Operating Plan) — grouped by the four phases of the cycle.
  //   The section header already says "AOP", so item labels drop the prefix.
  { id: "aop-build", label: "Build", icon: "🏗️", section: "AOP", heading: true },
  { id: "aop-builder", label: "Builder & Budget", href: "/aop-builder", section: "AOP", sub: true },
  { id: "aop-costs", label: "Cost Planner (Finance)", href: "/aop-costs", section: "AOP", sub: true },
  { id: "allocation-rules", label: "Allocation Rules", href: "/allocation-rules", section: "AOP", sub: true },

  { id: "aop-approve", label: "Review & Approve", icon: "✅", section: "AOP", heading: true },
  { id: "aop-approvals", label: "Approvals", href: "/aop-approvals", section: "AOP", sub: true },
  { id: "aop-board", label: "Board Review", href: "/aop-board", section: "AOP", sub: true },
  { id: "aop-comparison", label: "Comparison", href: "/aop-comparison", section: "AOP", sub: true },

  { id: "aop-fin", label: "Financials", icon: "📁", section: "AOP", heading: true },
  { id: "mgmt-pl-mom", label: "Management P&L (MOM)", href: "/management-pl-mom", section: "AOP", sub: true },
  { id: "aop-management-pl", label: "Management P&L (Yearly)", href: "/aop-management-pl", section: "AOP", sub: true },
  { id: "aop-pl", label: "P&L (Statutory)", href: "/aop-pl", section: "AOP", sub: true },
  { id: "aop-bs", label: "Balance Sheet", href: "/aop-bs", section: "AOP", sub: true },
  { id: "aop-cfs", label: "Cash Flow", href: "/aop-cfs", section: "AOP", sub: true },

  { id: "aop-present", label: "Present", icon: "🎤", section: "AOP", heading: true },
  { id: "aop-playbook", label: "Playbook", href: "/aop-playbook", section: "AOP", sub: true },
  { id: "aop-presentation", label: "Presentation", href: "/aop-presentation", section: "AOP", sub: true },
  { id: "aop-board-pack", label: "Board Deck (PPT)", href: "/aop-board-pack", section: "AOP", sub: true },

  // 6 · Finance Desk
  { id: "cost-control", label: "Cost Control", href: "/cost-control", icon: "🎚️", section: "FINANCE DESK" },
  { id: "ledger-upload", label: "Ledger Upload", href: "/ledger-upload", icon: "⬆️", section: "FINANCE DESK" },
  { id: "admin-expenses", label: "Admin Expenses", href: "/admin-expenses", icon: "🏢", section: "FINANCE DESK" },
  { id: "salary-costs", label: "Salary Cost", href: "/salary-costs", icon: "👥", section: "FINANCE DESK" },
  { id: "adjustments", label: "Adjustment Sheet", href: "/adjustments", icon: "⚖️", section: "FINANCE DESK" },
  { id: "controls", label: "Control Alerts", href: "/controls", icon: "🛡️", section: "FINANCE DESK" },

  // 7 · Admin
  { id: "users", label: "User Roles", href: "/users", icon: "👤", section: "ADMIN" },
  { id: "business-units", label: "Business Vertical", href: "/business-units", icon: "🏢", section: "ADMIN" },
  { id: "audit", label: "Audit Trail", href: "/audit", icon: "📜", section: "ADMIN" },
  { id: "settings", label: "Settings", href: "/settings", icon: "⚙️", section: "ADMIN" },
];

// Business Heads only see pages fully scoped to THEIR vertical — no company
// or other-vertical numbers anywhere. Pages are re-enabled here as each is
// scoped; everything in Ledger, Intelligence and Admin stays hidden.
const BH_ALLOWED = new Set([
  "/dashboard",
  "/pl",
  "/mom",
  "/vertical",
  "/clients",
  "/client-movement",
  "/budget-aop",
  "/aop-builder",
  "/le-forecast",
  "/renewal-radar",
]);

export default function Sidebar({ userName, userRole }: { userName: string; userRole: string }) {
  const pathname = usePathname();
  const isBH = (userRole || "").toLowerCase() === "bh";
  const nav = isBH ? NAV.filter((n) => n.href != null && BH_ALLOWED.has(n.href)) : NAV;
  const now = new Date();
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const fyLabel = `FY ${fyStart}-${String(fyStart + 1).slice(2)}`;
  const initials = (userName || "U")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  let lastSection = "";
  return (
    <aside className="fm-sidebar fixed left-0 top-0 bottom-0 w-[256px] flex flex-col z-[100]">
      {/* Logo */}
      <div className="px-5 py-4 border-b border-white/[0.06]">
        <Image
          src="/edme-logo.png"
          alt="Edme Insurance Brokers"
          width={160}
          height={40}
          priority
          style={{ filter: "brightness(0) invert(1)", opacity: 0.93, height: "32px", width: "auto" }}
        />
        <div className="mt-2 text-[14px] font-serif font-bold text-white tracking-tight leading-none">
          FINMIND <span style={{ color: "#ED1B2F" }}>AI</span>
        </div>
        <div className="text-[9px] tracking-[2px] uppercase text-white/30 mt-1">
          Edme Platform MIS · v1.0
        </div>
      </div>

      {/* User block */}
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-edred to-edred-600 flex items-center justify-center text-[12px] font-bold text-white flex-shrink-0">
          {initials}
        </div>
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold text-white truncate">{userName || "User"}</div>
          <div className="text-[9.5px] text-white/40 bg-card/10 px-1.5 py-0.5 rounded inline-block mt-0.5 uppercase tracking-wider">
            {userRole || "Member"}
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2">
        {nav.map((item) => {
          const active = !!item.href && (pathname === item.href || pathname.startsWith(item.href + "/"));
          const showSection = item.section !== lastSection;
          if (showSection) lastSection = item.section;
          return (
            <div key={item.id}>
              {showSection && (
                <div className="mt-3 mb-1 mx-3 px-1 pt-2.5 pb-2 border-t border-white/[0.08] flex items-center gap-2">
                  <span className="w-1 h-3.5 rounded-full bg-edgreen" />
                  <span className="text-[12px] tracking-[2.5px] uppercase text-white/90 font-extrabold">{item.section}</span>
                </div>
              )}
              {item.heading ? (
                <div className="flex items-center gap-2 px-4 pt-2 pb-0.5 mx-2 text-[11px] font-bold text-white/70">
                  <span className="w-4 text-center text-[13px]">{item.icon}</span>
                  <span>{item.label}</span>
                </div>
              ) : (
                <Link
                  href={item.href!}
                  className={cn(
                    "fm-sb-item flex items-center gap-2.5 py-2 mx-2 rounded-lg text-[12.5px] font-medium",
                    item.sub ? "pl-10 pr-4 text-[12px]" : "px-4",
                    active ? "active" : "text-white/55"
                  )}
                >
                  {item.sub ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-card/30 flex-shrink-0" />
                  ) : (
                    <span className="w-4 text-center text-[14px]">{item.icon}</span>
                  )}
                  <span>{item.label}</span>
                </Link>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer status */}
      <div className="p-3 border-t border-white/[0.06]">
        <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-edgreen/30 bg-edgreen/10">
          <span className="w-1.5 h-1.5 rounded-full bg-edgreen animate-blink" />
          <span className="text-[10.5px] text-white/50">Books: Open · {fyLabel}</span>
        </div>
      </div>
    </aside>
  );
}
