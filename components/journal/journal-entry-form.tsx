"use client";

import { tell } from "@/lib/ui/ask";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { postEntry } from "@/components/journal/post-button";
import { formatNumber } from "@/lib/utils";
import { istDate } from "@/lib/dept-costs/timeline";
import { startMonth } from "@/lib/month-list";
import { dbMessage } from "@/lib/supabase/message";

type Account = { id: string; account_code: string; account_name: string; account_type: string };
type Period = { id: string; period_label: string; start_date: string; end_date: string; status: string };
type BU = { id: string; code: string; name: string };

type Line = {
  account_id: string;
  description: string;
  debit_amount: number;
  credit_amount: number;
  business_unit_id: string | null;
};

const blankLine = (): Line => ({
  account_id: "",
  description: "",
  debit_amount: 0,
  credit_amount: 0,
  business_unit_id: null,
});

export default function JournalEntryForm({
  orgId,
  accounts,
  periods,
  businessUnits,
}: {
  orgId: string;
  accounts: Account[];
  periods: Period[];
  businessUnits: BU[];
}) {
  const router = useRouter();
  const supabase = createClient();

  // Opens on the latest open month: dated today, or its last day once it is over.
  const today = istDate(), start = startMonth(periods, today);
  const [entryDate, setEntryDate] = useState(start && start.end_date < today ? start.end_date : today);
  const [periodId, setPeriodId] = useState(start?.id ?? "");
  const [businessUnitId, setBusinessUnitId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<Line[]>([
    { ...blankLine(), debit_amount: 0 },
    { ...blankLine(), credit_amount: 0 },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totals = useMemo(() => {
    const dr = lines.reduce((a, l) => a + (Number(l.debit_amount) || 0), 0);
    const cr = lines.reduce((a, l) => a + (Number(l.credit_amount) || 0), 0);
    return { dr, cr, diff: +(dr - cr).toFixed(2), balanced: +dr.toFixed(2) === +cr.toFixed(2) && dr > 0 };
  }, [lines]);

  function pickDate(d: string) {
    setEntryDate(d);
    const p = periods.find((x) => x.start_date <= d && x.end_date >= d && x.status !== "closed");
    if (p) setPeriodId(p.id);
  }
  function updateLine(idx: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function addLine() { setLines((prev) => [...prev, blankLine()]); }
  function removeLine(idx: number) { setLines((prev) => (prev.length > 2 ? prev.filter((_, i) => i !== idx) : prev)); }

  async function save(post: boolean) {
    setError(null);
    if (!periodId) return setError("Select the period of the entry.");
    if (lines.some((l) => !l.account_id)) return setError("Select an account on every line.");
    if (lines.some((l) => Number(l.debit_amount) > 0 && Number(l.credit_amount) > 0))
      return setError("A line can have a debit or a credit, not both.");
    const period = periods.find((p) => p.id === periodId);
    if (period?.status === "closed") return setError(`${period.period_label} is closed. Select an open period.`);
    if (period && (entryDate < period.start_date || entryDate > period.end_date)) return setError(`The date is not in ${period.period_label}. Change the date or the period.`);
    if (post && !totals.balanced) return setError("Debits and credits must be equal before the entry can be posted.");

    setSubmitting(true);
    const ts = new Date();
    const entryNumber = `JE-${ts.getFullYear()}${String(ts.getMonth() + 1).padStart(2, "0")}-${String(ts.getTime()).slice(-5)}`;

    const { data: created, error: jeErr } = await supabase
      .from("journal_entries")
      .insert({
        org_id: orgId,
        entry_number: entryNumber,
        entry_date: entryDate,
        period_id: periodId,
        business_unit_id: businessUnitId || null,
        description,
        status: "draft",
      })
      .select()
      .single();
    if (jeErr || !created) {
      setSubmitting(false);
      return setError(dbMessage(jeErr ?? {}, "The entry was not saved. Its period may be closed, or your role may not have permission to record entries."));
    }

    const linesRows = lines.map((l, i) => ({
      journal_entry_id: created.id,
      line_number: i + 1,
      account_id: l.account_id,
      business_unit_id: l.business_unit_id || businessUnitId || null,
      description: l.description || null,
      debit_amount: Number(l.debit_amount) || 0,
      credit_amount: Number(l.credit_amount) || 0,
    }));
    const { error: linesErr } = await supabase.from("journal_entry_lines").insert(linesRows);
    if (linesErr) {
      await supabase.from("journal_entries").delete().eq("id", created.id); // no empty draft left behind
      setSubmitting(false);
      return setError(dbMessage(linesErr, "The lines could not be saved, so nothing was recorded. Check the accounts and amounts, then save again."));
    }

    if (post) {
      const postErr = await postEntry(supabase, created.id);
      if (postErr) {
        // It is saved as a draft: go to it, so pressing Post again cannot make a second one.
        await tell("Saved as a draft, not posted", postErr);
        router.push(`/journal-entries/${created.id}`);
        return;
      }
    }

    router.push("/journal-entries");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Header" />
        <CardBody>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Field label="Date">
              <input type="date" value={entryDate} onChange={(e) => pickDate(e.target.value)} className={inp} />
            </Field>
            <Field label="Period">
              <select value={periodId} onChange={(e) => setPeriodId(e.target.value)} className={inp}>
                {periods.map((p) => (
                  <option key={p.id} value={p.id} disabled={p.status === "closed"}>
                    {p.period_label} {p.status === "closed" ? "(closed)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Vertical">
              <select value={businessUnitId} onChange={(e) => setBusinessUnitId(e.target.value)} className={inp}>
                <option value="">None</option>
                {businessUnits.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Description" wide>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. October brokerage commission"
                className={inp}
              />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Lines" tag={{ label: totals.balanced ? "Balanced" : `Difference ${rupees(totals.diff)}`, tone: totals.balanced ? "green" : "red" }} />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th style={{ width: "30%" }}>Account</th>
                  <th>Description</th>
                  <th>Vertical</th>
                  <th className="r">Debit</th>
                  <th className="r">Credit</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td>
                      <select value={l.account_id} onChange={(e) => updateLine(i, { account_id: e.target.value })} className={inpSm}>
                        <option value="">Select account</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.account_code} · {a.account_name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input value={l.description} onChange={(e) => updateLine(i, { description: e.target.value })} className={inpSm} placeholder="Memo" />
                    </td>
                    <td>
                      <select value={l.business_unit_id ?? ""} onChange={(e) => updateLine(i, { business_unit_id: e.target.value || null })} className={inpSm}>
                        <option value="">—</option>
                        {businessUnits.map((b) => (
                          <option key={b.id} value={b.id}>{b.code}</option>
                        ))}
                      </select>
                    </td>
                    <td className="r">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={l.debit_amount || ""}
                        onChange={(e) => updateLine(i, { debit_amount: Number(e.target.value), credit_amount: 0 })}
                        className={`${inpSm} text-right font-mono`}
                      />
                    </td>
                    <td className="r">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={l.credit_amount || ""}
                        onChange={(e) => updateLine(i, { credit_amount: Number(e.target.value), debit_amount: 0 })}
                        className={`${inpSm} text-right font-mono`}
                      />
                    </td>
                    <td>
                      <button type="button" onClick={() => removeLine(i)} className="px-2 text-ink-subtle hover:text-edred disabled:opacity-40" disabled={lines.length <= 2} aria-label={`Remove line ${i + 1}`} title="Remove line">
                        <X size={14} aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
                <tr className="bg-navy-50/40 font-bold">
                  <td colSpan={3} className="text-right text-[11px] uppercase tracking-wider text-navy">Totals</td>
                  <td className="r font-mono text-navy">{rupees(totals.dr)}</td>
                  <td className="r font-mono text-navy">{rupees(totals.cr)}</td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3 flex items-center gap-3 border-t border-[var(--border-2)]">
            <button onClick={addLine} className="text-xs font-semibold text-navy hover:underline">Add line</button>
            <div className="flex-1" />
            {error && <div className="text-xs font-medium text-edred">{error}</div>}
            <button
              onClick={() => save(false)}
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-bg-alt text-ink-muted text-sm font-semibold border border-[var(--border)] hover:border-navy hover:text-navy transition disabled:opacity-60"
            >
              Save as draft
            </button>
            <button
              onClick={() => save(true)}
              disabled={submitting || !totals.balanced}
              className="px-4 py-2 rounded-lg bg-navy text-white text-sm font-semibold hover:bg-navy-800 transition disabled:opacity-60"
            >
              {submitting ? "Saving…" : "Save and post"}
            </button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

/** An entry has to agree to the paisa, so it is not shown in the unit chosen in the header. */
const rupees = (n: number) => `₹${formatNumber(n, 2)}`;
const inp = "w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-navy focus:bg-card outline-none";
const inpSm = "w-full rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12px] focus:border-navy outline-none";

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "md:col-span-1" : ""}>
      <label className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}
