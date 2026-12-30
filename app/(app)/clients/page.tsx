import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Money from "@/components/ui/money";
import Stat from "@/components/ui/stat";
import { ownVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import { fyFor } from "@/lib/dept-costs/model";
import { dayLabel } from "@/lib/dept-costs/timeline";
import { CLIENT_STATE, loadClients, type ClientState } from "@/lib/clients";

export const dynamic = "force-dynamic";

const L = (v: number | string) => <Money v={v} />;

export default async function ClientsPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = membership.role;

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }

  const CUR = fyFor(0), PRIOR = fyFor(-1);
  const rows = await loadClients(supabase, orgId, scopeBuId ?? undefined);
  const count = (s: ClientState) => rows.filter((r) => r.state === s).length;
  const brokerage = rows.reduce((t, r) => t + r.brokerage, 0), history = rows.some((r) => r.last > 0);

  return (
    <>
      <PageHeader
        title="Clients"
        subtitle={`${scopeBuId ? "Clients of your vertical" : "Clients of all verticals"}: business of ${CUR} to date beside ${PRIOR}, and where each renewal stands`}
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        <Stat label="Clients" value={`${rows.length}`} sub={`${rows.filter((r) => r.products.length > 0 || r.brokerage > 0).length} with business this year`} tone="navy" />
        <Stat label="New this year" value={`${count("new")}`} tone="green" />
        <Stat label="Cross-sell" value={`${count("cross")}`} sub="added a product this year" tone="gold" />
        <Stat label="Renewal due" value={`${count("due")}`} sub="no policy yet this year" tone="purple" />
        <Stat label="Lost" value={`${count("lost")}`} sub="expired without a renewal" tone="red" />
      </div>

      <Card>
        <CardHeader title="Client Register" tag={{ label: <>{L(brokerage)} brokerage</>, tone: "green" }} />
        <CardBody className="overflow-x-auto p-0">
          <table className="fm-table" style={{ minWidth: scopeBuId ? 760 : 980 }}>
            <thead>
              <tr>
                <th>Client</th>
                {!scopeBuId && <th>Vertical</th>}
                <th>Products</th>
                <th className="r">Premium {CUR}</th>
                <th className="r">Brokerage {CUR}</th>
                <th className="r">Brokerage {PRIOR}</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.name}</td>
                  {!scopeBuId && <td className="text-ink-muted text-[11.5px]">{r.vertical}</td>}
                  <td className="text-[11.5px] text-ink-muted">{r.products.join(", ") || "—"}</td>
                  <td className="r">{r.premium > 0 ? L(r.premium) : "—"}</td>
                  <td className="r font-semibold">{r.brokerage > 0 ? L(r.brokerage) : "—"}</td>
                  <td className="r text-ink-subtle">{r.last > 0 ? L(r.last) : "—"}</td>
                  <td>
                    <span className={`pill ${CLIENT_STATE[r.state].pill}`}>{CLIENT_STATE[r.state].label}</span>
                    {r.due && <span className="mt-0.5 block whitespace-nowrap text-[11px] text-ink-subtle">expires {dayLabel(r.due)}</span>}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={scopeBuId ? 6 : 7} className="text-center text-ink-subtle py-6">
                    No clients recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardBody>
      </Card>
      <p className="mt-2 text-[11.5px] text-ink-muted">
        Premium and brokerage as in the policy list, by the date each policy starts. A client without a policy this year counts as lost once the last policy has expired and has not been renewed.
        {!history && ` The policy list has no policies of ${PRIOR} yet, so new and lost clients cannot be fully told apart.`}
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="clients"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            scope: scopeBuId ? "single vertical" : "company-wide",
            year: CUR,
            total_clients: rows.length,
            new_clients: count("new"),
            cross_sell_clients: count("cross"),
            renewals_due_clients: count("due"),
            lost_clients: count("lost"),
            total_brokerage_lakh: +(brokerage / 1e5).toFixed(1),
          }}
        />
      </div>
    </>
  );
}
