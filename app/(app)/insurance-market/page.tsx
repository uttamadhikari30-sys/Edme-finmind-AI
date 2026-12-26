import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import InsuranceMarketClient from "@/components/market/insurance-market-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { getInsuranceNews } from "@/lib/insurance-news";

// Revalidate the page hourly so auto-published news stays fresh.
export const revalidate = 3600;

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
        india={news.india}
        global={news.global}
        fetchedAt={news.fetchedAt}
        live={news.live}
      />

      {/* Edme-specific position vs market */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
        <Card className="lg:col-span-2">
          <CardHeader title="Edme Market Position" tag={{ label: "Score / 100", tone: "purple" }} />
          <CardBody>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              {positions.map((p) => {
                const good = p.edme >= p.mkt;
                return (
                  <div key={p.l}>
                    <div className="flex items-center mb-1">
                      <span className="text-[12px] font-semibold text-navy">{p.l}</span>
                      <span
                        className={`ml-auto text-[11px] font-bold ${good ? "text-edgreen" : "text-gold"}`}
                      >
                        Edme {p.edme}% vs Mkt {p.mkt}%
                      </span>
                    </div>
                    <div className="h-2 bg-bg-alt rounded relative overflow-hidden">
                      <div
                        className={`absolute inset-y-0 left-0 rounded ${
                          good
                            ? "bg-gradient-to-r from-edgreen to-emerald-400"
                            : "bg-gradient-to-r from-gold to-amber-400"
                        }`}
                        style={{ width: `${p.edme}%` }}
                      />
                      <div
                        className="absolute inset-y-0 w-px bg-edred"
                        style={{ left: `${p.mkt}%` }}
                        title={`Market ${p.mkt}%`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-4 text-[11px] text-ink-subtle italic">
              Composite of: GWP share · client retention · new logo wins · pricing power · book quality.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Recommended Actions for Edme" tag={{ label: "AI Priorities", tone: "purple" }} />
          <CardBody>
            <div className="space-y-3">
              <ActionCard
                tone="green"
                title="Secure Q3 renewals"
                body="42% of corporate book renews Nov–Jan; Business Heads should begin client outreach early."
              />
              <ActionCard
                tone="gold"
                title="Strengthen retail and HNW capability"
                body="Edme is below market in retail/HNW (45% vs 52%); consider additional hiring."
              />
              <ActionCard
                tone="red"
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
          title="FINMIND Market Intelligence"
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

function ActionCard({
  tone,
  title,
  body,
}: {
  tone: "green" | "red" | "gold";
  title: string;
  body: string;
}) {
  const cls = {
    green: "border-edgreen/25 bg-edgreen-50/40",
    red: "border-edred/25 bg-edred-50/40",
    gold: "border-gold/25 bg-gold-50/40",
  } as const;
  const titleColor = { green: "text-edgreen", red: "text-edred", gold: "text-gold" } as const;
  return (
    <div className={`rounded-xl border p-3 ${cls[tone]}`}>
      <div className={`text-[11.5px] font-bold uppercase tracking-wider ${titleColor[tone]}`}>{title}</div>
      <div className="text-[12px] text-ink-muted mt-1.5 leading-relaxed">{body}</div>
    </div>
  );
}
