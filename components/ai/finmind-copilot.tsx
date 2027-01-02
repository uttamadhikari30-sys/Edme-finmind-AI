"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RefreshCw, SendHorizontal, Sparkles, X } from "lucide-react";
import { ASSISTANT } from "@/lib/ui/assistant";
import { useOrg } from "@/components/shell/org-context";
import { useCurrency } from "@/lib/currency";
import { plAskedFor } from "@/lib/pl/ask";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string; /** The page with the detail. */ see?: { href: string; label: string } };

const SUGGESTIONS = [
  "Summarise this month's P&L for the board",
  "Which verticals are behind AOP and why?",
  "Where are our biggest cost overruns?",
  "How does the new AOP compare with the Latest Estimate?",
  "Draft 3 actions to lift EBITDA margin",
];

export default function FinmindCopilot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { structure } = useOrg(), [pl, setPl] = useState<string | null>(null); // the P&L the last question asked for
  const scrollRef = useRef<HTMLDivElement>(null), cur = useCurrency();

  useEffect(() => {
    // The question goes to the top, so that a long answer is read from its beginning.
    const box = scrollRef.current, asked = box?.querySelectorAll<HTMLElement>("[data-asked]"), at = asked?.[asked.length - 1];
    if (box) box.scrollTop = at ? at.offsetTop - box.offsetTop - 16 : 0;
  }, [messages, busy]);

  // The search box also hands a question over; Esc closes the panel.
  const ask = useRef<(t: string) => void>(() => {});
  ask.current = (t) => { setOpen(true); if (t) void send(t); };
  useEffect(() => {
    const onAsk = (e: Event) => ask.current(String((e as CustomEvent).detail ?? ""));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("fm:assistant", onAsk);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("fm:assistant", onAsk); window.removeEventListener("keydown", esc); };
  }, []);

  async function send(text?: string) {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setErr(null);
    setPl(plAskedFor(content, structure));
    // A question without an answer returns to the box, to be changed or sent again.
    const unanswered = (why: string) => {
      setMessages(messages);
      setInput((typed) => typed || content);
      setErr(why);
    };
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.map(({ role, content }) => ({ role, content })), currency: cur.code, unit: cur.unit }),
      });
      const data = await res.json();
      if (res.ok && data.text) setMessages((m) => [...m, { role: "assistant", content: data.text, see: data.see }]);
      else unanswered(data.error || "The request could not be completed. Please try again.");
    } catch {
      unanswered("The service could not be reached. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* Launcher, bottom right on every page. Pages keep room under their last row for it. */}
      {!open && (
        <button type="button" onClick={() => setOpen(true)} title={`Ask ${ASSISTANT}, your finance analyst`} className="fixed bottom-4 right-4 z-[80] flex h-11 items-center gap-2 rounded-full bg-navy pl-3.5 pr-4 text-[13px] font-semibold text-white shadow-deep ring-2 ring-white/25 hover:brightness-110 print:hidden sm:bottom-5 sm:right-6">
          <Sparkles className="h-4 w-4" aria-hidden />
          {ASSISTANT}
        </button>
      )}

      {/* Panel */}
      {open && (
        <div className="fixed inset-0 z-[200] flex items-stretch justify-end" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-dvh w-full max-w-lg flex-col border-l border-[var(--border)] bg-card shadow-deep"
          >
            {/* Header */}
            <div className="flex items-center gap-3 border-b border-[var(--border-2)] px-5 py-4">
              <div className="flex-1">
                <div className="font-serif text-[18px] font-semibold leading-snug text-ink">
                  {ASSISTANT} <span className="align-middle font-sans text-[12.5px] font-medium text-ink-subtle">FINMIND AI</span>
                </div>
                <div className="text-[12.5px] text-ink-muted">Based on your current MIS and AOP data</div>
              </div>
              {messages.length > 0 && !busy && (
                <button type="button" onClick={() => { setMessages([]); setErr(null); setPl(null); }} className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy">
                  New chat
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} title="Close" aria-label="Close" className="px-1 text-ink-subtle hover:text-navy">
                <X className="h-[18px] w-[18px]" aria-hidden />
              </button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
              {messages.length === 0 && (
                <div>
                  <div className="mb-4 text-[13px] leading-relaxed text-ink-muted">
                    I&apos;m your finance analyst. Ask me about revenue, EBITDA, variances, verticals, the AOP plan — or request Board commentary. Every answer is based on your current figures.
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        onClick={() => send(s)}
                        className="rounded-lg border border-[var(--border)] px-3.5 py-2.5 text-left text-[13px] text-ink transition hover:border-navy hover:text-navy"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <div key={i} data-asked={m.role === "user" ? "" : undefined} className={m.role === "user" ? "flex justify-end" : ""}>
                  {m.role === "user" ? (
                    <div className="max-w-[85%] rounded-[10px] bg-navy px-4 py-2.5 text-[13px] leading-relaxed text-white">
                      {m.content}
                    </div>
                  ) : (
                    <div className="max-w-full rounded-[10px] border border-[var(--border)] px-4 py-3 text-[13px] text-ink">
                      <Markdown text={m.content} />
                      {m.see && <Link href={m.see.href} onClick={() => setOpen(false)} className="mt-2.5 inline-block rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy">{m.see.label}</Link>}
                    </div>
                  )}
                </div>
              ))}

              {busy && (
                <div className="flex items-center gap-2 text-[12.5px] text-ink-muted"><RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden /> Analysing the figures…</div>
              )}

              {pl && !busy && !messages[messages.length - 1]?.see && <Link href={pl} onClick={() => setOpen(false)} className="inline-block rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy">Open this P&amp;L in P&amp;L Builder</Link>}

              {err && (
                <div className="rounded-lg border border-edred/40 px-3 py-2 text-[12.5px] text-edred">{err}</div>
              )}
            </div>

            {/* Input */}
            <div className="flex items-end gap-2 border-t border-[var(--border-2)] p-4">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={1}
                placeholder="Ask about revenue, EBITDA, variances, AOP…"
                className="max-h-32 flex-1 resize-none rounded-lg border border-[var(--border)] bg-card-alt px-3.5 py-2.5 text-[13px] text-ink outline-none focus:border-navy"
              />
              <button
                onClick={() => send()}
                disabled={!input.trim() || busy}
                className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-navy text-white hover:bg-navy-800 disabled:opacity-50"
                title="Send"
                aria-label="Send"
              >
                <SendHorizontal className="h-[18px] w-[18px]" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ---- minimal markdown renderer (bold, headings, bullets, pipe tables) ---- */

function inline(text: string, keyBase: string): React.ReactNode[] {
  // split on **bold** and `code`
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={`${keyBase}-${i}`} className="font-semibold text-ink">{p.slice(2, -2)}</strong>;
    if (p.startsWith("`") && p.endsWith("`")) return <code key={`${keyBase}-${i}`} className="font-mono text-[12.5px] bg-bg-alt px-1 rounded">{p.slice(1, -1)}</code>;
    return <span key={`${keyBase}-${i}`}>{p}</span>;
  });
}

/** The colours of these figures, as in every other table. */
const COLUMN: Record<string, string> = { Actual: "act", AOP: "aop", "New AOP": "hi" };

function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  const isTableSep = (s: string) => /^\s*\|?[\s:|-]+\|?\s*$/.test(s) && s.includes("-");

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    // Table
    if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const header = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`t-${i}`} className="my-2 overflow-x-auto rounded-lg border border-[var(--border)] max-sm:[&_td]:!px-2 max-sm:[&_th]:!whitespace-normal max-sm:[&_th]:!px-2">
          <table className="fm-table">
            <thead>
              <tr>
                {header.map((h, hi) => (
                  <th key={hi} className={cn(hi > 0 && "r", COLUMN[h])}>{inline(h, `th-${hi}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) => (
                    <td key={ci} className={ci === 0 ? "" : "r"}>{inline(c, `td-${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Heading, also as a line in bold alone
    const hMatch = line.match(/^(#{1,4})\s+(.*)$/) ?? line.match(/^(\*\*)([^*]+)\*\*$/);
    if (hMatch) {
      blocks.push(<div key={`h-${i}`} className="mb-1 mt-3.5 text-[13.5px] font-semibold text-ink first:mt-0">{inline(hMatch[2], `h-${i}`)}</div>);
      i++;
      continue;
    }

    // Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1 my-1.5">
          {items.map((it, ii) => <li key={ii} className="leading-relaxed">{inline(it, `li-${i}-${ii}`)}</li>)}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1 my-1.5">
          {items.map((it, ii) => <li key={ii} className="leading-relaxed">{inline(it, `ol-${i}-${ii}`)}</li>)}
        </ol>
      );
      continue;
    }

    // Paragraph (gather consecutive plain lines)
    const para: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^\s*[-*]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i]) && !/^#{1,4}\s/.test(lines[i]) && !(lines[i].includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1]))) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(<p key={`p-${i}`} className="leading-relaxed my-1.5">{inline(para.join(" "), `p-${i}`)}</p>);
  }

  return <div className="space-y-0.5">{blocks}</div>;
}

function splitRow(s: string): string[] {
  return s.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
}
