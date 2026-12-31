"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SendHorizontal, Sparkles, X } from "lucide-react";
import { ASSISTANT } from "@/lib/ui/assistant";
import { useOrg } from "@/components/shell/org-context";
import { plAskedFor } from "@/lib/pl/ask";

type Msg = { role: "user" | "assistant"; content: string };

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
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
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
        body: JSON.stringify({ messages: next }),
      });
      const data = await res.json();
      if (res.ok && data.text) setMessages((m) => [...m, { role: "assistant", content: data.text }]);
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
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg bg-bg shadow-deep flex flex-col h-dvh animate-fade-up"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--border)] bg-gradient-to-br from-navy to-navy-800 text-white flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center"><Sparkles className="h-5 w-5" aria-hidden /></div>
              <div className="flex-1">
                <div className="font-serif text-[17px] font-bold leading-none">
                  {ASSISTANT} <span className="text-[color:var(--target)] text-[12px] font-sans font-semibold align-middle">FINMIND AI</span>
                </div>
                <div className="text-[11px] text-white/70 mt-1">Based on your current MIS and AOP data</div>
              </div>
              {messages.length > 0 && !busy && (
                <button type="button" onClick={() => { setMessages([]); setErr(null); setPl(null); }} className="text-white/60 hover:text-white text-[11px] px-2 py-1 rounded border border-white/15">
                  New chat
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} title="Close" aria-label="Close" className="text-white/70 hover:text-white px-1.5">
                <X className="h-[18px] w-[18px]" aria-hidden />
              </button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 && (
                <div className="mt-2">
                  <div className="text-[13px] text-ink-muted leading-relaxed mb-3">
                    I&apos;m your finance analyst. Ask me about revenue, EBITDA, variances, verticals, the AOP plan — or request Board commentary. Every answer is based on your current figures.
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        onClick={() => send(s)}
                        className="text-left px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-card text-[12.5px] text-ink hover:border-navy hover:text-navy transition"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                  {m.role === "user" ? (
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-navy text-white px-4 py-2.5 text-[13px] leading-relaxed">
                      {m.content}
                    </div>
                  ) : (
                    <div className="max-w-full rounded-2xl rounded-bl-sm bg-card border border-[var(--border)] shadow-soft px-4 py-3 text-[13px] text-ink">
                      <Markdown text={m.content} />
                    </div>
                  )}
                </div>
              ))}

              {busy && (
                <div className="flex items-center gap-2 text-ink-subtle text-[12px] px-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-navy animate-blink" />
                  <span className="w-1.5 h-1.5 rounded-full bg-navy animate-blink" style={{ animationDelay: "0.2s" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-navy animate-blink" style={{ animationDelay: "0.4s" }} />
                  <span className="ml-1">Analysing the figures…</span>
                </div>
              )}

              {pl && !busy && <Link href={pl} onClick={() => setOpen(false)} className="inline-block rounded-lg border border-navy/40 px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:bg-navy-50">Open this P&amp;L in P&amp;L Builder</Link>}

              {err && (
                <div className="text-[12px] text-edred bg-edred/[0.06] border border-edred/20 rounded-lg px-3 py-2">{err}</div>
              )}
            </div>

            {/* Input */}
            <div className="p-3 border-t border-[var(--border)] bg-card flex items-end gap-2">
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
                className="flex-1 resize-none max-h-32 rounded-xl border border-[var(--border)] bg-bg-alt px-3.5 py-2.5 text-[13px] focus:border-navy focus:bg-card outline-none"
              />
              <button
                onClick={() => send()}
                disabled={!input.trim() || busy}
                className="w-10 h-10 rounded-xl bg-gradient-to-br from-edred to-edred-600 text-white flex items-center justify-center flex-shrink-0 hover:brightness-110 disabled:opacity-50"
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
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={`${keyBase}-${i}`} className="font-bold text-navy">{p.slice(2, -2)}</strong>;
    if (p.startsWith("`") && p.endsWith("`")) return <code key={`${keyBase}-${i}`} className="font-mono text-[12px] bg-bg-alt px-1 rounded">{p.slice(1, -1)}</code>;
    return <span key={`${keyBase}-${i}`}>{p}</span>;
  });
}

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
        <div key={`t-${i}`} className="overflow-x-auto my-2">
          <table className="w-full text-[12px] border border-[var(--border)] rounded">
            <thead>
              <tr className="bg-navy text-white">
                {header.map((h, hi) => (
                  <th key={hi} className={`px-2.5 py-1.5 font-semibold ${hi === 0 ? "text-left" : "text-right"}`}>{inline(h, `th-${hi}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-t border-[var(--border)]">
                  {r.map((c, ci) => (
                    <td key={ci} className={`px-2.5 py-1.5 ${ci === 0 ? "text-left text-ink-muted" : "text-right font-mono text-navy"}`}>{inline(c, `td-${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Heading
    const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      blocks.push(<div key={`h-${i}`} className="font-bold text-navy text-[13.5px] mt-2 mb-1">{inline(hMatch[2], `h-${i}`)}</div>);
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
