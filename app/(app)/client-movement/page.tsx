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
import { CLIENT_STATE, loadClients, type ClientRow, type ClientState } from "@/lib/clients";

export const dynamic = "force-dynamic";

const L = (v: number | string) => <Money v={v} />;

export default async function ClientMovementPage() {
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
  const role = (membership.role || "").toLowerCase();

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }

  const CUR = fyFor(0), PRIOR = fyFor(-1);
  const rows = await loadClients(supabase, orgId, scopeBuId ?? undefined);
  const of = (s: ClientState) => rows.filter((r) => r.state === s), sum = (list: ClientRow[], f: (r: ClientRow) => number) => list.reduce((t, r) => t + f(r), 0);
  const fresh = of("new"), cross = of("cross"), lost = of("lost").sort((a, b) => b.last - a.last), due = of("due").sort((a, b) => a.due!.localeCompare(b.due!));
  const added = [...fresh, ...cross].sort((a, b) => b.gained - a.gained), open = [...lost, ...due];
  const gained = sum(added, (r) => r.gained), gone = sum(lost, (r) => r.last), waiting = sum(due, (r) => r.last), net = gained - gone, history = rows.some((r) => r.last > 0);

  return (
    <>
      <PageHeader
        title="Client Acquisition & Attrition"
        subtitle={`${scopeBuId ? "Clients of your vertical" : "Clients of all verticals"} gained, cross-sold and lost in ${CUR}, and renewals still due`}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label="New clients" value={`${fresh.length}`} sub={<>{cross.length} existing {cross.length === 1 ? "client" : "clients"} added a product · {L(gained)}</>} tone="green" />
        <Stat label="Lost clients" value={`${lost.length}`} sub={<>{L(gone)} brokerage last year</>} tone="red" />
        <Stat label="Renewals still due" value={`${due.length}`} sub={<>{L(waiting)} brokerage last year</>} tone="purple" />
        <Stat label="Net brokerage" value={<Money v={net} plus />} sub="gained this year less lost" tone={net >= 0 ? "green" : "red"} />
      </div>

      <Card className="mb-4">
        <CardHeader title="New Clients and Cross-sell" tag={{ label: <>{added.length} {added.length === 1 ? "client" : "clients"} · {L(gained)}</>, tone: "green" }} />
        <CardBody className="overflow-x-auto p-0">
          <table className="fm-table" style={{ minWidth: scopeBuId ? 680 : 900 }}>
            <thead>
              <tr>
                <th>Client</th>
                {!scopeBuId && <th>Vertical</th>}
                <th>New Products</th>
                <th>Status</th>
                <th className="r">Premium {CUR}</th>
                <th className="r">Brokerage Gained</th>
              </tr>
            </thead>
            <tbody>
              {added.map((r) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.name}</td>
                  {!scopeBuId && <td className="text-ink-muted text-[11.5px]">{r.vertical}</td>}
                  <td className="text-[11.5px] text-ink-muted">{r.added.join(", ") || "—"}</td>
                  <td><span className={`pill ${CLIENT_STATE[r.state].pill}`}>{CLIENT_STATE[r.state].label}</span></td>
                  <td className="r">{r.premium > 0 ? L(r.premium) : "—"}</td>
                  <td className="r font-semibold text-edgreen">{L(r.gained)}</td>
                </tr>
              ))}
              {added.length === 0 && <tr><td colSpan={scopeBuId ? 5 : 6} className="text-center text-ink-subtle py-6">No new clients recorded this year.</td></tr>}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Lost Clients and Renewals Still Due" tag={{ label: `${lost.length} lost · ${due.length} due`, tone: "gold" }} />
        <CardBody className="overflow-x-auto p-0">
          <table className="fm-table" style={{ minWidth: scopeBuId ? 560 : 780 }}>
            <thead>
              <tr>
                <th>Client</th>
                {!scopeBuId && <th>Vertical</th>}
                <th className="r">Brokerage {PRIOR}</th>
                <th>Policy Ends</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {open.map((r) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.name}</td>
                  {!scopeBuId && <td className="text-ink-muted text-[11.5px]">{r.vertical}</td>}
                  <td className="r">{r.last > 0 ? L(r.last) : "—"}</td>
                  <td className="whitespace-nowrap text-ink-muted">{r.due ? dayLabel(r.due) : "Expired"}</td>
                  <td><span className={`pill ${CLIENT_STATE[r.state].pill}`}>{CLIENT_STATE[r.state].label}</span></td>
                </tr>
              ))}
              {open.length === 0 && <tr><td colSpan={scopeBuId ? 4 : 5} className="text-center text-ink-subtle py-6">{history ? "All clients from last year have placed business this year." : `The policy list has no policies of ${PRIOR} yet.`}</td></tr>}
            </tbody>
          </table>
        </CardBody>
      </Card>
      <p className="mt-2 text-[11.5px] text-ink-muted">Brokerage as in the policy list, by the date each policy starts. A client without a policy this year counts as lost once the last policy has expired and has not been renewed.</p>

      <div className="mt-4">
        <AIInsightsCard
          page="client-movement"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            scope: scopeBuId ? "single vertical" : "company-wide",
            year: CUR,
            new_clients: fresh.length,
            cross_sell_clients: cross.length,
            lost_clients: lost.length,
            renewals_due_clients: due.length,
            new_brokerage_lakh: +(gained / 1e5).toFixed(1),
            lost_brokerage_lakh: +(gone / 1e5).toFixed(1),
            net_brokerage_lakh: +(net / 1e5).toFixed(1),
          }}
        />
      </div>
    </>
  );
}
