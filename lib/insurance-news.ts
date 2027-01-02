/** Headlines of the insurance market, India and world, from the public news search of Google (RSS, no key).
 *  The server reads them at most every half hour. Of several reports of one story the first is kept, and
 *  what is not market news (share tips, consumer stories) is left out. */

export type NewsItem = {
  title: string;
  link: string;
  source: string;
  publishedAt: string; // ISO
  region: "India" | "Global";
};

/** The last seven days only. */
const FEEDS: { region: NewsItem["region"]; query: string; edition: string }[] = [
  { region: "India", query: "insurance (IRDAI OR insurer OR broker OR reinsurance) when:7d", edition: "hl=en-IN&gl=IN&ceid=IN:en" },
  { region: "Global", query: "insurance (reinsurance OR insurer OR Lloyd's OR broker) when:7d", edition: "hl=en-GB&gl=GB&ceid=GB:en" },
];
/** Papers and trade journals, by a part of their name. */
const PRESS = /economic ?times|business ?standard|business ?line|hindu|mint|cnbc|moneycontrol|express|reuters|bloomberg|financial times|ft\.com|asia insurance|cafemutual|\bpti\b|ndtv|times of india|outlook|fortune|forbes|reinsurance news|artemis|insurance (journal|business|insider|times|day|post|asia)|the insurer|intelligent insurer|commercial risk|business insurance|lloyd|am best|s&p|swiss re|\baon\b|marsh|\bwtw\b|guy carpenter|captive|coverager|strategic risk/i;
const ASIDE = /price target|shares? .*(sold|bought|purchas|position|stake)|coverage on|\b(nyse|nasdaq|nse|bse|stocks?)\b|\bjobs?\b|vacanc|horoscope|webinar|podcast|sponsored|\bhow to\b|\btips\b|\bbest\b.*polic|\bbill (for|of)\b|refus\w+ (to )?pay|\b(widow|husband|wife|man|woman|family)\b/i;
const COMMON = new Set("insurance insurer insurers reinsurance reinsurer reinsurers irdai india indian general market markets industry global with from that this into over after amid says will its for and the new near your how why what are has have been more than their they under out group sector news year".split(" "));

const entity = (s: string) => s.replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, x ? 16 : 10) || 32))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
function pick(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  // The feed escapes a title that is escaped already.
  return m ? entity(entity(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"))).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim() : "";
}
/** A long headline ends at its colon: what follows is often cut off in the feed. */
const brief = (title: string) => { const head = title.split(/: | \| /)[0]; return title.length > 95 && head.length > 29 ? head : title; };
/** Some papers stand in the feed by their address. */
const named = (source: string) => (/economictimes/i.test(source) ? "The Economic Times" : source.replace(/^www\./i, "").replace(/\.(com|co\.in|in|bm|net)$/i, ""));

export function readNews(xml: string, region: NewsItem["region"]): NewsItem[] {
  const out: (NewsItem & { words: Set<string> })[] = [];
  for (const block of xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? []) {
    const from = pick(block, "source"), full = pick(block, "title"), link = pick(block, "link"), when = Date.parse(pick(block, "pubDate"));
    const title = from && full.endsWith(` - ${from}`) ? full.slice(0, -from.length - 3).trim() : full;
    if (!title || !/^https:\/\//.test(link) || !Number.isFinite(when) || !PRESS.test(from) || ASIDE.test(title)) continue;
    const words = new Set((title.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !COMMON.has(w)));
    const told = out.some((o) => { const both = [...words].filter((w) => o.words.has(w)).length; return both >= 2 && both / Math.min(words.size, o.words.size) >= 0.4; });
    if (!told) out.push({ title: brief(title), link, source: named(from), publishedAt: new Date(when).toISOString(), region, words });
  }
  return out.slice(0, 16).map(({ words: _, ...n }) => n).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

async function load({ region, query, edition }: (typeof FEEDS)[number]): Promise<NewsItem[]> {
  try {
    const res = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${edition}`, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0 (compatible; NewsReader/1.0)" } });
    return res.ok ? readNews(await res.text(), region) : [];
  } catch {
    return [];
  }
}

export type InsuranceNews = { india: NewsItem[]; global: NewsItem[]; fetchedAt: string; /** false when no headline could be read. */ live: boolean };

export async function getInsuranceNews(): Promise<InsuranceNews> {
  const [india, global] = (await Promise.all(FEEDS.map(load))).map((l) => l.slice(0, 8));
  return { india, global, fetchedAt: new Date().toISOString(), live: india.length + global.length > 0 };
}

/** "5 h ago", for a headline. */
export function ago(iso: string, now = Date.now()): string {
  const h = Math.max(0, Math.floor((now - Date.parse(iso)) / 36e5));
  return h < 1 ? "just now" : h < 24 ? `${h} h ago` : h < 48 ? "yesterday" : `${Math.floor(h / 24)} days ago`;
}
