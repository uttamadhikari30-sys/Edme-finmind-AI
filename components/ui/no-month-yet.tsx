import { Card, CardBody } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import PageHeader from "@/components/ui/page-header";

/** A year-to-date page before the first month of the year has its revenue and cost posted:
 *  there is nothing to compare yet, and zeros would read as a result. */
export default function NoMonthYet({ title, subtitle, body }: { title: string; subtitle: string; body: string }) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <Card><CardBody><EmptyState title="No month has been posted yet" body={body} /></CardBody></Card>
    </>
  );
}
