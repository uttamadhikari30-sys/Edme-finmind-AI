"use client";

import { ask, tell } from "@/lib/ui/ask";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import Stat from "@/components/ui/stat";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";
import { startMonth } from "@/lib/month-list";
import { dbMessage } from "@/lib/supabase/message";
import Link from "next/link";

type Account = { id: string; account_code: string; account_name: string; account_type: string };
type Period = { id: string; period_label: string; start_date: string; end_date: string; status: string };
type BU = { id: string; code: string; name: string };
type Adj = {
  id: string;
  period_id: string;
  account_id: string;
  business_unit_id: string | null;
  adjustment_type: string;
  description: string;
  reason: string | null;
  amount: number;
  is_increase: boolean;
  status: string;
  created_at: string;
  chart_of_accounts: { account_code: string; account_name: string; account_type: string } | null;
  fiscal_periods: { period_label: string } | null;
  business_units: { code: string } | null;
};

const TYPE_TONE: Record<string, "green" | "red" | "navy" | "gold" | "purple"> = {
  revenue: "green",
  cost: "red",
  accrual: "gold",
  prepaid: "navy",
  other: "purple",
};

export default function AdjustmentsClient({
  orgId,
  role,
  accounts,
  periods,
  bus,
  adjustments,
}: {
  orgId: string;
  role: string;
  accounts: Account[];
  periods: Period[];
  bus: BU[];
  adjustments: Adj[];
}) {
  const router = useRouter();
  const supabase = createClient();
  const currency = useCurrency();
  const [tab, setTab] = useState<"revenue" | "cost" | "all">("all");
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const defaultPeriod = startMonth(periods)?.id ?? "";

  const [form, setForm] = useState({
    period_id: defaultPeriod,
    account_id: "",
    business_unit_id: "",
    adjustment_type: "revenue" as "revenue" | "cost" | "accrual" | "prepaid" | "other",
    description: "",
    reason: "",
    amount: 0,
    is_increase: true,
  });

  // Sync form type with active tab
  function setActiveTab(t: "revenue" | "cost" | "all") {
    setTab(t);
    if (t !== "all") setForm({ ...form, adjustment_type: t, account_id: "" });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    if (!form.account_id || !form.description || form.amount <= 0) {
      setBusy(false);
      setErr("Enter an account, a description and an amount above zero.");
      return;
    }
    const month = periods.find((p) => p.id === form.period_id);
    if (!month || month.status === "closed") {
      setBusy(false);
      setErr(month ? `${month.period_label} is closed. Select an open period.` : "Select the period of the adjustment.");
      return;
    }
    const { data: saved, error } = await supabase.from("adjustment_entries").insert({
      org_id: orgId,
      period_id: form.period_id,
      account_id: form.account_id,
      business_unit_id: form.business_unit_id || null,
      adjustment_type: form.adjustment_type,
      description: form.description,
      reason: form.reason || null,
      amount: form.amount,
      is_increase: form.is_increase,
      status: "posted",
    }).select("id");
    setBusy(false);
    if (error || !saved?.length) return setErr(dbMessage(error ?? {}, "The adjustment was not saved. Its period may be closed, or your role may not have permission."));
    setShowForm(false);
    setForm({
      period_id: defaultPeriod,
      account_id: "",
      business_unit_id: "",
      adjustment_type: tab === "all" ? "revenue" : tab,
      description: "",
      reason: "",
      amount: 0,
      is_increase: true,
    });
    router.refresh();
  }

  async function remove(id: string) {
    if (!(await ask({ title: "Delete this adjustment?", text: "It is removed from this working list. This cannot be undone.", action: "Delete", danger: true }))) return;
    const { data, error } = await supabase.from("adjustment_entries").delete().eq("id", id).select("id");
    if (error || !data?.length) return void tell("The adjustment was not deleted", dbMessage(error ?? {}, "Its period may be closed, or your role may not have permission."));
    router.refresh();
  }

  const filtered = tab === "all" ? adjustments : adjustments.filter((a) => a.adjustment_type === tab);

  // KPIs
  // By the kind of account, so that accruals and prepayments count as well.
  const effect = (kind: string) => adjustments
    .filter((a) => a.chart_of_accounts?.account_type === kind)
    .reduce((s, a) => s + (a.is_increase ? Number(a.amount) : -Number(a.amount)), 0);
  const revTotal = effect("revenue"), costTotal = effect("expense");
  const netImpact = revTotal - costTotal;

  // Account list filtered by tab
  const filteredAccounts =
    form.adjustment_type === "revenue" ? accounts.filter((a) => a.account_type === "revenue")
      : form.adjustment_type === "cost" ? accounts.filter((a) => a.account_type === "expense")
        : accounts;

  return (
    <div className="space-y-4">
      {/* Restricted-access notice */}
      <Card>
        <CardBody className="bg-edpurple-50/40 py-3 px-4 flex items-center gap-3">
          <div className="text-[12px] text-ink-muted flex-1">
            <span className="font-semibold text-edpurple">Restricted</span> Only Finance, the CFO and the Owner can view and record adjustments. You are signed in as{" "}
            <span className="pill pill-navy">{({ owner: "Owner", cfo: "CFO", finance: "Finance" } as Record<string, string>)[role] ?? role}</span>. This is a working list and does not change the reports by itself. When an adjustment is agreed,{" "}
            <Link href="/journal-entries/new" className="font-semibold text-navy underline underline-offset-2">post it as a journal entry</Link>.
          </div>
        </CardBody>
      </Card>

      {/* KPI tiles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <Stat label="Effect on revenue" value={formatCurrencyLakhs(revTotal, currency)} tone={revTotal >= 0 ? "green" : "red"} />
        <Stat label="Effect on cost" value={formatCurrencyLakhs(costTotal, currency)} tone={costTotal > 0 ? "red" : "green"} />
        <Stat
          label="Net effect if posted"
          value={formatCurrencyLakhs(netImpact, currency)}
          tone={netImpact >= 0 ? "green" : "red"}
        />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 p-1 rounded-lg bg-bg-alt border border-[var(--border)]">
        {(["all", "revenue", "cost"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setActiveTab(t)}
            className={`flex-1 py-2 rounded-md text-[12.5px] font-semibold transition ${
              tab === t ? "bg-navy text-white shadow-soft" : "text-ink-muted hover:text-navy"
            }`}
          >
            {t === "all" ? "All" : t === "revenue" ? "Revenue" : "Cost"}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader
          title={tab === "all" ? "All adjustments" : tab === "revenue" ? "Revenue adjustments" : "Cost adjustments"}
          tag={{ label: `${filtered.length} entries`, tone: "navy" }}
          right={
            <button
              onClick={() => setShowForm((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-white text-xs font-semibold ${
                "bg-navy hover:bg-navy-800"
              }`}
            >
              {showForm ? "Cancel" : "New adjustment"}
            </button>
          }
        />
        {showForm && (
          <CardBody className="border-b border-[var(--border-2)]">
            <form onSubmit={save} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Field label="Period">
                <select value={form.period_id} onChange={(e) => setForm({ ...form, period_id: e.target.value })} className={inp} required>
                  {periods.map((p) => (
                    <option key={p.id} value={p.id} disabled={p.status === "closed"}>
                      {p.period_label} {p.status === "closed" ? "(closed)" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Account">
                <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })} className={inp} required>
                  <option value="">Select account</option>
                  {filteredAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.account_code} · {a.account_name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Vertical (optional)">
                <select value={form.business_unit_id} onChange={(e) => setForm({ ...form, business_unit_id: e.target.value })} className={inp}>
                  <option value="">Whole company</option>
                  {bus.map((b) => (
                    <option key={b.id} value={b.id}>{b.code} · {b.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Adjustment Type">
                <select value={form.adjustment_type} onChange={(e) => setForm({ ...form, adjustment_type: e.target.value as any, account_id: "" })} className={inp}>
                  <option value="revenue">Revenue</option>
                  <option value="cost">Cost</option>
                  <option value="accrual">Accrual</option>
                  <option value="prepaid">Prepaid</option>
                  <option value="other">Other</option>
                </select>
              </Field>
              <Field label="Direction">
                <select value={form.is_increase ? "inc" : "dec"} onChange={(e) => setForm({ ...form, is_increase: e.target.value === "inc" })} className={inp}>
                  <option value="inc">Increase (+)</option>
                  <option value="dec">Decrease (−)</option>
                </select>
              </Field>
              <Field label="Amount (₹)">
                <input type="number" min="0" step="0.01" value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className={inp} required />
              </Field>
              <Field label="Description" wide>
                <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Accrued brokerage for unbilled invoices" className={inp} required />
              </Field>
              <Field label="Reason / Audit Note" wide>
                <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Optional. State the reason for the adjustment" className={inp} />
              </Field>
              <div className="md:col-span-3 flex items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className={`px-4 py-2 rounded-lg text-white font-semibold text-sm shadow-soft ${
                    "bg-navy hover:bg-navy-800"
                  } disabled:opacity-60`}
                >
                  {busy ? "Saving…" : "Save adjustment"}
                </button>
                {err && (
                  <span className="text-[11.5px] font-medium text-edred bg-edred-50 border border-edred/20 rounded-lg px-3 py-2">
                    {err}
                  </span>
                )}
              </div>
            </form>
          </CardBody>
        )}
        <CardBody className="p-0">
          {filtered.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-ink-subtle">
              No adjustments recorded. Select <b>New adjustment</b> to add an entry.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Period</th>
                    <th>Account</th>
                    <th>Vertical</th>
                    <th>Type</th>
                    <th>Description</th>
                    <th className="r">Amount</th>
                    <th>Direction</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((a) => {
                    const amt = a.is_increase ? Number(a.amount) : -Number(a.amount);
                    return (
                      <tr key={a.id}>
                        <td className="text-ink-muted">{dayLabel(istDate(a.created_at))}</td>
                        <td className="text-ink-muted">{a.fiscal_periods?.period_label}</td>
                        <td>
                          <span className="font-mono text-[11px] text-ink-subtle mr-2">
                            {a.chart_of_accounts?.account_code}
                          </span>
                          {a.chart_of_accounts?.account_name}
                        </td>
                        <td>
                          {a.business_units?.code ? (
                            <span className="pill pill-navy">{a.business_units.code}</span>
                          ) : (
                            <span className="text-ink-subtle text-[11px]">Company</span>
                          )}
                        </td>
                        <td>
                          <span className={`pill capitalize pill-${TYPE_TONE[a.adjustment_type] ?? "navy"}`}>
                            {a.adjustment_type}
                          </span>
                        </td>
                        <td className="max-w-[280px] truncate" title={a.description}>
                          {a.description}
                        </td>
                        <td className={`r font-mono font-bold ${amt >= 0 ? "text-edgreen" : "text-edred"}`}>
                          {amt >= 0 ? "+" : ""}{formatCurrencyLakhs(amt, currency)}
                        </td>
                        <td>
                          <span className={`pill ${a.is_increase ? "pill-green" : "pill-red"}`}>
                            {a.is_increase ? "Increase" : "Decrease"}
                          </span>
                        </td>
                        <td>
                          <button
                            onClick={() => remove(a.id)}
                            className="text-[11px] text-edred font-semibold hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <div className="text-[11px] text-ink-subtle italic px-2">
        Use this list for accruals, prepayments, write-backs and year-end corrections while they are being agreed. They
        are not part of the P&L, MIS, Dashboard or Latest Estimate until they are posted as journal entries.
      </div>
    </div>
  );
}

const inp =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-navy focus:bg-card outline-none";

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "md:col-span-3" : ""}>
      <label className="text-[11px] uppercase tracking-[1.5px] font-bold text-ink-subtle">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

