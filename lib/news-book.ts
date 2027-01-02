/** What a headline has to do with our own book. The headlines come from the public feed as they are and are compared here, on
 *  the page, with figures it already holds: nothing about the company goes out to look for news. */
import { dayLabel } from "@/lib/dept-costs/timeline";
import type { NewsItem } from "@/lib/insurance-news";
import { NO_CLIENT, type Renewal } from "@/lib/path-to-aop";

export type Meaning = { /** In a few words, before the amount. */ text: string; amount?: number; /** What to do about it. */ todo: string; href?: string };
/** Names with their revenue to date, the largest first. */
type Ranked = [string, number][];

/** What a headline is about, the line of ours it touches, and what to do with it. */
const TOPICS: { about: RegExp; line: RegExp; todo: string; /** One that a broker can add. */ fresh?: boolean }[] = [
  { about: /\bcyber|ransomware|data breach/i, line: /cyber/i, fresh: true, todo: "Send the story to clients with liability cover, and ask what a week without their systems would cost." },
  { about: /\bsurety|bank guarantee/i, line: /surety|bond/i, fresh: true, todo: "Ask contractors which bank guarantees they have given; a surety bond frees that credit." },
  { about: /trade credit|credit insurance/i, line: /credit/i, fresh: true, todo: "Ask exporters who their five largest buyers are, and quote on those." },
  { about: /parametric/i, line: /parametric|weather/i, fresh: true, todo: "Show it to clients whose sales depend on rain or heat." },
  { about: /\bhealth\b|mediclaim|hospitals?\b|cashless|medical/i, line: /health|mediclaim|medical/i, todo: "Tell HR heads what changes for their members before they read it elsewhere." },
  { about: /personal accident/i, line: /personal accident/i, todo: "Add it to the group health renewal." },
  { about: /\bterm (life|plan|insurance)|group life|(?<!\b(hdfc|sbi|max|tata aia|bajaj|kotak|japan) )life insur/i, line: /\blife\b|\bterm\b/i, fresh: true, todo: "Offer it with the group health renewal." },
  { about: /\bmotor\b|vehicle|\bfleet|third[- ]party|\bcars?\b|traffic|driving/i, line: /motor|fleet/i, todo: "Call clients with a fleet before their renewal." },
  { about: /\bmarine\b|cargo|shipping|freight|\bvessels?\b|\bports?\b|red sea|hormuz/i, line: /marine|cargo/i, todo: "Ask clients with shipments on that route whether their cover still holds." },
  { about: /workmen|workers'? comp|labou?r codes?/i, line: /workmen|workers/i, todo: "Compare the workers on site with the number that is covered today." },
  { about: /engineering|infrastructure|construction|contractors?\b|solar|data cent(re|er)/i, line: /engineer/i, todo: "Ask for the projects that begin in the next six months." },
  { about: /liabilit|\bd&o\b|directors|indemnity|class action/i, line: /liabil/i, todo: "Send it to clients with outside directors or foreign contracts." },
  { about: /\bfire\b|\bpropert(y|ies)\b|catastrophe|nat[- ]?cat/i, line: /fire|propert/i, todo: "Compare the sum insured with today's cost of rebuilding at the next renewal." },
];
/** What the economy does to clients, by the line of ours that covers it. */
const ECONOMY: typeof TOPICS = [
  { about: /\bwar\b|red sea|hormuz|sanction/i, line: /marine|cargo/i, todo: "Ask clients with shipments through the region whether their war risk cover still holds." },
  { about: /\b(ex|im)port|tariff|trade deal|customs/i, line: /marine|cargo/i, todo: "Ask exporters and importers for this year's turnover; their marine cover follows it." },
  { about: /(auto|car|vehicle) sales/i, line: /motor|fleet/i, todo: "Ask clients which vehicles they have added since the last renewal." },
  { about: /rupee|dollar|forex/i, line: /engineer|fire|propert/i, todo: "Compare the sum insured of imported machinery with today's exchange rate." },
  { about: /inflation|\bprices\b/i, line: /fire|propert/i, todo: "Compare the sum insured with today's cost of rebuilding at the next renewal." },
  { about: /\bgdp\b|growth|infrastructure|capex|investment/i, line: /engineer/i, todo: "Ask for the projects that begin in the next six months." },
];
/** Headlines that change how a broker earns or works. The first that fits is used. */
const RULES: { about: RegExp; text: string; todo: string; href?: string }[] = [
  { about: /commission|brokerage|distribution|intermediar|remuneration|pay-?outs?\b|expenses? of management|\beom\b/i, text: "Could change your brokerage", todo: "See what the consultation paper does to next year's AOP.", href: "/aop-management-pl" },
  { about: /^(?!.*(cancel|revok|suspend|broker|agent))(?=.*(registration|licen[cs]es?\b|new (general |life |health )?insurers?\b|to (start|commence|enter)|\d(th|st|nd|rd) (general|life|health) insurer)).*insur/i, text: "One more insurer to place business with", todo: "Ask for its products and terms before others do." },
  { about: /(penalt|\bfines?\b|show[- ]cause).*(insur|brok|agent)|(impos|slap|lev(y|ies)).*(penalt|\bfine)/i, text: "A rule to check at home", todo: "Ask Legal and Compliance whether the same point is in order here." },
  { about: /claims?\b|grievance|mis-?selling|disclosure|policy wording|bima bharosa|bima sugam/i, text: "Changes what clients may expect", todo: "Check your proposal forms, letters and claims follow-up against it." },
  { about: /^.{0,12}\b(marsh|aon|wtw|howden|gallagher|lockton|policybazaar|insurance ?dekho|turtlemint)\b.*(acqui|\bbuys|opens|launch|hires|appoint|raises|merge)/i, text: "A competitor on the move", todo: "Ask the Business Heads which of their clients it could call." },
  { about: /^(?!.*\b(demand|notice|appeal)\b).*\b(gst|tax)\b/i, text: "Changes what a client pays", todo: "Tell clients with a renewal this quarter." },
  { about: /rates? (soften|harden|fall|rise|drop|declin)|(soft|hard)(er|ening)? market|premiums? (fall|rise|drop|declin|soften)|renewals? (rates|pricing)/i, text: "Moves the price of your renewals", todo: "Use it in the next renewal talks with insurers." },
];

/** What the headline means for us: first the line of business it touches, with what we earn from it, then the rules above.
 *  `economy`: it is not about insurance. */
export function meaningOf(title: string, products: Ranked, full: boolean, economy = false): Meaning | undefined {
  const rule = economy ? undefined : RULES.find((r) => r.about.test(title)), topic = (economy ? ECONOMY : TOPICS).find((t) => t.about.test(title));
  if (rule?.href) return { text: rule.text, todo: rule.todo, href: full ? rule.href : undefined };
  if (topic) {
    const own = products.find(([name]) => topic.line.test(name));
    if (own) return { text: `Your ${own[0]} revenue to date`, amount: own[1], todo: topic.todo, href: full ? `/sales-map?line=${encodeURIComponent(own[0])}` : "/clients" };
    if (topic.fresh && products.length) return { text: "A line you do not sell yet", todo: topic.todo, href: full ? "/market-opportunity/product-lab" : undefined };
  }
  return rule && { text: rule.text, todo: rule.todo };
}

/** Cities and short forms that stand for a state in a headline. Capitals count for the short forms: "UP", not "up". */
const PLACES: Record<string, RegExp> = {
  Maharashtra: /Mumbai|Pune|Nagpur|Thane|Nashik|Vidarbha|Marathwada/, Karnataka: /Bengaluru|Bangalore|Mysuru|Mangaluru/, "Tamil Nadu": /Chennai|Coimbatore|Madurai/, Telangana: /Hyderabad/, "West Bengal": /Kolkata|Darjeeling|Howrah/,
  Gujarat: /Ahmedabad|Surat|Vadodara|Rajkot|Kutch|Saurashtra/, Rajasthan: /Jaipur|Jodhpur|Udaipur|Kota\b/, "Uttar Pradesh": /\bUP\b|Lucknow|Noida|Kanpur|Varanasi|Agra\b|Meerut|Ghaziabad/, Haryana: /Gurugram|Gurgaon|Faridabad/, Kerala: /Kochi|Thiruvananthapuram|Wayanad|Idukki/,
  "Andhra Pradesh": /Visakhapatnam|Vizag|Vijayawada|Tirupati/, Odisha: /Bhubaneswar|Cuttack|Puri\b/, Bihar: /Patna/, Assam: /Guwahati/, "Madhya Pradesh": /\bMP\b|Bhopal|Indore|Gwalior|Rewa\b/, "Himachal Pradesh": /Himachal|Shimla|Manali|Kullu/, Uttarakhand: /Dehradun|Joshimath|Kedarnath/,
  Punjab: /Ludhiana|Amritsar|Jalandhar/, "Jammu and Kashmir": /J&K|Kashmir|Srinagar/, Chhattisgarh: /Raipur/, Jharkhand: /Ranchi|Jamshedpur/, Goa: /Panaji/, Delhi: /\bNCR\b/,
};
const names = (title: string, state: string) => new RegExp(`\\b${state}\\b`, "i").test(title) || !!PLACES[state]?.test(title);
const SLOW = /\bfog|cold wave|snow/i;

export type Warning = { item: NewsItem; state: string; revenue: number; todo: string };
/** The newest warning for each state we earn in, the largest of them first. */
export function warningsFor(items: NewsItem[], states: Ranked, most = 3): Warning[] {
  const used = new Set<string>();
  return states.flatMap(([state, revenue]): Warning[] => {
    const item = revenue > 0 ? items.find((n) => names(n.title, state) && !used.has(n.link)) : undefined;
    if (!item) return [];
    used.add(item.link);
    return [{ item, state, revenue, todo: SLOW.test(item.title) ? "Warn clients with fleets and shipments there; delays and collisions bring the claims." : "Call clients with fire, property and engineering cover there, and tell them how to report a claim." }];
  }).slice(0, most);
}

export type Due = { count: number; amount: number; /** The last of these days. */ until: string; largest?: { client: string; amount: number } };
/** Open renewals of the next seven days. */
export function dueSoon(renewals: Renewal[], today: string, days = 7): Due | undefined {
  const until = new Date(Date.parse(today) + days * 864e5).toISOString().slice(0, 10), soon = renewals.filter((r) => r.status === "open" && r.expiry >= today && r.expiry <= until);
  if (!soon.length) return undefined;
  const by = new Map<string, number>();
  for (const r of soon) if (r.client !== NO_CLIENT) by.set(r.client, (by.get(r.client) ?? 0) + r.amount);
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  return { count: soon.length, amount: soon.reduce((t, r) => t + r.amount, 0), until: dayLabel(until), largest: top && { client: top[0], amount: top[1] } };
}
