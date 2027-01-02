"use client";

import { useCallback, useEffect, useState } from "react";
import { Run } from "@/components/dashboard/bands";
import Popup from "@/components/ui/popup";
import type { Idea } from "@/lib/ideas";
import { ago, type InsuranceNews, type NewsItem } from "@/lib/insurance-news";

type Item = { key: string; tag: "India" | "Global" | "Idea"; title: string; note: string; href?: string; idea?: Idea };
const REFRESH = 30 * 60e3;

/** The headlines of the insurance market in India and the world, and between them what the company itself can do next. A headline
 *  opens the article, an idea the place where to act, and the name of the band the whole list. */
export default function NewsBand({ ideas, money, act }: { ideas: Idea[]; money: (v: number) => string; /** Opens an idea. */ act: (i: Idea) => void }) {
  const [news, setNews] = useState<InsuranceNews | null>(null), [asked, setAsked] = useState(false), [open, setOpen] = useState(false), close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    let here = true;
    const load = () => fetch("/api/news").then((r) => (r.ok ? r.json() : null)).then((n: InsuranceNews | null) => { if (here && n?.live) setNews(n); }).catch(() => {}).finally(() => here && setAsked(true));
    void load();
    const again = setInterval(load, REFRESH);
    return () => { here = false; clearInterval(again); };
  }, []);

  const story = (n: NewsItem): Item => ({ key: n.link, tag: n.region, title: n.title, note: `${n.source}, ${ago(n.publishedAt)}`, href: n.link });
  const worth = (i: Idea) => (i.amount ? `${money(i.amount)} ${i.what}` : i.kind), thought = (i: Idea): Item => ({ key: i.id, tag: "Idea", title: i.title, note: worth(i), idea: i });
  const lists = [news?.india.map(story) ?? [], news?.global.map(story) ?? [], ideas.map(thought)], items = Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, k) => lists.flatMap((l) => l[k] ?? [])).flat();
  const line = (i: Item, again = false) => {
    const rest = { title: i.idea?.why ?? i.title, tabIndex: again ? -1 : undefined };
    return <li key={i.key}><em data-tag={i.tag}>{i.tag}</em>{i.href ? <a href={i.href} target="_blank" rel="noopener noreferrer" {...rest}>{i.title}</a> : <button type="button" onClick={() => act(i.idea!)} {...rest}>{i.title}</button>}<span>{i.note}</span></li>;
  };
  if (asked && !items.length) return null;
  return (
    <>
      <Run name="News" tip="Show all headlines and ideas" period="Market and ideas" label="Market news and ideas" choose={() => setOpen(true)} seconds={items.reduce((t, i) => t + (i.title.length + i.note.length) * 0.16 + 3, 0)}>
        {(again) => (asked ? items.map((i) => line(i, again)) : !again && <li><span>Reading the market news…</span></li>)}
      </Run>
      {open && (
        <Popup title="Market news and ideas" sub={news ? "Headlines of the last seven days, renewed every half hour. Ideas are worked out from your own figures." : "The headlines are not available at the moment. Ideas are worked out from your own figures."} width="max-w-[1240px]" onClose={close}>
          <div className="fm-news grid gap-x-8 gap-y-6 p-5 lg:grid-cols-3">
            {(["India", "Global", "Idea"] as const).map((tag, k) => lists[k].length > 0 && (
              <section key={tag} className="min-w-0">
                <h4 className="border-b border-[var(--border)] pb-2 font-serif text-[16px] font-semibold text-ink">{{ India: "Insurance market, India", Global: "Insurance market, world", Idea: "Ideas for revenue and EBITDA" }[tag]}</h4>
                <ul className="divide-y divide-[var(--border-2)]">
                  {lists[k].map((i) => (
                    <li key={i.key} className="py-2.5">
                      {i.href ? <a href={i.href} target="_blank" rel="noopener noreferrer" className="text-[14px] font-semibold leading-snug text-ink hover:text-navy hover:underline">{i.title}</a> : <button type="button" onClick={() => { close(); act(i.idea!); }} className="text-left text-[14px] font-semibold leading-snug text-ink hover:text-navy hover:underline">{i.title}</button>}
                      {i.idea && <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">{i.idea.why}</p>}
                      <p className={i.idea?.amount ? "mt-0.5 text-[13px] font-semibold text-edgreen" : "mt-0.5 text-[12.5px] text-ink-subtle"}>{i.note}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Popup>
      )}
    </>
  );
}
