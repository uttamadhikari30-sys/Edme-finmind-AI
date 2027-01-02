import {
  BadgeIndianRupee, BookOpen, Building2, Calculator, ChartLine, CircleCheck, FileText, FolderOpen, Hammer, History, LayoutDashboard, Landmark,
  Lightbulb, Link2, Map, Presentation, Radar, Receipt, Rocket, Scale, ScrollText, Settings, ShieldCheck, SlidersHorizontal, Target, TrendingUp,
  Trophy, Upload, User, Users, Workflow, type LucideIcon,
} from "lucide-react";

/** One icon per menu section and item, by the ids in lib/nav.ts. */
const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  intelligence: Lightbulb, mis: ChartLine, aop: Target, analytics: TrendingUp, finance: SlidersHorizontal, admin: Settings,
  "market-opportunity": Rocket, "insurance-market": Landmark,
  pl: FileText, "le-forecast": TrendingUp, reconciliation: Link2, "mis-deck": Presentation,
  "aop-build": Hammer, "aop-approve": CircleCheck, "aop-fin": FolderOpen, "aop-present": Presentation,
  "data-cuts": Calculator, "sales-map": Map, performance: Trophy, "sales-teams": Users, variance: Scale, targets: BadgeIndianRupee, "renewal-radar": Radar,
  "rule-engine": Workflow, "cost-control": SlidersHorizontal, "department-costs": Receipt, "payroll-cost": ScrollText, ledger: Upload, controls: ShieldCheck,
  users: User, "business-units": Building2, audit: History, settings: Settings,
};

export default function NavIcon({ id, className }: { id: string; className?: string }) {
  const Icon = ICONS[id] ?? BookOpen;
  return <Icon aria-hidden className={className} strokeWidth={1.9} />;
}
