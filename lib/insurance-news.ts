// lib/insurance-news.ts
// Server-side insurance news aggregation via Google News RSS (no API key).
// Fetched on the server with ISR-style revalidation so the Insurance Market
// page auto-publishes fresh headlines without any manual curation.

export type NewsItem = {
  title: string;
  link: string;
  source: string;
  publishedAt: string; // ISO
  region: "India" | "Global";
};

type Feed = {
  region: "India" | "Global";
  // Google News RSS search query (quoted phrases supported).
  query: string;
};

// Curated queries so the feed stays on-topic (insurance industry + regulation),
// split by region. Google News RSS needs no key and returns recent, ranked items.
const FEEDS: Feed[] = [
  { region: "India", query: "insurance India IRDAI OR insurer OR premium OR reinsurance" },
  { region: "Global", query: "insurance industry regulator OR reinsurance OR insurer earnings" },
];

function gnewsUrl(query: string): string {
  const q = encodeURIComponent(query);
  // hl/gl/ceid control language + edition; India + English for IN, US English for global.
  return `https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`;
}

// --- Tiny, dependency-free RSS parser (good enough for Google News RSS) ---

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, "").trim();
}

function pick(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decodeEntities(m[1]) : "";
}

function parseItems(xml: string, region: "India" | "Global"): NewsItem[] {
  const items: NewsItem[] = [];
  const re = /<item\b[\s\S]*?<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const block = m[0];
    const rawTitle = pick(block, "title");
    // Google News titles are "Headline - Source" AND carry a <source> tag.
    let title = stripTags(rawTitle);
    let source = pick(block, "source");
    if (title.includes(" - ")) {
      const idx = title.lastIndexOf(" - ");
      const suffix = title.slice(idx + 3).trim();
      if (!source) source = suffix;
      // Strip the trailing " - Source" that Google News appends to the title.
      if (!source || suffix.toLowerCase() === source.toLowerCase() || suffix.length <= 40) {
        title = title.slice(0, idx).trim();
      }
    }
    const link = pick(block, "link");
    const pub = pick(block, "pubDate");
    const publishedAt = pub ? new Date(pub).toISOString() : new Date().toISOString();
    if (title && link) {
      items.push({ title, link, source: source || "Google News", publishedAt, region });
    }
  }
  return items;
}

async function fetchFeed(feed: Feed): Promise<NewsItem[]> {
  try {
    const res = await fetch(gnewsUrl(feed.query), {
      // Revalidate hourly — auto-publishes fresh news without manual work.
      next: { revalidate: 3600 },
      headers: { "User-Agent": "Mozilla/5.0 (compatible; FinmindAI/1.0)" },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseItems(xml, feed.region).slice(0, 12);
  } catch {
    return [];
  }
}

export type InsuranceNews = {
  india: NewsItem[];
  global: NewsItem[];
  fetchedAt: string;
  live: boolean; // false when all feeds failed (fell back to nothing)
};

export async function getInsuranceNews(): Promise<InsuranceNews> {
  const results = await Promise.all(FEEDS.map(fetchFeed));
  const india = (results[0] ?? []).slice(0, 8);
  const global = (results[1] ?? []).slice(0, 8);
  return {
    india,
    global,
    fetchedAt: new Date().toISOString(),
    live: india.length + global.length > 0,
  };
}
