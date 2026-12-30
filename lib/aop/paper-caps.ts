/** The most a broker could earn on each product under the IRDAI consultation paper
 *  "Recalibrating Economics of Insurance Distribution" of 23 September 2026, Part 1,
 *  Box 4A, column "Distribution Entities". It is a proposal, not a rule in force: when
 *  IRDAI issues the final regulations, change the figures here and every plan that still
 *  follows the paper is worked out again when it is opened and saved. */
type Cap = { renewal: number; fresh: number; /** The most in rupees. */ limit?: number; note?: string };

export const PAPER_CAPS: Record<string, Cap> = {
  GMC: { renewal: 2.5, fresh: 2.5, limit: 1e7, note: "Up to ₹1 Cr per policy" },
  GPA: { renewal: 10, fresh: 10 },
  LIAB: { renewal: 10, fresh: 10 },
  MISC: { renewal: 10, fresh: 10 },
  // Not named in the paper. "Miscellaneous, corporate and group" covers all but engineering.
  WC: { renewal: 10, fresh: 10, note: "Taken as Miscellaneous, corporate and group" },
  MARINE: { renewal: 10, fresh: 10 },
  // A renewal is an insured vehicle already on the road ("old" in the paper).
  MOTOR: { renewal: 10, fresh: 5, note: "Own damage cap. Third party is 2.5% on old vehicles and nil on new" },
  FIRE: { renewal: 7.5, fresh: 7.5, note: "Sum insured up to ₹500 Cr. Above that the cap is 6.25%, then 5%" },
  ENGG: { renewal: 7.5, fresh: 7.5, note: "Sum insured up to ₹500 Cr. Above that the cap is 6.25%, then 5%" },
};

type Line = { product: string; basis: string; planned_premium: number; brokerage_pct: number; irdai_pct?: number; /** null: many clients on one line. */ client_id?: string | null };

/** The change in a line's brokerage rate that brings it down to the paper's cap, in
 *  percent of the rate (15% down to 10% is −33.33). A rate within the cap stays. */
export function paperPct(l: Line): number {
  const cap = PAPER_CAPS[l.product?.toUpperCase()], rate = Number(l.brokerage_pct) || 0, premium = Number(l.planned_premium) || 0;
  if (!cap || rate <= 0) return 0;
  let most = l.basis === "new" ? cap.fresh : cap.renewal;
  // The limit in rupees is for one policy, so it says nothing about many clients together.
  if (cap.limit && premium > 0 && l.client_id !== null) most = Math.min(most, (cap.limit / premium) * 100);
  return most >= rate ? 0 : Math.round((most / rate - 1) * 10000) / 100;
}

/** Whether a line still follows the paper, or someone has entered their own percentage. */
export const followsPaper = (l: Line) => Math.abs((Number(l.irdai_pct) || 0) - paperPct(l)) < 0.005;
