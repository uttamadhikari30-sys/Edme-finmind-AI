import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import PageHeader from "@/components/ui/page-header";
import EmptyState from "@/components/ui/empty-state";
import Money from "@/components/ui/money";
import { dayLabel } from "@/lib/dept-costs/timeline";

const SIZE = 100;

export default async function JournalEntriesPage({ searchParams }: { searchParams?: { page?: string } }) {
  const page = Math.max(1, Math.floor(Number(searchParams?.page)) || 1);
  await requireUser();
  const supabase = createClient();

  const { data: entries, count, error } = await supabase
    .from("journal_entries")
    .select(`
      id, entry_number, entry_date, description, status, posted_at,
      fiscal_periods(period_label),
      business_units(code, name),
      journal_entry_lines(debit_amount)
    `, { count: "exact" })
    .order("entry_date", { ascending: false })
    .order("entry_number", { ascending: false })
    .range((page - 1) * SIZE, page * SIZE - 1);
  if (error?.code === "PGRST103") redirect("/journal-entries"); // a page after the last one
  if (error) throw error;

  const rows = (entries ?? []).map((e: any) => ({
    id: e.id,
    entry_number: e.entry_number,
    entry_date: e.entry_date,
    description: e.description,
    status: e.status,
    period_label: e.fiscal_periods?.period_label ?? "—",
    bu: e.business_units?.code ?? "—",
    total: (e.journal_entry_lines as { debit_amount: number }[]).reduce(
      (a, l) => a + Number(l.debit_amount),
      0
    ),
  }));

  return (
    <>
      <PageHeader
        title="Journal Entries"
        subtitle="Create, post, and review all general ledger transactions."
        right={
          <Link
            href="/journal-entries/new"
            className="px-4 py-2 rounded-lg bg-navy text-white text-sm font-semibold hover:bg-navy-800 transition"
          >
            New entry
          </Link>
        }
      />

      <Card>
        <CardHeader title="All entries" tag={{ label: `${(count ?? rows.length).toLocaleString("en-IN")} entries` }} />
        <CardBody className="p-0">
          {rows.length === 0 ? (
            <EmptyState
              title="No journal entries recorded"
              body="Create an entry to begin recording financial activity."
              cta={{ label: "New Entry", href: "/journal-entries/new" }}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>Entry</th>
                    <th>Date</th>
                    <th>Period</th>
                    <th>Vertical</th>
                    <th>Description</th>
                    <th>Status</th>
                    <th className="r">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/journal-entries/${r.id}`} className="text-navy font-semibold hover:underline">
                          {r.entry_number}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap text-ink-muted">{dayLabel(r.entry_date)}</td>
                      <td className="text-ink-muted">{r.period_label}</td>
                      <td><span className="pill pill-navy">{r.bu}</span></td>
                      <td className="max-w-[300px] truncate">{r.description}</td>
                      <td>
                        <span
                          className={`pill capitalize ${
                            r.status === "posted" ? "pill-green" : r.status === "draft" ? "pill-gold" : "pill-red"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="r"><Money v={r.total} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(count ?? 0) > SIZE && (
            <div className="flex items-center justify-between px-5 py-3 text-[12px] text-ink-muted">
              {page > 1 ? <Link href={`/journal-entries?page=${page - 1}`} className="font-semibold text-navy hover:underline">Newer</Link> : <span />}
              <span>Page {page} of {Math.ceil((count ?? 0) / SIZE)}</span>
              {page * SIZE < (count ?? 0) ? <Link href={`/journal-entries?page=${page + 1}`} className="font-semibold text-navy hover:underline">Older</Link> : <span />}
            </div>
          )}
        </CardBody>
      </Card>
    </>
  );
}
