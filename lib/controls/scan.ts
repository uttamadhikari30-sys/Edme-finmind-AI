/**
 * Control / anomaly scanner for the general ledger.
 * Pure function — takes journal entries + lines and returns ranked alerts.
 * No external calls; deterministic and explainable.
 */

export type JE = {
  id: string;
  entry_number: string;
  entry_date: string | null;
  status: string;
  period_id: string | null;
  business_unit_id: string | null;
  description: string | null;
};

export type JEL = {
  id: string;
  journal_entry_id: string;
  account_id: string;
  business_unit_id: string | null;
  debit: number;
  credit: number;
  description: string | null;
  account_code: string;
  account_name: string;
  account_type: string;
};

export type Severity = "high" | "medium" | "low";

export type Alert = {
  id: string;
  severity: Severity;
  category: string;
  title: string;
  detail: string;
  amount?: number;
  ref?: string;
  date?: string | null;
};

const sevRank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export function scanControls(
  entries: JE[],
  lines: JEL[],
  opts: { today: string; buName: Map<string, string> }
): { alerts: Alert[]; stats: { scanned: number; byCat: Record<string, number> } } {
  const alerts: Alert[] = [];
  const today = opts.today;
  const monthStart = today.slice(0, 8) + "01";

  const entryById = new Map(entries.map((e) => [e.id, e]));

  // ---- A. Unbalanced posted entries (debits ≠ credits) ----
  const byEntry = new Map<string, { dr: number; cr: number }>();
  for (const l of lines) {
    const cur = byEntry.get(l.journal_entry_id) ?? { dr: 0, cr: 0 };
    cur.dr += l.debit;
    cur.cr += l.credit;
    byEntry.set(l.journal_entry_id, cur);
  }
  for (const [eid, v] of byEntry) {
    const diff = Math.round((v.dr - v.cr) * 100) / 100;
    if (Math.abs(diff) > 1) {
      const e = entryById.get(eid);
      alerts.push({
        id: `unbal-${eid}`,
        severity: "high",
        category: "Unbalanced entry",
        title: `Entry ${e?.entry_number ?? eid} does not balance`,
        detail: `Debits ${inr(v.dr)} vs credits ${inr(v.cr)}, a difference of ${inr(Math.abs(diff))}.`,
        amount: Math.abs(diff),
        ref: e?.entry_number,
        date: e?.entry_date ?? null,
      });
    }
  }

  // ---- G. Negative amounts ----
  for (const l of lines) {
    if (l.debit < 0 || l.credit < 0) {
      const e = entryById.get(l.journal_entry_id);
      alerts.push({
        id: `neg-${l.id}`,
        severity: "high",
        category: "Negative amount",
        title: `Negative value on ${l.account_code} ${l.account_name}`,
        detail: `Entry ${e?.entry_number ?? ""} has a negative debit/credit. Please post a reversal instead.`,
        amount: Math.abs(Math.min(l.debit, l.credit)),
        ref: e?.entry_number,
        date: e?.entry_date ?? null,
      });
    }
  }

  // ---- B. Possible duplicate lines (same account, amount, date, different entries) ----
  const dupMap = new Map<string, JEL[]>();
  for (const l of lines) {
    const amt = l.debit + l.credit;
    if (amt <= 0) continue;
    const e = entryById.get(l.journal_entry_id);
    const key = `${l.account_id}|${Math.round(amt)}|${e?.entry_date ?? ""}`;
    const arr = dupMap.get(key) ?? [];
    arr.push(l);
    dupMap.set(key, arr);
  }
  for (const [, arr] of dupMap) {
    const distinctEntries = new Set(arr.map((l) => l.journal_entry_id));
    if (arr.length > 1 && distinctEntries.size > 1) {
      const l = arr[0];
      const e = entryById.get(l.journal_entry_id);
      alerts.push({
        id: `dup-${l.id}`,
        severity: "medium",
        category: "Possible duplicate",
        title: `${arr.length}× identical postings to ${l.account_code} ${l.account_name}`,
        detail: `${arr.length} lines of ${inr(l.debit + l.credit)} on ${e?.entry_date ?? "—"} across ${distinctEntries.size} entries. Please confirm they are not recorded twice.`,
        amount: l.debit + l.credit,
        ref: [...distinctEntries].map((id) => entryById.get(id)?.entry_number).filter(Boolean).slice(0, 3).join(", "),
        date: e?.entry_date ?? null,
      });
    }
  }

  // ---- C. Large outliers vs account average ----
  const byAccount = new Map<string, JEL[]>();
  for (const l of lines) {
    const amt = l.debit + l.credit;
    if (amt <= 0) continue;
    // Revenue is scaled per vertical (some verticals are far larger), so a
    // vertical's revenue line is an expected size difference, not an anomaly.
    // Outlier detection is a cost-control concern — scan expense lines only.
    if (l.account_type === "revenue") continue;
    const arr = byAccount.get(l.account_id) ?? [];
    arr.push(l);
    byAccount.set(l.account_id, arr);
  }
  for (const [, arr] of byAccount) {
    if (arr.length < 4) continue;
    const amts = arr.map((l) => l.debit + l.credit);
    const mean = amts.reduce((s, v) => s + v, 0) / amts.length;
    for (const l of arr) {
      const amt = l.debit + l.credit;
      if (amt > mean * 3 && amt > 10000000) {
        const e = entryById.get(l.journal_entry_id);
        alerts.push({
          id: `out-${l.id}`,
          severity: amt > mean * 5 ? "medium" : "low",
          category: "Unusual amount",
          title: `${l.account_code} ${l.account_name}: ${inr(amt)} is ${(amt / mean).toFixed(1)}× the usual`,
          detail: `Entry ${e?.entry_number ?? ""} is well above the average posting of ${inr(mean)} for this account.`,
          amount: amt,
          ref: e?.entry_number,
          date: e?.entry_date ?? null,
        });
      }
    }
  }

  // ---- D. Draft / unposted entries in a past period ----
  for (const e of entries) {
    if (e.status !== "posted" && e.entry_date && e.entry_date < monthStart) {
      alerts.push({
        id: `draft-${e.id}`,
        severity: "medium",
        category: "Pending posting",
        title: `${e.status} entry ${e.entry_number} dated ${e.entry_date}`,
        detail: `This entry is still "${e.status}" in a prior period. Please post or delete it before close.`,
        ref: e.entry_number,
        date: e.entry_date,
      });
    }
  }

  // ---- E. Posted lines with no business unit (unallocated) ----
  const unalloc = new Map<string, { amt: number; n: number }>();
  for (const l of lines) {
    if (!l.business_unit_id) {
      const cur = unalloc.get(l.account_id) ?? { amt: 0, n: 0 };
      cur.amt += l.debit + l.credit;
      cur.n += 1;
      unalloc.set(l.account_id, cur);
    }
  }
  for (const [accId, v] of unalloc) {
    const sample = lines.find((l) => l.account_id === accId);
    alerts.push({
      id: `unalloc-${accId}`,
      severity: "low",
      category: "Unallocated to vertical",
      title: `${sample?.account_code} ${sample?.account_name}: ${v.n} line(s) with no vertical`,
      detail: `${inr(v.amt)} posted without a business unit. Please allocate it so that the vertical P&L is complete.`,
      amount: v.amt,
    });
  }

  // ---- F. Future-dated posted entries (aggregate when many) ----
  const future = entries.filter((e) => e.status === "posted" && e.entry_date && e.entry_date > today);
  if (future.length > 5) {
    const latest = future.map((e) => e.entry_date!).sort().at(-1);
    alerts.push({
      id: "future-bulk",
      severity: "low",
      category: "Future-dated",
      title: `${future.length} posted entries are dated after today`,
      detail: `Forward-month actuals appear to be posted ahead of close (latest ${latest}). Expected if months are pre-loaded; otherwise confirm the dates.`,
      date: latest ?? null,
    });
  } else {
    for (const e of future) {
      alerts.push({
        id: `future-${e.id}`,
        severity: "medium",
        category: "Future-dated",
        title: `Entry ${e.entry_number} dated in the future (${e.entry_date})`,
        detail: `Posted with a date after today (${today}). Please confirm the date.`,
        ref: e.entry_number,
        date: e.entry_date,
      });
    }
  }

  alerts.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || (b.amount ?? 0) - (a.amount ?? 0));

  const byCat: Record<string, number> = {};
  for (const a of alerts) byCat[a.category] = (byCat[a.category] ?? 0) + 1;

  return { alerts, stats: { scanned: entries.length, byCat } };
}

function inr(v: number): string {
  return `₹${(v / 1e5).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L`;
}
