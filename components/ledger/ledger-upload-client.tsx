"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { istDate } from "@/lib/dept-costs/timeline";
import { num } from "@/lib/csv";
import { fileRows, fromHeading } from "@/lib/ledger/rows";
import { costMissing, heldIn, joinMonth, setStatus, type Held, type Kind } from "@/lib/ledger/post-revenue";
import { yearOf } from "@/lib/month-list";
import { logAudit } from "@/lib/audit";
import { dbMessage } from "@/lib/supabase/message";

type Account = { id: string; account_code: string; account_name: string; account_type: string };
type Period = { id: string; period_label: string; start_date: string; end_date: string; status: string };
type Upload = {
  id: string;
  filename: string;
  data_type: string;
  row_count: number;
  status: string;
  uploaded_at: string;
};
type BU = { id: string; code: string; name: string };
/** What an uploaded file held, in the history. */
const SOURCE: Record<string, string> = { sunsystem_gl: "SunSystem GL", revenue_system: "Revenue System", actual_revenue: "Actual revenue", aop_file: "AOP by month", policy_list: "Policy list" };

type Mode = "sunsystem" | "revenue";

type SunRow = {
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  vertical_code?: string;
  description?: string;
  mapped: boolean;
  category?: string;
};

type RevRow = {
  date?: string;
  vertical_code: string;
  client?: string;
  brokerage: number;
  trail: number;
  advisory: number;
  description?: string;
  mapped: boolean;
};

const MODE_INFO: Record<Mode, { title: string; subtitle: string; tone: "navy" | "gold" }> = {
  sunsystem: {
    title: "Infor SunSystem GL Export",
    subtitle: "Trial-balance or GL extract — one row per account, with Debit/Credit",
    tone: "navy",
  },
  revenue: {
    title: "Revenue System Export",
    subtitle: "Brokerage / CRM extract — one row per vertical or policy",
    tone: "gold",
  },
};

/** Text that a spreadsheet opens as a table, the rupee sign and dashes included. */
const csvLink = (rows: (string | number)[][]) =>
  "data:text/csv;charset=utf-8," + encodeURIComponent("\uFEFF" + rows.map((r) => r.map((c) => (/[",]/.test(String(c)) ? `"${String(c).replaceAll('"', '""')}"` : c)).join(",")).join("\r\n"));

/** Example rows with the accounts and verticals of this company. Debits equal credits. */
function sunTemplate(accounts: Account[], bus: BU[]) {
  const of = (type: string) => accounts.filter((a) => a.account_type === type), income = of("revenue").slice(0, 2), cost = of("expense"), bank = of("asset")[0];
  const rows = [
    ...income.map((a, i) => ({ a, debit: 0, credit: [1842000, 324000][i], bu: bus[0] as BU | undefined })),
    ...cost.map((a, i) => ({ a, debit: [684000, 82000, 64000, 41000, 36000, 25000][i % 6], credit: 0, bu: i === cost.length - 1 ? undefined : bus[i % 2] })),
  ];
  const left = rows.reduce((t, r) => t + r.credit - r.debit, 0);
  return [
    ["Account Code", "Account Name", "Debit", "Credit", "Vertical Code", "Description"],
    ...(bank ? [[bank.account_code, bank.account_name, Math.max(left, 0), Math.max(-left, 0), "", "Movement of the month"]] : []),
    ...rows.map((r) => [r.a.account_code, r.a.account_name, r.debit, r.credit, r.bu?.code ?? "", r.bu ? `${r.a.account_name}, ${r.bu.name}` : `${r.a.account_name}, not charged to a vertical`]),
  ];
}

function revTemplate(bus: BU[], month?: Period) {
  const day = (n: string) => `${(month?.start_date ?? istDate()).slice(0, 8)}${n}`, at = (i: number) => bus[i % Math.max(bus.length, 1)]?.code ?? "";
  return [
    ["Date", "Vertical Code", "Client", "Brokerage", "Trail", "Advisory", "Description"],
    [day("12"), at(0), "Client A", 500000, 75000, 0, "Marine renewal"],
    [day("15"), at(1), "Client B", 180000, 28000, 0, "Liability cover"],
    [day("22"), at(2), "Client C", 0, 0, 120000, "Advisory retainer"],
  ];
}

export default function LedgerUploadClient({
  orgId,
  accounts,
  periods,
  history,
  bus,
}: {
  orgId: string;
  accounts: Account[];
  periods: Period[];
  history: Upload[];
  bus: BU[];
}) {
  const router = useRouter();
  const supabase = createClient();
  const currency = useCurrency();
  const today = istDate();
  const currentPeriod = periods.find((p) => p.start_date <= today && p.end_date >= today);

  const [mode, setMode] = useState<Mode>("sunsystem");
  const [periodId, setPeriodId] = useState(currentPeriod?.id ?? periods[0]?.id ?? "");
  const [filename, setFilename] = useState<string | null>(null);
  const [sunRows, setSunRows] = useState<SunRow[]>([]);
  const [revRows, setRevRows] = useState<RevRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** The entries of the year before this file. Null while they are being read. */
  const [held, setHeld] = useState<Held[] | null>(null);
  const [success, setSuccess] = useState<{
    title: string;
    detail: string;
    counts: { left: string; right: string }[];
  } | null>(null);

  const accountByCode = useMemo(
    () => new Map(accounts.map((a) => [a.account_code, a])),
    [accounts]
  );
  /** By code or by name, as people write either. */
  const buBy = useMemo(() => new Map(bus.flatMap((b) => [[b.name.toUpperCase(), b], [b.code.toUpperCase(), b]] as [string, BU][])), [bus]);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    setErr(null);
    setSuccess(null);
    const file = e.target.files?.[0];
    e.target.value = ""; // so that the same file can be chosen again once it is corrected
    if (!file) return;
    setFilename(file.name);
    setSunRows([]); setRevRows([]);
    if (/\.xls$/i.test(file.name)) return setErr("This is an older Excel file. Save it as .xlsx or CSV, then upload it again.");
    try {
      const rows = fromHeading(await fileRows(file), mode === "sunsystem" ? [/account.?code/i, /debit|credit/i] : [/vertical|cost.?cent|bu/i, /brokerage/i]);
      if (rows.length < 2) {
        setErr("The file is empty.");
        return;
      }
      const bad: string[] = [];
      const amount = (t?: string) => {
        if (!t?.trim() || t.trim() === "-") return 0;
        const v = num(t);
        if (v === null) bad.push(t);
        return v ?? 0;
      };
      const headers = rows[0]!.map((h) => h.toLowerCase());
      const dataRows = rows.slice(1);

      if (mode === "sunsystem") {
        const colCode    = headers.findIndex((h) => /account.?code/.test(h));
        const colName    = headers.findIndex((h) => /account.?name|description/.test(h));
        const colDebit   = headers.findIndex((h) => /debit/.test(h));
        const colCredit  = headers.findIndex((h) => /credit/.test(h));
        const colVert    = headers.findIndex((h) => /vertical|cost.?cent|bu/.test(h));
        const colDesc    = headers.findIndex((h) => /description|narration|memo/.test(h));

        if (colCode < 0 || (colDebit < 0 && colCredit < 0)) {
          setErr("Required columns were not found. The file must include: Account Code, Debit, Credit.");
          return;
        }

        const parsed: SunRow[] = dataRows
          .map((r): SunRow | null => {
            const code = r[colCode]?.trim() ?? "";
            if (!code) return null;
            const debit = amount(r[colDebit]);
            const credit = amount(r[colCredit]);
            if (debit === 0 && credit === 0) return null;
            // Cost that belongs to no single vertical: left empty here, or written as in the AOP workbook.
            const acct = accountByCode.get(code), typed = (colVert >= 0 ? r[colVert]?.trim() ?? "" : "").replace(/^(company|not charged to a vertical)$/i, ""), bu = buBy.get(typed.toUpperCase());
            return {
              account_code: code,
              account_name: acct?.account_name ?? r[colName]?.trim() ?? "(unknown)",
              debit,
              credit,
              vertical_code: bu?.code ?? (typed || undefined),
              description: colDesc >= 0 ? r[colDesc]?.trim() : undefined,
              mapped: !!acct && (!typed || !!bu),
              category: acct?.account_type,
            };
          })
          .filter((r): r is SunRow => r !== null);
        if (bad.length) return setErr(`These are not numbers: ${bad.slice(0, 5).join(", ")}. Correct the file and upload it again.`);
        setSunRows(parsed);
        setRevRows([]);
      } else {
        const colDate    = headers.findIndex((h) => /date/.test(h));
        const colVert    = headers.findIndex((h) => /vertical|cost.?cent|bu/.test(h));
        const colClient  = headers.findIndex((h) => /client|policy|customer/.test(h));
        const colBrok    = headers.findIndex((h) => /brokerage/.test(h));
        const colTrail   = headers.findIndex((h) => /trail/.test(h));
        const colAdv     = headers.findIndex((h) => /advisory|fee/.test(h));
        const colDesc    = headers.findIndex((h) => /description|memo|narration/.test(h));

        if (colVert < 0 || colBrok < 0) {
          setErr("Required columns were not found. The file must include: Vertical Code, Brokerage.");
          return;
        }

        const parsed: RevRow[] = dataRows
          .map((r): RevRow | null => {
            const code = r[colVert]?.trim() ?? "", bu = buBy.get(code.toUpperCase());
            if (!code) return null;
            const brok = amount(r[colBrok]);
            const trail = colTrail >= 0 ? amount(r[colTrail]) : 0;
            const adv = colAdv >= 0 ? amount(r[colAdv]) : 0;
            if (brok === 0 && trail === 0 && adv === 0) return null;
            return {
              date: colDate >= 0 ? r[colDate]?.trim() : undefined,
              vertical_code: bu?.code ?? code,
              client: colClient >= 0 ? r[colClient]?.trim() : undefined,
              brokerage: brok,
              trail,
              advisory: adv,
              description: colDesc >= 0 ? r[colDesc]?.trim() : undefined,
              mapped: !!bu,
            };
          })
          .filter((r): r is RevRow => r !== null);
        if (bad.length) return setErr(`These are not numbers: ${bad.slice(0, 5).join(", ")}. Correct the file and upload it again.`);
        // The ledger books each row as income. One below zero would be left out of the total without a word.
        const minus = parsed.filter((r) => Math.min(r.brokerage, r.trail, r.advisory) < 0);
        if (minus.length) return setErr(`${minus.length} ${minus.length === 1 ? "row has" : "rows have"} a negative amount, the first for ${minus[0].client || minus[0].vertical_code}. Set ${minus.length === 1 ? "it" : "them"} off against another row of the same vertical, then upload the file again.`);
        setRevRows(parsed);
        setSunRows([]);
      }
    } catch (e) {
      console.error("ledger file", e);
      setErr("The file could not be read. Save it as .xlsx or CSV, then upload it again.");
    }
  }

  // What the year already holds is read as soon as a file is, so that the check can say what the file replaces.
  const rowsParsed = mode === "sunsystem" ? sunRows.length : revRows.length;
  const month = periods.find((p) => p.id === periodId), label = month?.period_label ?? "";
  const yearIds = useMemo(() => (month ? periods.filter((p) => p.status !== "closed" && yearOf(p.start_date) === yearOf(month.start_date)).map((p) => p.id) : []), [month, periods]);
  useEffect(() => {
    setHeld(null);
    if (!rowsParsed || !yearIds.length) return;
    let on = true;
    heldIn(createClient(), orgId, yearIds).then(
      (h) => { if (on) setHeld(h); },
      () => { if (on) setErr("What is already loaded for this year could not be read. Please choose the file again."); },
    );
    return () => { on = false; };
  }, [rowsParsed, yearIds, orgId]);

  const kinds: Kind[] = mode === "revenue" ? ["revenue"] : (["revenue", "expense"] as const).filter((k) => sunRows.some((r) => r.category === k));
  const joined = (h: Held[]) => joinMonth(mode === "revenue" ? "revenue" : "ledger", kinds, h, { id: periodId, label });
  const join = held && rowsParsed ? joined(held) : null;

  async function processBatch() {
    if (!month || !rowsParsed) return;
    setBusy(true);
    setErr(null);
    setSuccess(null);
    try {
      // Read once more: someone else may have posted since the file was chosen.
      const plan = joined(await heldIn(supabase, orgId, yearIds));
      if (plan.error) return setErr(plan.error);
      // Income that is already in by vertical was booked against the receivable, so the file's income rows go there and the entry still balances.
      const kept = (r: SunRow) => plan.keep && r.category === "revenue";
      const { data, error } = mode === "sunsystem"
        ? await supabase.rpc("fn_import_sunsystem_gl", {
            p_org_id: orgId, p_period_id: periodId, p_filename: filename ?? "sunsystem.csv",
            p_lines: sunRows.map((r) => ({ account_code: kept(r) ? "1100" : r.account_code, debit: r.debit, credit: r.credit, vertical_code: r.vertical_code || null, description: kept(r) ? `${r.account_name}, already loaded by vertical` : r.description || null })),
          })
        : await supabase.rpc("fn_import_revenue_batch", {
            p_org_id: orgId, p_period_id: periodId, p_filename: filename ?? "revenue.csv",
            p_rows: revRows.map((r) => ({ date: r.date || null, vertical_code: r.vertical_code, brokerage: r.brokerage, trail: r.trail, advisory: r.advisory, description: r.description || (r.client ? `Revenue · ${r.client}` : null) })),
          });
      if (error) return setErr(dbMessage(error, "The file was not posted, and the figures are as they were. Please try again."));
      // Posting the file again puts this right: it takes the place of what it posted the first time.
      try { await setStatus(supabase, orgId, plan.replace, "void"); }
      catch (e) { console.error("ledger replace", e); return setErr("The file was posted, but the figures it replaces are still counted. Select Post to ledger once more to complete it."); }

      const d = data as any, revenue = mode === "sunsystem" ? (plan.keep ? 0 : sunSummary.rev) : revSummary.total;
      await logAudit(supabase, { orgId, action: "ledger.load", entity: "journal_entries", summary: `Posted the ${mode === "sunsystem" ? "SunSystem ledger" : "revenue system file"} of ${label}`, metadata: { file: filename, revenue, cost: mode === "sunsystem" ? sunSummary.exp : null, replaced: plan.replace.length } });
      setSuccess(mode === "sunsystem" ? {
        title: `SunSystem ledger posted for ${label}`,
        detail: `Entry ${d.entry_number} is posted. All reports now include these figures.`,
        counts: [
          { left: "Lines posted", right: `${d.lines_imported}` },
          { left: "Total debits", right: formatCurrencyLakhs(Number(d.total_debit), currency) },
          { left: "Total credits", right: formatCurrencyLakhs(Number(d.total_credit), currency) },
          { left: "Entries replaced", right: `${plan.replace.length}` },
        ],
      } : {
        title: `Revenue posted for ${label}`,
        detail: "All reports now include these figures.",
        counts: [
          { left: "Entries posted", right: `${d.journal_entries_created}` },
          { left: "Total revenue", right: formatCurrencyLakhs(Number(d.total_revenue), currency) },
          { left: "Entries replaced", right: `${plan.replace.length}` },
        ],
      });
      setSunRows([]); setRevRows([]);
      setFilename(null);
      router.refresh();
    } catch (e) {
      console.error("ledger post", e);
      setErr("The file was not posted, and the figures are as they were. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const sunSummary = useMemo(() => {
    const rev = sunRows.filter((r) => r.category === "revenue").reduce((s, r) => s + (r.credit - r.debit), 0);
    const exp = sunRows.filter((r) => r.category === "expense").reduce((s, r) => s + (r.debit - r.credit), 0);
    const dr = sunRows.reduce((s, r) => s + r.debit, 0);
    const cr = sunRows.reduce((s, r) => s + r.credit, 0);
    const unmapped = sunRows.filter((r) => !r.mapped).length;
    return { rev, exp, dr, cr, unmapped, balanced: Math.abs(dr - cr) < 0.01 };
  }, [sunRows]);

  const revSummary = useMemo(() => {
    const total = revRows.reduce((s, r) => s + r.brokerage + r.trail + r.advisory, 0);
    const byVertical = new Map<string, number>();
    revRows.forEach((r) => {
      const t = r.brokerage + r.trail + r.advisory;
      byVertical.set(r.vertical_code, (byVertical.get(r.vertical_code) ?? 0) + t);
    });
    const unmapped = revRows.filter((r) => !r.mapped).length;
    return { total, byVertical, unmapped };
  }, [revRows]);

  const unknown = [...new Set(mode === "sunsystem" ? sunRows.filter((r) => !r.mapped).map((r) => (r.category ? r.vertical_code! : r.account_code)) : revRows.filter((r) => !r.mapped).map((r) => r.vertical_code))];
  const missing = !join || !held || !month || !kinds.includes("expense") ? [] : costMissing(held, join.replace, periods.filter((p) => yearIds.includes(p.id) && p.start_date < month.start_date).sort((a, b) => a.start_date.localeCompare(b.start_date)).map((p) => ({ id: p.id, label: p.period_label })));
  /** What posting this file changes, in words, before it is posted. */
  const effects = !join || join.error || !month ? [] : [
    join.again && `The ${mode === "sunsystem" ? "SunSystem ledger posted" : "revenue loaded"} earlier for ${label} is replaced by this file.`,
    join.keep && `The revenue of ${label} is already loaded by vertical and stays as it is. The income in this file, ${formatCurrencyLakhs(sunSummary.rev, currency)}, is not counted again.`,
    join.sample.length > 0 && `Sample ${join.sample.map((k) => (k === "expense" ? "cost" : "revenue")).join(" and ")} is taken out of every month of ${yearOf(month.start_date)}. The year to date then runs up to the last month that has both revenue and cost.`,
    missing.length > 0 && `Cost is still missing for ${missing.join(", ")}. Post ${missing.length > 1 ? "those months" : "that month"} as well: until then the year to date shows too little cost.`,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-4">
      {/* Workflow strip */}
      <Card>
        <CardBody className="py-3 flex items-center gap-3 flex-wrap text-[12px]">
          <span className="pill pill-navy">Step 1</span>
          <span className="text-ink">Upload Ledger / Revenue file</span>
          <span className="pill pill-gold">Step 2</span>
          <span className="text-ink-muted">Review the rows and account mapping</span>
          <span className="pill pill-green">Step 3</span>
          <span className="text-ink-muted">Select <b>Post to ledger</b></span>
          <span className="pill pill-purple">Step 4</span>
          <span className="text-edpurple font-semibold">All reports update with actual figures</span>
        </CardBody>
      </Card>

      {/* Mode selector */}
      <Card>
        <CardBody className="py-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          {(["sunsystem", "revenue"] as Mode[]).map((m) => {
            const info = MODE_INFO[m];
            const isActive = mode === m;
            return (
              <button
                key={m}
                onClick={() => { setMode(m); setSunRows([]); setRevRows([]); setFilename(null); setErr(null); }}
                className={`text-left rounded-xl border-2 p-4 transition ${
                  isActive
                    ? info.tone === "navy"
                      ? "border-navy bg-navy-50/40 shadow-soft"
                      : "border-gold bg-gold-50 shadow-soft"
                    : "border-[var(--border)] bg-card hover:border-navy/40"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-serif text-[16px] font-bold text-navy">{info.title}</span>
                  {isActive && <span className="ml-auto pill pill-green">Selected</span>}
                </div>
                <div className="text-[12px] text-ink-muted">{info.subtitle}</div>
              </button>
            );
          })}
        </CardBody>
      </Card>

      {/* Upload + Format spec */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader
            title={`Upload ${MODE_INFO[mode].title}`}
            tag={{ label: "Excel or CSV", tone: MODE_INFO[mode].tone === "navy" ? "navy" : "gold" }}
          />
          <CardBody>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] uppercase tracking-[1.5px] font-bold text-ink-subtle">Period</label>
                <select
                  value={periodId}
                  onChange={(e) => setPeriodId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm focus:border-navy focus:bg-card outline-none"
                >
                  {periods.map((p) => (
                    <option key={p.id} value={p.id} disabled={p.status === "closed" || p.start_date > today}>
                      {p.period_label} {p.status === "closed" ? "(closed)" : p.start_date > today ? "(not started)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center justify-center w-full px-4 py-8 rounded-lg border-2 border-dashed border-navy/30 bg-navy-50/30 text-navy font-semibold text-sm cursor-pointer hover:bg-navy-50/60 transition">
                {filename ? filename : "Browse files"}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.txt"
                  onChange={onFile}
                  className="hidden"
                />
              </label>
              {err && (
                <div className="text-[11.5px] font-medium text-edred bg-edred-50 border border-edred/20 rounded-lg px-3 py-2">
                  {err}
                </div>
              )}
              {join?.error && <div role="alert" className="rounded-lg border border-edred/20 bg-edred-50 px-3 py-2 text-[12.5px] font-medium text-edred">{join.error}</div>}
              {effects.length > 0 && <div className="space-y-1 rounded-lg border border-[var(--border)] bg-bg-alt px-3 py-2.5 text-[12.5px] text-ink">{effects.map((t) => <p key={t}>{t}</p>)}</div>}
              <button
                onClick={processBatch}
                disabled={busy || !join || !!join.error || unknown.length > 0 || (mode === "sunsystem" && !sunSummary.balanced)}
                className="w-full rounded-lg bg-edgreen text-white font-semibold text-sm py-3 hover:brightness-110 disabled:opacity-50 shadow-soft"
              >
                {busy ? "Posting…" : rowsParsed ? `Post to ledger: ${label}, ${rowsParsed} ${rowsParsed === 1 ? "row" : "rows"}` : "Post to ledger"}
              </button>
              {unknown.length > 0 && (
                <div role="alert" className="mt-2 rounded-lg border border-edred/20 bg-edred-50 px-3 py-2 text-[12.5px] font-medium text-edred">
                  Not in the system: {unknown.slice(0, 6).join(", ")}{unknown.length > 6 ? ` and ${unknown.length - 6} more` : ""}. Use the codes shown in Chart of Accounts and Business Verticals, then upload the file again.
                </div>
              )}
              {mode === "sunsystem" && sunRows.length > 0 && !sunSummary.balanced && (
                <div role="alert" className="text-[12.5px] font-medium text-edred">
                  Total debits are {formatCurrencyLakhs(sunSummary.dr, currency)} and total credits are {formatCurrencyLakhs(sunSummary.cr, currency)}. The ledger can be posted once they are equal.
                </div>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Required format" tag={{ label: "Specification", tone: "navy" }} />
          <CardBody>
            <dl className="space-y-1.5 text-[12.5px] text-ink-muted">
              {(mode === "sunsystem" ? [
                ["Account Code", "As shown in Chart of Accounts, such as 4000. Required."],
                ["Debit, Credit", "In rupees, for the month only, not the balance for the year to date. Required."],
                ["Vertical Code", `Such as ${bus[0]?.code ?? "the code"} for ${bus[0]?.name ?? "a vertical"}. The name works as well. Leave it empty for cost that belongs to no single vertical.`],
                ["Account Name, Description", "For reference only."],
              ] : [
                ["Vertical Code", `Such as ${bus[0]?.code ?? "the code"} for ${bus[0]?.name ?? "a vertical"}. The name works as well. Required.`],
                ["Brokerage", "Main brokerage income in rupees. Required."],
                ["Trail, Advisory", "Trail commission and advisory fees in rupees. Optional."],
                ["Date, Client, Description", "For reference only. Dates are written as 2026-12-15."],
              ]).map(([name, about]) => <div key={name}><dt className="inline font-semibold text-ink">{name}: </dt><dd className="inline">{about}</dd></div>)}
            </dl>
            <p className="mt-3 text-[12px] text-ink-subtle">
              {mode === "sunsystem" ? "Total debits must equal total credits." : "One journal entry is created for each row, against Trade Receivables."} One file holds the whole month: a later file replaces the earlier one. The template holds example rows to be replaced with your own.
            </p>
            <a
              href={csvLink(mode === "sunsystem" ? sunTemplate(accounts, bus) : revTemplate(bus, month))}
              download={mode === "sunsystem" ? "SunSystem-Ledger-Template.csv" : "Revenue-System-Template.csv"}
              className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-bg-alt text-[11.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy"
            >
              Download template
            </a>
          </CardBody>
        </Card>
      </div>

      {/* Success state */}
      {success && (
        <Card>
          <CardBody className="bg-edgreen-50/50">
            <div className="font-serif text-[20px] font-bold text-edgreen">{success.title}</div>
            <div className="text-[13px] text-ink-muted mt-1.5">{success.detail}</div>
            <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
              {success.counts.map((c, i) => (
                <div key={i} className="rounded-lg bg-card border border-edgreen/20 px-3 py-2.5">
                  <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{c.left}</div>
                  <div className="font-mono text-[16px] font-bold text-navy mt-1">{c.right}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2 flex-wrap">
              <Link href="/dashboard" className="px-4 py-2 rounded-lg bg-navy text-white text-[12.5px] font-semibold hover:bg-navy-800">
                View dashboard
              </Link>
              <Link href="/pl" className="px-4 py-2 rounded-lg border border-[var(--border)] bg-card text-[12.5px] font-semibold text-ink hover:border-navy hover:text-navy">
                P&L Statement
              </Link>
              <Link href="/vertical" className="px-4 py-2 rounded-lg border border-[var(--border)] bg-card text-[12.5px] font-semibold text-ink hover:border-navy hover:text-navy">
                Vertical Performance
              </Link>
              <Link href="/mom" className="px-4 py-2 rounded-lg border border-[var(--border)] bg-card text-[12.5px] font-semibold text-ink hover:border-navy hover:text-navy">
                Month on Month
              </Link>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Preview tables */}
      {mode === "sunsystem" && sunRows.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <Card>
              <CardHeader
                title="File Contents"
                tag={{ label: `${sunRows.length} rows`, tone: sunSummary.balanced ? "green" : "red" }}
              />
              <CardBody className="p-0">
                <div className="max-h-[440px] overflow-y-auto">
                  <table className="fm-table">
                    <thead className="sticky top-0">
                      <tr>
                        <th>Account</th>
                        <th>Vertical</th>
                        <th className="r">Debit</th>
                        <th className="r">Credit</th>
                        <th>Category</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...sunRows].sort((a, b) => Number(a.mapped) - Number(b.mapped)).slice(0, 80).map((r, i) => (
                        <tr key={i} className={!r.mapped ? "bg-edred-50/30" : ""}>
                          <td>
                            <span className="font-mono text-[11px] text-ink-subtle mr-2">{r.account_code}</span>
                            {r.account_name}
                          </td>
                          <td>
                            {r.vertical_code ? <span className="pill pill-navy">{r.vertical_code}</span> : <span className="text-ink-subtle text-[11px]">—</span>}
                          </td>
                          <td className="r font-mono">{r.debit ? formatCurrencyLakhs(r.debit, currency) : "—"}</td>
                          <td className="r font-mono">{r.credit ? formatCurrencyLakhs(r.credit, currency) : "—"}</td>
                          <td>
                            {r.category && (
                              <span
                                className={`pill ${
                                  r.category === "revenue"
                                    ? "pill-green"
                                    : r.category === "expense"
                                    ? "pill-red"
                                    : "pill-navy"
                                }`}
                              >
                                {r.category}
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`pill ${r.mapped ? "pill-green" : "pill-red"}`}>
                              {r.mapped ? "Mapped" : r.category ? "Unknown vertical" : "Unknown account"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardBody>
            </Card>
          </div>
          <Card>
            <CardHeader
              title="Reconciliation"
              tag={{ label: sunSummary.balanced ? "Balanced" : "Unbalanced", tone: sunSummary.balanced ? "green" : "red" }}
            />
            <CardBody>
              <div className="space-y-2 text-[12.5px]">
                <Row label="Total Debits" value={formatCurrencyLakhs(sunSummary.dr, currency)} tone="navy" />
                <Row label="Total Credits" value={formatCurrencyLakhs(sunSummary.cr, currency)} tone="navy" />
                <Row label="Revenue (net)" value={formatCurrencyLakhs(sunSummary.rev, currency)} tone="green" />
                <Row label="Expense (net)" value={formatCurrencyLakhs(sunSummary.exp, currency)} tone="red" />
                <Row label="Estimated EBITDA" value={formatCurrencyLakhs(sunSummary.rev - sunSummary.exp, currency)} tone={sunSummary.rev - sunSummary.exp >= 0 ? "green" : "red"} />
                <Row label="Rows not mapped" value={`${sunSummary.unmapped}`} tone={sunSummary.unmapped > 0 ? "red" : "green"} />
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {mode === "revenue" && revRows.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <Card>
              <CardHeader
                title="File Contents"
                tag={{ label: `${revRows.length} rows · ${formatCurrencyLakhs(revSummary.total, currency)}`, tone: "green" }}
              />
              <CardBody className="p-0">
                <div className="max-h-[440px] overflow-y-auto">
                  <table className="fm-table">
                    <thead className="sticky top-0">
                      <tr>
                        <th>Date</th>
                        <th>Vertical</th>
                        <th>Client</th>
                        <th className="r">Brokerage</th>
                        <th className="r">Trail</th>
                        <th className="r">Advisory</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...revRows].sort((a, b) => Number(a.mapped) - Number(b.mapped)).slice(0, 80).map((r, i) => (
                        <tr key={i} className={!r.mapped ? "bg-edred-50/30" : ""}>
                          <td className="text-ink-subtle">{r.date ?? "—"}</td>
                          <td>
                            <span className="pill pill-navy">{r.vertical_code}</span>
                          </td>
                          <td className="text-ink-muted">{r.client ?? "—"}</td>
                          <td className="r font-mono text-edgreen">{r.brokerage ? formatCurrencyLakhs(r.brokerage, currency) : "—"}</td>
                          <td className="r font-mono">{r.trail ? formatCurrencyLakhs(r.trail, currency) : "—"}</td>
                          <td className="r font-mono">{r.advisory ? formatCurrencyLakhs(r.advisory, currency) : "—"}</td>
                          <td>
                            <span className={`pill ${r.mapped ? "pill-green" : "pill-red"}`}>
                              {r.mapped ? "Mapped" : "Unknown vertical"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardBody>
            </Card>
          </div>
          <Card>
            <CardHeader title="Revenue Summary" tag={{ label: "By Vertical", tone: "gold" }} />
            <CardBody>
              <div className="space-y-2 text-[12.5px]">
                <Row label="Total Revenue" value={formatCurrencyLakhs(revSummary.total, currency)} tone="green" />
                <Row label="Rows / Entries" value={`${revRows.length}`} tone="navy" />
                <Row label="Rows not mapped" value={`${revSummary.unmapped}`} tone={revSummary.unmapped > 0 ? "red" : "green"} />
              </div>
              <div className="mt-3 border-t border-[var(--border-2)] pt-3 space-y-1.5">
                {[...revSummary.byVertical.entries()].sort((a, b) => b[1] - a[1]).map(([code, total]) => (
                  <div key={code} className="flex items-center text-[12px]">
                    <span className="pill pill-navy mr-2">{code}</span>
                    <span className="text-ink-muted">{buBy.get(code.toUpperCase())?.name ?? "Not in the system"}</span>
                    <span className="ml-auto font-mono font-bold text-navy">{formatCurrencyLakhs(total, currency)}</span>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Upload history */}
      <Card>
        <CardHeader title="Upload History" tag={{ label: `${history.length} files`, tone: "navy" }} />
        <CardBody className="p-0">
          {history.length === 0 ? (
            <div className="px-5 py-6 text-sm text-ink-subtle text-center">No uploads recorded.</div>
          ) : (
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Filename</th>
                  <th>Source</th>
                  <th className="r">Rows / Entries</th>
                  <th>Status</th>
                  <th>Uploaded</th>
                </tr>
              </thead>
              <tbody>
                {history.map((u) => (
                  <tr key={u.id}>
                    <td className="font-semibold">{u.filename}</td>
                    <td className="text-ink-muted">
                      {SOURCE[u.data_type] ?? u.data_type.replaceAll("_", " ")}
                    </td>
                    <td className="r font-mono">{u.row_count}</td>
                    <td>
                      <span className={`pill ${
                        u.status === "imported" ? "pill-green"
                          : u.status === "failed" ? "pill-red"
                          : "pill-gold"
                      }`}>
                        {u.status.charAt(0).toUpperCase() + u.status.slice(1)}
                      </span>
                    </td>
                    <td className="text-ink-muted">{new Date(u.uploaded_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone: "navy" | "green" | "red" }) {
  return (
    <div className="flex items-center">
      <span className="text-ink-muted">{label}</span>
      <span className={`ml-auto font-mono font-bold ${tone === "green" ? "text-edgreen" : tone === "red" ? "text-edred" : "text-navy"}`}>
        {value}
      </span>
    </div>
  );
}
