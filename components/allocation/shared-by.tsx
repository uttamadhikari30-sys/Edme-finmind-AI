"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DemoNote, { FixedNote } from "@/components/allocation/demo-note";
import DriverList from "@/components/allocation/driver-list";
import { ImpactTable, Result } from "@/components/allocation/impact";
import { useSharing } from "@/components/allocation/use-sharing";
import { quiet } from "@/components/dashboard/measure";
import Money from "@/components/ui/money";
import Popup from "@/components/ui/popup";
import { inUse, SHARED_COSTS, sum, type Sharing } from "@/lib/allocation/effect";
import { driverLabel, hasRule, PART_LABEL, RULES_FROM, type PageRules, type Part, type Purpose, type StoredPool } from "@/lib/allocation/model";
import { fyFor, type Book } from "@/lib/dept-costs/model";

/** The rule book of what the page shows: that of the AOP being planned, or MIS from the first year of these rules. */
const bookOf = (book: Book, fy: string, today: string): Purpose | null => { const at = new Date(`${today}T12:00:00Z`); return book === "aop" ? (fy === fyFor(1, at) ? "aop" : null) : fy === fyFor(0, at) && fy >= RULES_FROM ? "mis" : null; };

/** How the common cost of this page reaches the verticals, above its sheet, and the place to change it: the same rule as on
 *  the allocation tab and in the Rule Engine. */
export default function SharedBy({ part, book, fy, today, rules, label }: { part: Part; /** What the page shows. */ book: Book; fy: string; today: string; rules: PageRules; /** The name of each office on this page. */ label: Record<"mid" | "support", string> }) {
  const [open, setOpen] = useState<number | null>(null), purpose = bookOf(book, fy, today);
  // A change made here shows at once; the page brings it a moment later.
  const [fresh, setFresh] = useState<StoredPool[] | null>(null), pools = fresh ?? rules.pools.filter((p) => p.purpose === purpose);
  useEffect(() => setFresh(null), [rules.pools, purpose]);
  if (!purpose) return null;
  return (
    <section aria-label="How common cost is shared" className="fm-glass grid gap-px overflow-hidden rounded-[10px] bg-[var(--border-2)] lg:grid-cols-2">
      {SHARED_COSTS.map((k, i) => {
        if (k.part !== part) return null;
        const way = inUse(k, pools).filter((s) => s.pct > 0), fixed = k.category === "support" && rules.fixed.includes(purpose);
        return (
          <div key={k.label} className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-card px-5 py-2.5">
            <span className="text-[13.5px] font-semibold text-ink">{label[k.category]}</span>
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-[13px] text-ink-muted">
              {fixed ? "shared by fixed percentages" : hasRule(way) ? <>shared by {way.map((s, n) => <span key={n} className="pill pill-navy !text-[12.5px]">{driverLabel(s.driver)}{way.length > 1 && ` ${+s.pct.toFixed(2)}%`}</span>)}</> : "no rule yet, so it goes by Actual Revenue"}
            </span>
            {fixed ? <Link href="/rule-engine/allocation?show=fixed" className={quiet}>{rules.canEdit ? "Change" : "Open"}</Link>
              : <button type="button" aria-haspopup="dialog" className={quiet} onClick={() => setOpen(i)}>{rules.canEdit ? (hasRule(way) ? "Change" : "Choose drivers") : "See the impact"}</button>}
          </div>
        );
      })}
      {open !== null && <Chooser kind={open} purpose={purpose} changed={setFresh} onClose={() => setOpen(null)} />}
    </section>
  );
}

const read = async (purpose: Purpose): Promise<Sharing> => {
  const r = await fetch(`/api/allocation?purpose=${purpose}`, { cache: "no-store" }), j = await r.json().catch(() => null);
  if (!r.ok || !j?.units) throw new Error(j?.error || "The figures could not be read. Please try again.");
  return j;
};

/** The figures are read when the window opens, and again after a change. */
function Chooser({ kind, purpose, changed, onClose }: { kind: number; purpose: Purpose; changed: (pools: StoredPool[]) => void; onClose: () => void }) {
  const router = useRouter(), [d, setD] = useState<Sharing | null>(null), [error, setError] = useState("");
  useEffect(() => { let on = true; read(purpose).then((x) => on && setD(x), (e) => on && setError(e.message)); return () => { on = false; }; }, [purpose]);
  return (
    <Popup title={`What ${SHARED_COSTS[kind].label} cost is shared by`} width="max-w-[1320px]" onClose={onClose}
      sub={d ? `${d.period}. One rule for the whole company's ${PART_LABEL[SHARED_COSTS[kind].part].toLowerCase()} cost of this kind` : "Reading the figures of every vertical"}>
      {d ? <Choose d={d} kind={kind} refresh={async () => { const x = await read(purpose); setD(x); changed(x.pools); router.refresh(); }} /> : <p role="status" className="px-5 py-10 text-center text-[13.5px] text-ink-muted">{error || "One moment…"}</p>}
    </Popup>
  );
}

/** The drivers on one side, and what they do to every vertical on the other. */
function Choose({ d, kind, refresh }: { d: Sharing; kind: number; refresh: () => Promise<void> }) {
  const s = useSharing(d, refresh, kind), k = SHARED_COSTS[kind];
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[372px_minmax(0,1fr)]">
      <div className="space-y-4 border-b border-[var(--border-2)] px-5 py-4 lg:border-b-0 lg:border-r">
        <div><div className="text-[12.5px] text-ink-muted">Cost to share</div><div className="font-mono text-[22px] font-semibold text-ink"><Money v={sum(s.rows.map((r) => r.cost[kind]))} /></div></div>
        {!d.frozen && <div><div className="mb-1 text-[12.5px] font-medium text-ink-muted">Shared by</div><DriverList label={k.label} category={k.category} way={s.ways[kind]} figures={d.figures} disabled={s.busy} onChange={(w) => s.choose((x, i) => (i === kind ? w : x))} /><FixedNote d={d} category={k.category} /></div>}
        <Result d={d} s={s} narrow />
        {!d.frozen && <p className="text-[12.5px] leading-snug text-ink-subtle"><DemoNote d={d} ways={[s.ways[kind]]} /></p>}
      </div>
      <div className="overflow-auto lg:max-h-[max(420px,calc(100vh-150px))]"><ImpactTable d={d} s={s} kind={kind} /></div>
    </div>
  );
}
