/** Headlines of the insurance market, India and world, of the economy, and of insurers and brokers, from the public
 *  news search of Google (RSS, no key). The server reads them at most every half hour. Of several reports of one
 *  story the first is kept, and what is not market news (share tips, consumer stories) is left out. What a headline
 *  has to do with the company's own book is worked out on the page (lib/news-book.ts). */

export type NewsItem = {
  title: string;
  link: string;
  source: string;
  publishedAt: string; // ISO
  region: "India" | "Global";
};

const IN = "hl=en-IN&gl=IN&ceid=IN:en", GB = "hl=en-GB&gl=GB&ceid=GB:en";
/** The last seven days: the regulator, the market in India, the market elsewhere, and insurers and brokers; and of today and
 *  yesterday the economy and the weather warnings. */
const FEEDS = {
  regulator: { region: "India", query: "IRDAI when:7d", edition: IN },
  india: { region: "India", query: "insurance (insurer OR broker OR reinsurance OR premium) -IRDAI when:7d", edition: IN },
  global: { region: "Global", query: "insurance (reinsurance OR insurer OR Lloyd's OR broker) when:7d", edition: GB },
  markets: { region: "India", query: '(RBI OR rupee OR inflation OR GDP OR exports OR "crude oil" OR "interest rates" OR "GST collection") (India OR economy) when:2d', edition: IN },
  // The period stands first here: at the end of a long search it is not read.
  insurers: { region: "India", query: 'when:7d ("ICICI Lombard" OR "HDFC Ergo" OR "Bajaj General" OR "Tata AIG" OR "New India Assurance" OR "Star Health" OR "Go Digit" OR "SBI General" OR "HDFC Life" OR "Jio Allianz" OR "general insurers" OR "life insurers")', edition: IN },
  brokers: { region: "India", query: 'when:7d (broker OR insurance) (Marsh OR Aon OR WTW OR Gallagher OR Howden OR Lockton OR Policybazaar OR Turtlemint OR InsuranceDekho OR "insurance brokers")', edition: IN },
  weather: { region: "India", query: '(cyclone OR flood OR earthquake OR landslide OR cloudburst OR hailstorm OR "heavy rain" OR "cold wave" OR heatwave) (IMD OR India) alert when:2d', edition: IN },
} satisfies Record<string, { region: NewsItem["region"]; query: string; edition: string }>;
const DAY = 864e5;
/** Papers and trade journals, by a part of their name. */
const PRESS = /economic ?times|business ?standard|business ?line|hindu|\b(live)?mint\b|cnbc|moneycontrol|express|reuters|bloomberg|financial times|ft\.com|asia insurance|cafemutual|\bpti\b|ndtv|times of india|outlook|fortune|forbes|reinsurance news|artemis|insurance (journal|business|insider|times|day|post|asia)|the insurer|intelligent insurer|commercial risk|business insurance|lloyd|am best|s&p|swiss re|\baon\b|marsh|\bwtw\b|guy carpenter|captive|coverager|strategic risk/i;
const ASIDE = /price target|shares? .*(sold|bought|purchas|position|stake)|coverage on|\b(nyse|nasdaq|nse|bse|stocks?)\b|\bjobs?\b|vacanc|horoscope|webinar|podcast|sponsored|\bhow to\b|\btips\b|\bbest\b.*polic|\bbill (for|of)\b|refus\w+ (to )?pay|(told|ordered) to pay|\b(widow|husband|wife|man|woman|family)\b|in memoriam|who died/i;
/** What the papers write for savers, traders and listeners. */
const DAILY = /audio|briefing|holidays?\b|predict|trading|to buy\b|\bsell\b|gainers|dividend|monthly results|recommend|of the week|\b(check|guide|explain\w*|experts?|analysts?)\b|here'?s|(gold|silver) (price|rate|loan)|personal loan|credit card|\bemi\b|hiring|\bnotes\b/i;
const BROKER = /\bbrok(er|ers|ing)\b|\bmarsh\b|\baon\b|\bwtw\b|\bhowden\b|gallagher|lockton|policybazaar|insurance ?dekho|turtlemint/i;
/** About one company: what it earns, buys and launches, and who leads it. */
const FIRM = /\b(profits?|earnings|results|revenues?|net (income|premium)|q[1-4]|ipo|listing|acqui\w+|merge\w*|takeover|stake|appoint\w*|joint venture|jv|ceo|chair(man|person|woman)|partners? with|tax demand)\b|^[^:]*\bnames\b/i;
/** What a headline on the economy is about: one of each will do. */
const SUBJECT = /\bwar\b|\bgst\b|\boil\b|crude|rupee|forex|inflation|\bgdp\b|growth|exports?|tariff|bonds?\b|repo|interest rates?|\brbi\b/i;
const COMMON = new Set("insurance insurer insurers reinsurance reinsurer reinsurers irdai india indian general market markets industry global with from that this into over after amid says will its for and the new near your how why what are has have been more than their they under out group sector news year".split(" "));

const entity = (s: string) => s.replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, x ? 16 : 10) || 32))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
function pick(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  // The feed escapes a title that is escaped already.
  return m ? entity(entity(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"))).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim() : "";
}
/** A long headline ends at its colon, or after a whole word: what follows is often cut off in the feed. */
const brief = (title: string) => { const head = title.split(/: | \| /)[0]; return title.length <= 95 ? title : head.length > 29 && head !== title ? head : title.length > 100 ? `${title.slice(0, 101).replace(/[\s,;.–-]*\s\S*$/, "")}…` : title; };
/** A headline out of a numbered list. */
const unnumbered = (title: string) => title.replace(/^\d{1,2}\.\s+/, "");
/** Some papers stand in the feed by their address. */
const named = (source: string) => (/economictimes/i.test(source) ? "The Economic Times" : source.replace(/^www\./i, "").replace(/\.(com|co\.in|in|bm|net)$/i, ""));

/** The words that say something, without their endings: "reform" and "reforms" are one. */
const wordsOf = (title: string) => new Set((title.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.slice(0, 5)));
/** Two reports of one story share a good part of them. */
const same = (a: Set<string>, b: Set<string>) => { const both = [...a].filter((w) => b.has(w)).length; return both >= 2 && both / Math.min(a.size, b.size) >= 0.3; };
/** One list without what the other one tells already. */
const without = (list: NewsItem[], told: NewsItem[]) => list.filter((n) => { const words = wordsOf(n.title); return !told.some((t) => same(words, wordsOf(t.title))); });

/** `each`: keep every report. Two warnings share their words and still speak of different places. `since`: nothing older. */
export function readNews(xml: string, region: NewsItem["region"], each = false, since = 0): NewsItem[] {
  const out: (NewsItem & { words: Set<string> })[] = [];
  for (const block of xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? []) {
    const from = pick(block, "source"), full = pick(block, "title"), link = pick(block, "link"), when = Date.parse(pick(block, "pubDate"));
    const title = unnumbered(from && full.endsWith(` - ${from}`) ? full.slice(0, -from.length - 3).trim() : full);
    if (!title || !/^https:\/\//.test(link) || !(when >= since) || !PRESS.test(from) || ASIDE.test(title)) continue;
    const words = wordsOf(title);
    if (each || !out.some((o) => same(words, o.words))) out.push({ title: brief(title), link, source: named(from), publishedAt: new Date(when).toISOString(), region, words });
  }
  return out.slice(0, each ? 40 : 16).map(({ words: _, ...n }) => n).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

async function load(feed: keyof typeof FEEDS): Promise<NewsItem[]> {
  const { region, query, edition } = FEEDS[feed];
  try {
    const res = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${edition}`, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0 (compatible; NewsReader/1.0)" } });
    return res.ok ? readNews(await res.text(), region, feed === "weather", Date.now() - 8 * DAY) : [];
  } catch {
    return [];
  }
}

export type InsuranceNews = { /** What the regulator does. */ regulator: NewsItem[]; india: NewsItem[]; global: NewsItem[]; /** The economy. */ markets: NewsItem[]; /** Results and news of insurers and brokers. */ companies: NewsItem[]; /** Warnings for any part of India. */ weather: NewsItem[]; fetchedAt: string; /** false when no headline could be read. */ live: boolean };

export async function getInsuranceNews(): Promise<InsuranceNews> {
  const [regulator, market, world, economy, insurers, brokers, weather] = await Promise.all((["regulator", "india", "global", "markets", "insurers", "brokers", "weather"] as const).map(load));
  const first = regulator.slice(0, 6), one = (n: NewsItem) => FIRM.test(n.title), not = (n: NewsItem) => !one(n);
  const india = without(market.filter(not), first).slice(0, 8), global = without(world.filter(not), [...first, ...india]).slice(0, 8), told = [...first, ...india, ...global];
  // A broker stands at the beginning of a headline about itself; elsewhere it is quoted on the market.
  const own = (n: NewsItem) => one(n) || BROKER.test(n.title.slice(0, 24)), few = (list: NewsItem[], most: number) => without(list.filter((n) => !DAILY.test(n.title)), told).slice(0, most);
  const companies = [...few(insurers, 5), ...few(brokers.filter(own), 4), ...few([...market, ...world].filter(one), 4)].reduce<NewsItem[]>((list, n) => [...list, ...without([n], list)], []).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 8);
  const subject = (n: NewsItem) => SUBJECT.exec(n.title)?.[0].toLowerCase(), markets = without(economy.filter((n) => !DAILY.test(n.title)), [...told, ...companies]).filter((n, i, all) => subject(n) && all.findIndex((x) => subject(x) === subject(n)) === i).slice(0, 6);
  return { regulator: first, india, global, markets, companies, weather, fetchedAt: new Date().toISOString(), live: first.length + india.length + global.length > 0 };
}

/** "5 h ago", for a headline. */
export function ago(iso: string, now = Date.now()): string {
  const h = Math.max(0, Math.floor((now - Date.parse(iso)) / 36e5));
  return h < 1 ? "just now" : h < 24 ? `${h} h ago` : h < 48 ? "yesterday" : `${Math.floor(h / 24)} days ago`;
}
