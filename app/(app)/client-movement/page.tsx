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
import { fetchAll } from "@/lib/supabase/fetch-all";

export const dynamic = "force-dynamic";

const CUR = fyFor(0);
const PRIOR = fyFor(-1);
const L = (v: number | string) => <Money v={v} />;

export default async function ClientMovementPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: membership } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = (membership.role || "").toLowerCase();

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }

  const clients = await fetchAll<any>((a, b) => {
    let q = supabase.from("clients").select("id, name, business_unit_id, business_units(code, name)").eq("org_id", orgId);
    if (scopeBuId) q = q.eq("business_unit_id", scopeBuId);
    return q.order("name").order("id").range(a, b);
  });

  const policies = await fetchAll<any>((a, b) => {
    let q = supabase.from("policies").select("id, client_id, fiscal_year, basis, brokerage_amt, premium, product_lines(code)").eq("org_id", orgId);
    if (scopeBuId) q = q.eq("business_unit_id", scopeBuId);
    return q.order("id").range(a, b);
  });

  type Agg = { cur: number; prior: number; curPrem: number; newBrok: number; newProducts: Set<string>; allProducts: Set<string> };
  const byClient = new Map<string, Agg>();
  (policies ?? []).forEach((p: any) => {
    const a = byClient.get(p.client_id) ?? { cur: 0, prior: 0, curPrem: 0, newBrok: 0, newProducts: new Set(), allProducts: new Set() };
    if (p.fiscal_year === CUR) {
      a.cur += Number(p.brokerage_amt);
      a.curPrem += Number(p.premium);
      if (p.basis === "new") a.newBrok += Number(p.brokerage_amt);
      if (p.product_lines?.code) {
        a.allProducts.add(p.product_lines.code);
        if (p.basis === "new") a.newProducts.add(p.product_lines.code);
      }
    } else if (p.fiscal_year === PRIOR) {
      a.prior += Number(p.brokerage_amt);
    }
    byClient.set(p.client_id, a);
  });

  type Row = { id: string; name: string; bu: string; products: string; cur: number; prior: number; curPrem: number };
  const added: Row[] = [];
  const lost: Row[] = [];
  (clients ?? []).forEach((c: any) => {
    const a = byClient.get(c.id) ?? { cur: 0, prior: 0, curPrem: 0, newBrok: 0, newProducts: new Set(), allProducts: new Set() };
    const bu = c.business_units ? `${c.business_units.code} · ${c.business_units.name}` : "—";
    if (a.cur > 0 && a.prior === 0) {
      added.push({ id: c.id, name: c.name, bu, products: [...a.allProducts].join(", ") || "—", cur: a.cur, prior: 0, curPrem: a.curPrem });
    } else if (a.cur === 0 && a.prior > 0) {
      lost.push({ id: c.id, name: c.name, bu, products: "—", cur: 0, prior: a.prior, curPrem: 0 });
    } else if (a.newProducts.size > 0) {
      // Existing client that added a NEW product line = new business within a retained client
      added.push({ id: c.id, name: c.name, bu, products: [...a.newProducts].join(", "), cur: a.newBrok, prior: a.prior, curPrem: a.curPrem });
    }
  });

  const addedBrok = added.reduce((s, r) => s + r.cur, 0);
  const lostBrok = lost.reduce((s, r) => s + r.prior, 0);
  const net = addedBrok - lostBrok;
  const newClients = added.filter((r) => r.prior === 0).length; // the rest are existing clients who bought a new product

  return (
    <>
      <PageHeader
        title="Client Acquisition & Attrition"
        subtitle={
          scopeBuId
            ? "Clients acquired, cross-sold and lapsed this year"
            : "Clients acquired and lapsed across all verticals"
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label="New clients" value={`${newClients}`} sub={<>{added.length - newClients} existing clients added a product · {L(addedBrok)}</>} tone="green" />
        <Stat label="Not yet renewed this year" value={`${lost.length}`} sub={L(lostBrok)} tone="red" />
        <Stat label="Net Clients" value={`${newClients >= lost.length ? "+" : ""}${newClients - lost.length}`} tone="navy" />
        <Stat label="Net Brokerage" value={<Money v={net} plus />} tone={net >= 0 ? "green" : "red"} />
      </div>

      <Card className="mb-4">
        <CardHeader title="New Clients & Cross-sell" tag={{ label: <>{added.length} clients · {L(addedBrok)}</>, tone: "green" }} />
        <CardBody className="p-0">
          <table className="fm-table">
            <thead>
              <tr>
                <th>Client</th>
                {!scopeBuId && <th>Business Head</th>}
                <th>New Product(s)</th>
                <th className="r">Premium</th>
                <th className="r">Brokerage {CUR}</th>
              </tr>
            </thead>
            <tbody>
              {added.map((r) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.name}</td>
                  {!scopeBuId && <td className="text-ink-muted text-[11.5px]">{r.bu}</td>}
                  <td className="text-[11.5px] text-ink-muted">{r.products}</td>
                  <td className="r">{r.curPrem > 0 ? L(r.curPrem) : "—"}</td>
                  <td className="r font-semibold text-edgreen">{L(r.cur)}</td>
                </tr>
              ))}
              {added.length === 0 && <tr><td colSpan={scopeBuId ? 4 : 5} className="text-center text-ink-subtle py-6">No new clients recorded this year.</td></tr>}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Clients with business last year and none to date this year" tag={{ label: <>{lost.length} clients · {L(lostBrok)}</>, tone: "red" }} />
        <CardBody className="p-0">
          <table className="fm-table">
            <thead>
              <tr>
                <th>Client</th>
                {!scopeBuId && <th>Business Head</th>}
                <th className="r">Brokerage {PRIOR}</th>
                <th className="r">Brokerage {CUR}</th>
              </tr>
            </thead>
            <tbody>
              {lost.map((r) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.name}</td>
                  {!scopeBuId && <td className="text-ink-muted text-[11.5px]">{r.bu}</td>}
                  <td className="r text-ink-subtle">{L(r.prior)}</td>
                  <td className="r font-semibold text-edred">{L(0)}</td>
                </tr>
              ))}
              {lost.length === 0 && <tr><td colSpan={scopeBuId ? 3 : 4} className="text-center text-ink-subtle py-6">All clients from last year have placed business this year.</td></tr>}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <div className="mt-4">
        <AIInsightsCard
          page="client-movement"
          density="wide"
          title="FINMIND Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            scope: scopeBuId ? "single vertical" : "company-wide",
            new_clients: added.length,
            lost_clients: lost.length,
            new_brokerage_lakh: +(addedBrok / 1e5).toFixed(1),
            lost_brokerage_lakh: +(lostBrok / 1e5).toFixed(1),
            net_brokerage_lakh: +(net / 1e5).toFixed(1),
          }}
        />
      </div>
    </>
  );
}

