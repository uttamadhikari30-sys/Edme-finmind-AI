import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import InsuranceMarketClient from "@/components/market/insurance-market-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { getInsuranceNews } from "@/lib/insurance-news";

// The headlines are read again at most every half hour.
export const revalidate = 1800;

export default async function InsuranceMarketPage() {
  const news = await getInsuranceNews();

  const positions = [
    { l: "Corporate", edme: 85, mkt: 72 },
    { l: "SME & MSME", edme: 72, mkt: 61 },
    { l: "Health", edme: 68, mkt: 58 },
    { l: "Retail/HNW", edme: 45, mkt: 52 },
    { l: "Motor", edme: 38, mkt: 49 },
  ];

  return (
    <>
      <PageHeader
        title="Insurance Market"
        subtitle="Industry intelligence for India and global markets: news, regulators and Edme's position"
      />

      {/* Live, region-aware intelligence: industry stats + auto news + regulators */}
      <InsuranceMarketClient
        india={[...news.regulator, ...news.india].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))}
        global={news.global}
        fetchedAt={news.fetchedAt}
        live={news.live}
      />

      {/* Edme-specific position vs market */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
        <Card className="lg:col-span-2">
          <CardHeader title="Edme Market Position" tag={{ label: "Score / 100" }} />
          <CardBody>
            <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {positions.map((p) => (
                <div key={p.l}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[12.5px]">
                    <span className="font-semibold text-ink">{p.l}</span>
                    <span className={`font-medium ${p.edme >= p.mkt ? "text-edgreen" : "text-edred"}`}>Edme {p.edme}% vs Mkt {p.mkt}%</span>
                  </div>
                  <div className="relative h-2 rounded-full bg-bg-alt">
                    <div className="h-full rounded-full" style={{ width: `${p.edme}%`, background: "var(--actual)" }} />
                    <div className="absolute -inset-y-1 w-[2px] bg-ink" style={{ left: `${p.mkt}%` }} title={`Market ${p.mkt}%`} />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-5 text-[12.5px] text-ink-subtle">
              Composite of: GWP share · client retention · new logo wins · pricing power · book quality.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Recommended Actions for Edme" tag={{ label: "AI Priorities" }} />
          <CardBody>
            <div className="space-y-4">
              <ActionCard
                title="Secure Q3 renewals"
                body="42% of corporate book renews Nov–Jan; Business Heads should begin client outreach early."
              />
              <ActionCard
                title="Strengthen retail and HNW capability"
                body="Edme is below market in retail/HNW (45% vs 52%); consider additional hiring."
              />
              <ActionCard
                title="Prepare for IRDAI Q1 compliance"
                body="Establish a working group with Legal and Compliance to implement the forthcoming disclosure norms."
              />
            </div>
          </CardBody>
        </Card>
      </div>

      {/* AI read of the live market — what it means for Edme's book */}
      <div className="mt-4">
        <AIInsightsCard
          page="insurance-market"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            focus: "India & global non-life insurance — growth lines, penetration gap, IRDAI conduct & solvency, reinsurance capacity",
            edme_position: positions.map((p) => `${p.l}: Edme ${p.edme} vs market ${p.mkt}`).join("; "),
            news_live: news.live,
          }}
        />
      </div>
    </>
  );
}

function ActionCard({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <div className="text-[13.5px] font-semibold text-ink">{title}</div>
      <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{body}</p>
    </div>
  );
}
