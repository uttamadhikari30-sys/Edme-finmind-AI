"use client";

import { useCallback, useEffect, useState } from "react";
import { Run } from "@/components/dashboard/bands";
import Popup from "@/components/ui/popup";
import type { Idea } from "@/lib/ideas";
import { ago, type InsuranceNews, type NewsItem } from "@/lib/insurance-news";
import { dueSoon, meaningOf, warningsFor, type Meaning } from "@/lib/news-book";
import type { Renewal } from "@/lib/path-to-aop";

/** Where a line comes from. */
type Tag = "IRDAI" | "India" | "Global" | "Market" | "Company" | "Weather" | "Renewals" | "Idea";
type Item = { key: string; tag: Tag; title: string; note: string; /** The article. */ href?: string; /** Opens the place where to act. */ go?: () => void; /** The reason, or what to do. */ why?: string; /** What it means for us. */ own?: Meaning; /** The note is an amount to win. */ gain?: boolean };
const REFRESH = 30 * 60e3;
/** The parts in their order, each with its colour. The band runs through all of them in every round, and each round has new
 *  lines: this many of a part, its kinds in turn, and at most so many of a kind. The list behind the name has every line. */
const PARTS: { name: string; color: string; lines: number; kinds: [Tag, number][] }[] = [
  { name: "Insurance", color: "var(--ink-text)", lines: 3, kinds: [["IRDAI", 9], ["India", 9], ["Global", 9]] },
  { name: "Market", color: "var(--orange)", lines: 2, kinds: [["Market", 9]] },
  { name: "Companies", color: "var(--purple)", lines: 2, kinds: [["Company", 9]] },
  { name: "Edme Business", color: "var(--green)", lines: 3, kinds: [["Renewals", 1], ["Weather", 2], ["Idea", 9]] },
], ROUNDS = 3;
/** What the kinds of a part are called in the list. */
const KIND: Partial<Record<Tag, string>> = { IRDAI: "IRDAI", India: "India", Global: "World", Renewals: "Renewals of this week", Weather: "Weather where your clients are", Idea: "Ideas for revenue and EBITDA" };

/** The headlines: first the insurance market with its regulator, then the economy, then insurers and brokers, each with what
 *  it means for the company's own book. Its own business comes last: the renewals of this week, the weather warnings for the
 *  states it earns in, and what it can do next. Each part begins with its name. A headline opens the article, all else the
 *  place where to act, and the name of the band the whole list. */
export default function NewsBand({ ideas, products, states, renewals, today, full, money, act, go }: {
  ideas: Idea[]; /** Revenue to date by line of business and by state, the largest first. */ products: [string, number][]; states: [string, number][]; /** Those that are still to be renewed. */ renewals: Renewal[]; today: string; /** This login opens every page. */ full: boolean;
  money: (v: number) => string; /** Opens an idea. */ act: (i: Idea) => void; go: (href: string) => void;
}) {
  const [news, setNews] = useState<InsuranceNews | null>(null), [asked, setAsked] = useState(false), [open, setOpen] = useState(false), close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    let here = true;
    const load = () => fetch("/api/news").then((r) => (r.ok ? r.json() : null)).then((n: InsuranceNews | null) => { if (here && n?.live) setNews(n); }).catch(() => {}).finally(() => here && setAsked(true));
    void load();
    const again = setInterval(load, REFRESH);
    return () => { here = false; clearInterval(again); };
  }, []);

  const stories = (tag: Tag, list?: NewsItem[]) => (list ?? []).map((n): Item => ({ key: n.link, tag, title: n.title, note: `${n.source}, ${ago(n.publishedAt)}`, href: n.link, own: meaningOf(n.title, products, full, tag === "Market") }));
  const due = dueSoon(renewals, today);
  const lists: Record<Tag, Item[]> = {
    IRDAI: stories("IRDAI", news?.regulator), India: stories("India", news?.india), Global: stories("Global", news?.global), Market: stories("Market", news?.markets), Company: stories("Company", news?.companies),
    Weather: warningsFor(news?.weather ?? [], states).map((w) => ({ key: w.item.link, tag: "Weather", title: w.item.title, note: `${w.item.source}, ${ago(w.item.publishedAt)}`, href: w.item.link, own: { text: `You earn in ${w.state}, to date`, amount: w.revenue, todo: w.todo, href: full ? `/sales-map?state=${encodeURIComponent(w.state)}` : undefined } })),
    Renewals: due ? [{ key: "due", tag: "Renewals", title: `${due.count.toLocaleString("en-IN")} ${due.count === 1 ? "renewal falls" : "renewals fall"} due by ${due.until}`, note: `${money(due.amount)} of brokerage`, why: due.largest ? `The largest is ${due.largest.client}, ${money(due.largest.amount)}.` : undefined, go: () => go("/renewal-radar") }] : [],
    Idea: ideas.map((i) => ({ key: i.id, tag: "Idea", title: i.title, note: i.amount ? `${money(i.amount)} ${i.what}` : i.kind, why: i.why, go: () => act(i), gain: !!i.amount })),
  };
  const parts = PARTS.map((p) => { const rows = p.kinds.map(([tag, most]) => lists[tag].slice(0, most)); return { ...p, items: Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, k) => rows.flatMap((r) => r[k] ?? [])).flat() }; }).filter((p) => p.items.length);
  const run = Array.from({ length: ROUNDS }, (_, r) => parts.map((p, k) => ({ key: `${r} ${p.name}`, name: p.name, nr: k + 1, color: p.color, tags: p.kinds.length > 1, items: p.items.slice(r * p.lines, (r + 1) * p.lines) })).filter((p) => p.items.length)).flat(), items = run.flatMap((p) => p.items);
  const tint = (color: string) => ({ "--part": color }) as React.CSSProperties, meaning = (m: Meaning) => `${m.text}${m.amount ? `: ${money(m.amount)}` : ""}`;
  const line = (i: Item, p: (typeof run)[number], again = false) => {
    const rest = { title: i.why ?? i.title, tabIndex: again ? -1 : undefined };
    return (
      <li key={i.key} style={tint(p.color)}>
        {p.tags && <em>{i.tag}</em>}{i.href ? <a href={i.href} target="_blank" rel="noopener noreferrer" {...rest}>{i.title}</a> : <button type="button" onClick={i.go} {...rest}>{i.title}</button>}<span>{i.note}</span>
        {i.own && (i.own.href ? <button type="button" data-own onClick={() => go(i.own!.href!)} title={i.own.todo} tabIndex={again ? -1 : undefined}>{meaning(i.own)}</button> : <span data-own title={i.own.todo}>{meaning(i.own)}</span>)}
      </li>
    );
  };
  const LINK = "text-left text-[14px] font-semibold leading-snug text-ink hover:text-navy hover:underline";
  const column = (...names: string[]) => (
    <div className="min-w-0 space-y-6">
      {parts.map((p, k) => names.includes(p.name) && (
        <section key={p.name} aria-label={p.name} style={tint(p.color)}>
          <h4 className="fm-news-part border-b border-[var(--border)] pb-2 font-serif text-[17px] font-semibold"><i>{k + 1}</i>{p.name}</h4>
          {p.kinds.map(([kind]) => lists[kind].length > 0 && <div key={kind}>{KIND[kind] && <h5 className="mt-3 text-[13px] font-semibold text-ink-muted">{KIND[kind]}</h5>}<ul className="divide-y divide-[var(--border-2)]">
            {lists[kind].map((i) => (
              <li key={i.key} className="py-2.5">
                {i.href ? <a href={i.href} target="_blank" rel="noopener noreferrer" className={LINK}>{i.title}</a> : <button type="button" onClick={() => { close(); i.go!(); }} className={LINK}>{i.title}</button>}
                {i.why && <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">{i.why}</p>}
                <p className={i.gain ? "mt-0.5 text-[13px] font-semibold text-edgreen" : "mt-0.5 text-[12.5px] text-ink-subtle"}>{i.note}</p>
                {i.own && <p className="mt-1.5 border-l-2 border-navy pl-2.5 text-[13px] leading-snug text-ink-muted">{i.own.href ? <button type="button" onClick={() => { close(); go(i.own!.href!); }} className="font-semibold text-navy hover:underline">{meaning(i.own)}</button> : <b className="font-semibold text-ink">{meaning(i.own)}</b>}<br />{i.own.todo}</p>}
              </li>
            ))}
          </ul></div>)}
        </section>
      ))}
    </div>
  );
  if (asked && !items.length) return null;
  return (
    <>
      <Run name="News" tip="Show all headlines and ideas" period="Last 7 days" label="News" choose={() => setOpen(true)} seconds={run.length * 2 + items.reduce((t, i) => t + (i.title.length + i.note.length + (i.own ? meaning(i.own).length : 0)) * 0.13 + 2, 0)}>
        {(again) => (asked ? run.flatMap((p) => [<li key={p.key} data-head style={tint(p.color)}><i>{p.nr}</i><strong>{p.name}</strong></li>, ...p.items.map((i) => line(i, p, again))]) : !again && <li><span>Reading the market news…</span></li>)}
      </Run>
      {open && (
        <Popup title="News" sub={`${news ? "Headlines of the last seven days, renewed every half hour." : "The headlines are not available at the moment."} What they mean for you, and the ideas, are worked out here from your own figures.`} width="max-w-[1320px]" onClose={close}>
          <div className="fm-news grid gap-x-8 gap-y-6 p-5 lg:grid-cols-3">
            {column("Insurance")}{column("Market", "Companies")}{column("Edme Business")}
          </div>
        </Popup>
      )}
    </>
  );
}
