/** What the assistant's own answers (lib/ai/answers.ts) are worked out from, for whoever is signed in. Of a Business Head
 *  and a Managing Director nothing but their own verticals is read. Server side. */
import type { Facts } from "@/lib/ai/answers";
import { CURRENCIES, UNIT_DIVISOR, type Unit } from "@/lib/amounts";
import { loadYear } from "@/lib/dashboard-year";
import { fyFor } from "@/lib/dept-costs/model";
import { istDate } from "@/lib/dept-costs/timeline";
import { HOME, navFor } from "@/lib/nav";
import { myVerticals } from "@/lib/own-vertical";
import { loadRenewals } from "@/lib/path-to-aop";
import { loadBuilder } from "@/lib/pl/group-load";
import { loadBook } from "@/lib/policy-book";
import { unitLabel } from "@/lib/scope";
import { createClient } from "@/lib/supabase/server";

const FINANCE = ["owner", "cfo", "finance"];
/** What only Finance, the CFO and the Owner do on a page that others may open too. */
const FINANCE_ONLY: Record<string, RegExp> = { "/renewal-radar": /\b(import|upload)\b/g, "/department-costs": /\bapprov\w+/g };

/** The figures, or in words why there are none. `currency`, `unit`: as chosen in the header. */
export async function loadFacts({ currency, unit }: { currency?: unknown; unit?: unknown }): Promise<Facts | string> {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  const { data: member, error } = (await supabase.from("org_members").select("org_id, role, organizations(name)").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as { data: any; error: any };
  if (error || !member) throw error ?? new Error("no member");
  const orgId = member.org_id as string, role = String(member.role ?? "").toLowerCase(), mine = role === "bh" ? await myVerticals(supabase, orgId, user!.id) : null;
  if (mine && !mine.ids.length) return mine.md ? "The books of your verticals are not open to you yet, so there are no figures to answer from. The plans of your directors are on the page Managing Director P&L." : "No vertical is assigned to you yet, so there are no figures to answer from. The CFO or the Admin can assign one.";

  const april = Number(fyFor(0).slice(3, 7));
  const [year, { structure, cost, aop, impact }, book, due] = await Promise.all([
    loadYear(supabase, orgId, mine?.only),
    loadBuilder(supabase, orgId, mine),
    loadBook(supabase, orgId, mine?.only),
    loadRenewals(supabase, orgId, { from: `${april}-04-01`, to: `${april + 1}-06-30` }, mine?.only),
  ]);
  return {
    whose: !mine ? member.organizations?.name ?? "the company" : mine.one ? unitLabel(mine.units[0]) : "your verticals", full: !mine,
    // One vertical has no structure.
    structure: structure ?? { verticals: (mine?.units ?? []).map((u) => ({ ...u, company_id: null, branches: [] })), groupings: [], only: mine?.md ?? mine?.units[0]?.name },
    year, cost, aop, impact, renewals: due.renewals, book: book.rows, today: istDate(),
    currency: CURRENCIES[String(currency)] ?? CURRENCIES.INR, unit: String(unit) in UNIT_DIVISOR ? (unit as Unit) : "lakhs",
    pages: [{ ...HOME, section: "Overview" }, ...navFor(role, { isMd: !!mine?.md, noPlan: !!mine?.md && !mine.own, structure: !mine || mine.ids.length > 1 }).flatMap((s) => s.items.flatMap((i) => i.pages.map((p) => ({ href: p.href, label: p.label, kw: FINANCE.includes(role) ? p.kw : p.kw?.replace(FINANCE_ONLY[p.href] ?? "", ""), section: s.label }))))],
  };
}
