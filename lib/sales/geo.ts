/**
 * Geographic distribution of market opportunity across Indian states.
 *
 * The new-business markets are national, so we spread each market's economics
 * over states by a base economic weight × a per-market-category skew (e.g. EV &
 * solar index to Gujarat/Rajasthan/TN, agri to MP/Punjab/UP, deep-tech to
 * Karnataka/TN). This makes each state's opportunity — and its top markets —
 * genuinely different when you click it. Pure / client-safe (no server imports).
 */

export type SegEcon = { name: string; pool: number; white?: boolean; revenue: number; cost: number; profit: number };

export type StateOpp = {
  state: string;
  pool: number;
  untapped: number; // white-space pool in the state
  revenue: number; // captured brokerage
  cost: number;
  profit: number;
  margin: number;
  topMarkets: { name: string; revenue: number; profit: number; white: boolean }[];
};

type Cat = "consumer" | "sme" | "energy" | "agri" | "workforce" | "specialty";

// Base economic weight per state (insurance-market proxy; normalised in code).
const STATE_BASE: Record<string, number> = {
  Maharashtra: 16, Karnataka: 11, "Tamil Nadu": 10, Delhi: 9, Gujarat: 8,
  "Uttar Pradesh": 7, Telangana: 6, "West Bengal": 5, Haryana: 4.5, Rajasthan: 4,
  Kerala: 4, "Andhra Pradesh": 3.5, "Madhya Pradesh": 3, Punjab: 3, Bihar: 2.5,
  Odisha: 2, Chandigarh: 1.5, Assam: 1.5, Goa: 1, Jharkhand: 1,
};

// Category of each market.
const CATEGORY_OF: Record<string, Cat> = {
  "Creator Economy": "consumer", "Women & Femtech Health": "consumer", "Pet & Companion Animal": "consumer",
  "Study-Abroad & Edtech": "consumer", "Esports & Gaming": "consumer", "Mental Health & Wellness": "consumer",
  "SME Embedded": "sme", "Cyber & UPI Scam": "sme", "Cold Chain & Perishables": "sme", "Distributor-AI": "sme",
  "EV & Rooftop Solar": "energy", "Green Hydrogen & BESS": "energy",
  "Climate & Parametric Agri": "agri",
  "Gig & Platform Workers": "workforce", "Senior & Elder Care": "workforce", "Migrant & Blue-Collar": "workforce",
  "Specialty / Parametric": "specialty", "Drone & Commercial UAV": "specialty",
  "Space & NewSpace": "specialty", "Semiconductor & Deep-Tech Fabs": "specialty",
};

// Per-category multipliers on specific states (default 1).
const SKEW: Record<Cat, Record<string, number>> = {
  consumer: { Karnataka: 1.8, Maharashtra: 1.6, Telangana: 1.6, Delhi: 1.5, "Tamil Nadu": 1.3, Kerala: 1.2 },
  sme: { Gujarat: 1.6, Maharashtra: 1.5, "Tamil Nadu": 1.4, Delhi: 1.3, Punjab: 1.3, Haryana: 1.2 },
  energy: { Gujarat: 2.2, Rajasthan: 2.2, "Tamil Nadu": 1.6, "Andhra Pradesh": 1.5, Karnataka: 1.4, Maharashtra: 1.2 },
  agri: { "Madhya Pradesh": 2.5, Punjab: 2.2, "Uttar Pradesh": 2.0, Rajasthan: 1.6, Maharashtra: 1.5, "Andhra Pradesh": 1.4 },
  workforce: { Bihar: 2.0, "Uttar Pradesh": 1.8, Maharashtra: 1.4, Delhi: 1.4, Kerala: 1.3, Jharkhand: 1.4 },
  specialty: { Karnataka: 1.8, "Tamil Nadu": 1.6, Gujarat: 1.5, Telangana: 1.5, Maharashtra: 1.4 },
};

const STATE_NAMES = Object.keys(STATE_BASE);

// Normalised weight vector per category (cached).
const weightCache = new Map<Cat, Record<string, number>>();
function weightsFor(cat: Cat): Record<string, number> {
  const hit = weightCache.get(cat);
  if (hit) return hit;
  const skew = SKEW[cat] ?? {};
  const raw: Record<string, number> = {};
  let sum = 0;
  for (const s of STATE_NAMES) {
    raw[s] = STATE_BASE[s] * (skew[s] ?? 1);
    sum += raw[s];
  }
  for (const s of STATE_NAMES) raw[s] = raw[s] / sum;
  weightCache.set(cat, raw);
  return raw;
}

/** Spread per-market economics across states; returns ranked state opportunities. */
export function distributeOpportunity(rows: SegEcon[]): StateOpp[] {
  const acc: Record<string, StateOpp> = {};
  for (const s of STATE_NAMES) {
    acc[s] = { state: s, pool: 0, untapped: 0, revenue: 0, cost: 0, profit: 0, margin: 0, topMarkets: [] };
  }
  const marketByState: Record<string, { name: string; revenue: number; profit: number; white: boolean }[]> = {};
  for (const s of STATE_NAMES) marketByState[s] = [];

  for (const r of rows) {
    const cat = CATEGORY_OF[r.name] ?? "sme";
    const w = weightsFor(cat);
    for (const s of STATE_NAMES) {
      const f = w[s];
      if (f <= 0) continue;
      const rev = r.revenue * f;
      acc[s].pool += r.pool * f;
      acc[s].untapped += (r.white ? r.pool : 0) * f;
      acc[s].revenue += rev;
      acc[s].cost += r.cost * f;
      acc[s].profit += r.profit * f;
      marketByState[s].push({ name: r.name, revenue: rev, profit: r.profit * f, white: !!r.white });
    }
  }

  for (const s of STATE_NAMES) {
    acc[s].margin = acc[s].revenue > 0 ? acc[s].profit / acc[s].revenue : 0;
    acc[s].topMarkets = marketByState[s].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }
  return Object.values(acc).sort((a, b) => b.revenue - a.revenue);
}
