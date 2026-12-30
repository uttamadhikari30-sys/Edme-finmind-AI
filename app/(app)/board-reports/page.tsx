import { createClient } from "@/lib/supabase/server";
import { rowsOf } from "@/lib/supabase/rows";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import BoardReportsClient from "@/components/reports/board-reports-client";

export const dynamic = "force-dynamic";

export default async function BoardReportsPage() {
  const user = await requireUser();
  const supabase = createClient();

  const { data: membership, error: unread } = (await supabase
    .from("org_members")
    .select("org_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;

  const reports = rowsOf(await supabase
    .from("board_reports")
    .select("id, title, format, status, generated_at")
    .eq("org_id", membership.org_id)
    .order("generated_at", { ascending: false })
    .limit(20));

  return (
    <>
      <PageHeader
        title="Monthly Reports"
        subtitle="MIS reports in PowerPoint, PDF and Excel, prepared from the current ledger."
      />
      <BoardReportsClient orgId={membership.org_id} />

      <Card className="mt-4">
        <CardHeader title="Report History" tag={{ label: `${reports.length} ${reports.length === 1 ? "report" : "reports"}`, tone: "navy" }} />
        <CardBody className="p-0">
          {!reports.length ? (
            <EmptyState
              title="No reports have been generated"
              body="Select a report above to generate it from the current figures."
            />
          ) : (
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Format</th>
                  <th>Status</th>
                  <th>Generated</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r: any) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.title}</td>
                    <td><span className="pill pill-navy">{r.format.toUpperCase()}</span></td>
                    <td><span className={`pill ${r.status === "ready" ? "pill-green" : "pill-gold"}`}>{r.status === "ready" ? "Ready" : "In preparation"}</span></td>
                    <td className="text-ink-muted">{new Date(r.generated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>
    </>
  );
}
