"use client";

import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import Stat from "@/components/ui/stat";
import { tell } from "@/lib/ui/ask";
import { monthsInWords } from "@/lib/month-list";

type Account = {
  id: string;
  account_code: string;
  account_name: string;
  account_type: string;
  cost_category: string | null;
  is_active: boolean;
  /** Posted to the ledger this year to date. */
  spend: number;
};
type Rule = {
  id: string;
  name: string;
  source_account: string | null;
  method: "direct" | "percent" | "headcount" | "revenue";
  is_active: boolean;
  priority: number;
};
type Target = { id: string; rule_id: string; business_unit_id: string; weight: number };
type BU = { id: string; code: string; name: string };
const METHOD: Record<Rule["method"], string> = { direct: "One vertical", percent: "Fixed percentages", headcount: "Head count", revenue: "Revenue" };

const CATEGORY_LABEL: Record<string, string> = {
  direct_revenue: "Direct Revenue",
  direct_cost: "Direct Cost (Sales)",
  admin_overhead: "Admin Overhead",
  salary_mid_office: "Salary — Mid Office",
  salary_support: "Salary — Support Function",
  capex: "Capex / Depreciation",
  finance_cost: "Finance Cost",
  tax: "Tax",
  other: "Other",
};

const CATEGORY_TONE: Record<string, "navy" | "green" | "red" | "gold" | "purple"> = {
  direct_revenue: "green",
  direct_cost: "red",
  admin_overhead: "gold",
  salary_mid_office: "navy",
  salary_support: "purple",
  capex: "gold",
  finance_cost: "red",
  tax: "red",
  other: "navy",
};

export default function CostListingClient({
  title,
  subtitle,
  period,
  waiting,
  role,
  filterCategories,
  accounts,
  bus,
  rules,
  targets,
  revenue,
  headCount,
}: {
  title: string;
  subtitle: string;
  /** The months covered, such as "Apr 2026 to Nov 2026". */
  period: string;
  /** Months that have ended and are not posted yet. */
  waiting: string[];
  role: string;
  filterCategories: string[];
  /** The expense accounts of these categories. */
  accounts: Account[];
  bus: BU[];
  rules: Rule[];
  targets: Target[];
  /** Per vertical: revenue of the same months, and the head count entered under Allocation Rules. */
  revenue: Record<string, number>;
  headCount: Record<string, number>;
}) {
  const router = useRouter();
  const supabase = createClient();
  const currency = useCurrency();
  const canEdit = ["owner", "cfo", "finance"].includes(role);

  const total = accounts.reduce((s, a) => s + a.spend, 0);

  // For each account, find a matching allocation rule
  function ruleFor(accountId: string): Rule | undefined {
    return rules.find((r) => r.source_account === accountId)
      ?? rules.find((r) => !r.source_account); // fallback: any rule that applies to "all"
  }

  // Distribute an amount across verticals the way the rule says. Head count and revenue
  // follow each vertical's own figure, over the verticals the rule names or over all of them.
  function distribute(amount: number, rule: Rule | undefined): Record<string, number> {
    if (!rule) return {};
    const named = targets.filter((t) => t.rule_id === rule.id);
    if (rule.method === "percent") return Object.fromEntries(named.map((t) => [t.business_unit_id, amount * (Number(t.weight) / 100)]));
    if (rule.method === "direct") {
      const one = [...named].sort((a, b) => Number(b.weight) - Number(a.weight))[0];
      return one ? { [one.business_unit_id]: amount } : {};
    }
    const by = rule.method === "headcount" ? headCount : revenue, ids = named.length ? named.map((t) => t.business_unit_id) : bus.map((b) => b.id);
    const sum = ids.reduce((t, id) => t + Math.max(0, by[id] ?? 0), 0);
    return sum > 0 ? Object.fromEntries(ids.filter((id) => by[id] > 0).map((id) => [id, (amount * by[id]) / sum])) : {};
  }

  async function setCategory(accountId: string, newCat: string) {
    const { data, error } = await supabase.from("chart_of_accounts").update({ cost_category: newCat }).eq("id", accountId).select("id");
    if (error || !data?.length) await tell("The category was not changed", error ? "Please try again in a moment." : "Your access does not allow changes to the chart of accounts.");
    router.refresh();
  }

  // Pre-compute allocation per vertical for the entire group
  const allocationByBu = new Map<string, number>();
  accounts.forEach((a) => {
    if (a.spend === 0) return;
    const rule = ruleFor(a.id);
    const dist = distribute(a.spend, rule);
    Object.entries(dist).forEach(([buId, amt]) => {
      allocationByBu.set(buId, (allocationByBu.get(buId) ?? 0) + amt);
    });
  });
  const shared = [...allocationByBu.values()].reduce((t, v) => t + v, 0);
  const noHeadCount = accounts.some((a) => a.spend !== 0 && ruleFor(a.id)?.method === "headcount") && !Object.values(headCount).some((v) => v > 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <Stat label={`${title} Total`} value={formatCurrencyLakhs(total, currency)} tone="navy" sub={`${period}${waiting.length ? `. ${monthsInWords(waiting)} not posted yet` : ""}`} />
        <Stat
          label="Accounts in scope"
          value={accounts.length}
          tone="gold"
          sub={`${filterCategories.map((c) => CATEGORY_LABEL[c]).join(" · ")}`}
        />
        <Stat
          label="MIS Allocation Rules"
          value={rules.length}
          tone="purple"
          sub={rules.length === 0 ? "No rules configured" : "Active"}
        />
      </div>

      <Card>
        <CardHeader
          title={`${title} by account`}
          tag={{ label: `${accounts.length} accounts`, tone: "navy" }}
        />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Account</th>
                  <th>Category</th>
                  <th>Allocation Rule</th>
                  <th className="r">Year to date<br /><span className="font-normal normal-case">{period}</span></th>
                  <th>Distribution Preview</th>
                </tr>
              </thead>
              <tbody>
                {accounts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-ink-subtle text-sm">
                      No accounts are classified in this category. Assign a category to an expense account in{" "}
                      <a href="/chart-of-accounts" className="text-navy font-semibold hover:underline">
                        Chart of Accounts
                      </a>.
                    </td>
                  </tr>
                ) : (
                  accounts.map((a) => {
                    const spend = a.spend;
                    const rule = ruleFor(a.id);
                    const dist = distribute(spend, rule);
                    const cat = a.cost_category ?? "other";
                    return (
                      <tr key={a.id}>
                        <td className="font-mono text-[11px] text-ink-subtle">{a.account_code}</td>
                        <td className="font-semibold">{a.account_name}</td>
                        <td>
                          {canEdit ? (
                            <select
                              value={cat}
                              onChange={(e) => setCategory(a.id, e.target.value)}
                              className="rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[11.5px] focus:border-navy outline-none"
                            >
                              {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                                <option key={k} value={k}>{v}</option>
                              ))}
                            </select>
                          ) : (
                            <span className={`pill pill-${CATEGORY_TONE[cat] ?? "navy"}`}>
                              {CATEGORY_LABEL[cat] ?? cat}
                            </span>
                          )}
                        </td>
                        <td className="text-[11.5px]">
                          {rule ? (
                            <span>
                              <span className="font-semibold text-navy">{rule.name}</span>{" "}
                              <span className="pill pill-gold">{METHOD[rule.method]}</span>
                            </span>
                          ) : (
                            <span className="text-ink-subtle">
                              No rule.{" "}
                              <a href="/allocation-rules" className="text-navy font-semibold hover:underline">
                                Create
                              </a>
                            </span>
                          )}
                        </td>
                        <td className="r font-mono font-bold text-edred">
                          {spend !== 0 ? formatCurrencyLakhs(spend, currency) : "—"}
                        </td>
                        <td className="text-[11px] text-ink-muted">
                          {Object.keys(dist).length === 0 ? (
                            <span className="text-ink-subtle">—</span>
                          ) : (
                            Object.entries(dist)
                              .map(([buId, amt]) => `${bus.find((b) => b.id === buId)?.code ?? "Closed vertical"}: ${formatCurrencyLakhs(amt, currency)}`)
                              .join(" · ")
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      {allocationByBu.size > 0 && (
        <Card>
          <CardHeader title="Vertical-level allocation summary" tag={{ label: "After rules applied", tone: "green" }} />
          <CardBody className="p-0">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Vertical</th>
                  <th className="r">Allocated cost</th>
                  <th className="r">Share %</th>
                </tr>
              </thead>
              <tbody>
                {[...allocationByBu.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([buId, amt]) => {
                    const bu = bus.find((b) => b.id === buId);
                    const share = total > 0 ? (amt / total) * 100 : 0;
                    return (
                      <tr key={buId}>
                        <td>
                          <span className="font-mono font-bold text-navy">{bu?.code ?? "—"}</span>
                        </td>
                        <td className="font-semibold">{bu?.name ?? "Closed vertical"}</td>
                        <td className="r font-mono font-bold text-navy">{formatCurrencyLakhs(amt, currency)}</td>
                        <td className="r font-mono text-ink-muted">{share.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                {Math.abs(total - shared) >= 1 && (
                  <tr>
                    <td>—</td>
                    <td className="font-semibold">Not covered by a rule</td>
                    <td className="r font-mono font-bold text-navy">{formatCurrencyLakhs(total - shared, currency)}</td>
                    <td className="r font-mono text-ink-muted">{total > 0 ? (((total - shared) / total) * 100).toFixed(1) : "0.0"}%</td>
                  </tr>
                )}
                <tr className="bg-navy/[0.08] font-bold">
                  <td /><td>Total</td>
                  <td className="r font-mono text-navy">{formatCurrencyLakhs(total, currency)}</td>
                  <td className="r font-mono">100.0%</td>
                </tr>
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <div className="text-[11px] text-ink-subtle px-2">
        {noHeadCount && <>A rule shares cost by head count, but no head count has been entered for this year. Enter it under <a href="/allocation-rules" className="text-navy font-semibold hover:underline">Allocation Rules</a>. </>}
        {subtitle}. Allocations use the live <a href="/allocation-rules" className="text-navy font-semibold hover:underline">MIS Allocation Rules</a>. Amend the rules to change the distribution across verticals.
      </div>
    </div>
  );
}

