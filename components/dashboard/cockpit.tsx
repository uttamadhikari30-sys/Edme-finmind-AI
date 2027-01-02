"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useGroupings, useOrg, useTeamName } from "@/components/shell/org-context";
import CompanyVerticalFilter, { type FilterCompany, type FilterVertical } from "@/components/ui/company-vertical-filter";
import Choice from "@/components/ui/choice";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Advice from "@/components/dashboard/advice";
import Band, { figures, type Running } from "@/components/dashboard/bands";
import Decisions from "@/components/dashboard/decisions";
import Detail, { type Line } from "@/components/dashboard/detail";
import Fives from "@/components/dashboard/fives";
import Hero, { type Hundred, type Latest } from "@/components/dashboard/hero";
import Kpis, { Facts, type Fact } from "@/components/dashboard/kpis";
import LineName from "@/components/dashboard/line-name";
import MarginTrend from "@/components/dashboard/margin";
import { LOOKS, MEASURE, percent, quiet, type Look } from "@/components/dashboard/measure";
import { added, ProductMix } from "@/components/dashboard/mixes";
import Months, { type Trial } from "@/components/dashboard/months";
import MyView, { useBoard, type Known } from "@/components/dashboard/my-view";
import NewsBand from "@/components/dashboard/news-band";
import PeriodPicker from "@/components/dashboard/period-picker";
import Plot from "@/components/dashboard/plot";
import StatesMap from "@/components/dashboard/states-map";
import Variance from "@/components/dashboard/variance";
import Verticals from "@/components/dashboard/verticals";
import Views from "@/components/dashboard/views";
import Waterfall from "@/components/dashboard/waterfall";
import WhatIf from "@/components/dashboard/what-if";
import { byPolicy, fitting, partsOf, suggested, titleOf, waysOf, type Spec, type World } from "@/lib/board";
import { formatCurrencyLakhs, unitOf, useCurrency } from "@/lib/currency";
import { monthsInWords } from "@/lib/month-list";
import { addUp, aopDays, byMonth, enteredMonths, inPeriod, ebitda, expected, outlook, mixOf, share, spanLabel, toReachAop, whatIf, type Book, type Span, type Totals, type UnitYear, type Year } from "@/lib/dashboard-year";
import { causes, decide } from "@/lib/dashboard-decisions";
import { ASSISTANT } from "@/lib/ui/assistant";
import { groupAt, groupValue, type Grouping } from "@/lib/groups";
import { ideasFor, type Idea, type Reach } from "@/lib/ideas";
import type { Renewal } from "@/lib/path-to-aop";
import { scopeIds, unitLabel } from "@/lib/scope";
import type { Task } from "@/lib/tasks";
import { cn } from "@/lib/utils";

/** The dashboard. First the greeting with the latest month in actual figures, then two bands: the year to date runs through
 *  one, the market news, what it means for the own book, and ideas through the other. Below them are the figures of the chosen period against the
 *  AOP, and then one view at a time: the overview, the verticals, what the variance consists of, the months, the advice, and
 *  the cards and charts each login puts together. The lists and the months of a chart pick the period and the part of the
 *  business, and every figure follows. Only the news is fetched. */
export default function Cockpit({ year, book, bookLabel, verticals, companies, locked, person, org, tasks, renewals, reach, today, open = "", start: at0, login, mine }: {
  year: Year; book: Book; /** The months the policies cover. */ bookLabel: string; verticals: (FilterVertical & { /** Vertical head. */ head?: string | null })[]; companies: FilterCompany[]; locked: boolean; person: string; org: string; tasks: Task[]; /** This year's, less those renewed. */ renewals: Renewal[]; /** Who holds which policies. */ reach: Reach; today: string; /** A vertical to start on, from a link. */ open?: string; /** The view to start on, from a link. */ start?: string; login: string; /** The cards and charts kept with the login. */ mine?: unknown;
}) {
  const cur = useCurrency(), router = useRouter(), full = useOrg().role !== "bh";
  const money = (v: number) => formatCurrencyLakhs(v, cur);
  const groupings = useGroupings(), team = useTeamName();
  const [unit, setUnit] = useState(locked ? verticals[0]?.id ?? "" : verticals.some((v) => v.id === open) || groupAt(groupings, open) ? open : "");
  const [company, setCompany] = useState("");
  const done = year.months.filter((m) => m.state === "done").length;
  // Before the first month has ended there is no year to date: open on the month itself.
  const start: Span | null = done ? null : [0, 0];
  const [span, setSpan] = useState<Span | null>(start);
  // One month; the same month again goes back; with Shift the period runs up to it.
  const pick = (i: number, extend?: boolean) => setSpan(extend && span ? [Math.min(span[0], i), Math.max(span[1], i)] : span && span[0] === i && span[1] === i ? start : [i, i]);
  const monthTable = useRef<HTMLDivElement>(null), verticalTable = useRef<HTMLDivElement>(null);
  // The same vertical again goes back to all of them.
  const showUnit = (id: string) => { setUnit(id === unit ? "" : id); window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  const [figure, setLook] = useState<Look>("rev");
  // The year-end what-if: revenue drawn for the open months. It is never saved.
  const [trial, setTrial] = useState<Record<number, number>>({});
  const [moves, setMoves] = useState(true);
  useEffect(() => setTrial({}), [unit, company]);
  // The line whose detail is open. `todate`: it is one of the variance, which can be that of the year to date.
  const [detail, setDetail] = useState<{ line: Line; todate?: boolean } | null>(null), open_line = (line: Line) => setDetail({ line });

  // What each login puts together. The companies divide a chart as the other groupings do, where there are several.
  const ways = useMemo((): Grouping[] => (locked ? [] : [...groupings, ...(companies.length > 1 ? [{ id: "company", name: "Company", rest: "Not assigned", groups: companies.map((c) => ({ id: c.id, name: c.name, units: verticals.filter((v) => v.company_id === c.id).map((v) => v.id) })) }] : [])]), [locked, groupings, companies, verticals]);
  const board = useBoard(login, mine, CARDS.filter((id) => !locked || !["fives", "verticals", "map"].includes(id)), useMemo(() => suggested(locked, ways), [locked, ways]));
  const [view, setView] = useState<View>(() => (VIEWS.some((v) => v === at0) && !(locked && at0 === "verticals") ? (at0 as View) : board.first ? "mine" : "overview"));
  // The address names the view, so a link and the way back from another page lead to it.
  const open_ = (v: View) => { setView(v); const q = new URLSearchParams(window.location.search); q.set("view", v); window.history.replaceState(null, "", `?${q}`); };

  const names = useMemo(() => new Map(verticals.map((v) => [v.id, unitLabel(v)])), [verticals]), stateOrder = useMemo(() => added(book, "state").map(([n]) => n), [book]);
  // A group of verticals is chosen in the same list; `one` is a single vertical.
  const group = groupAt(groupings, unit), one = group ? "" : unit, picked = scopeIds(verticals, company, unit, groupings);
  const inScope = (id: string | null) => !picked || picked.includes(id ?? "");
  const units = year.units.filter((u) => inScope(u.id));
  const months = byMonth(units, year.months.length);
  const { at, mode: stage, label: period, waiting } = inPeriod(year.months, span);
  const due = monthsInWords(year.months.filter((m) => m.state === "due").map((m) => m.label));
  const now = addUp(at.map((i) => months[i]));
  // A month that is in progress is shown by its AOP until something is posted in it.
  const blank = stage === "running" && !now.rev && !now.exp, mode = blank ? "plan" : stage, ahead = mode === "plan", running = mode === "running";
  const scope = group ? group.name : unit ? names.get(unit) ?? "" : company ? companies.find((c) => c.id === company)?.short_code || companies.find((c) => c.id === company)?.name || "" : team ?? org.split(" ")[0];
  const chosen = group ? group.name : unit ? names.get(unit) ?? "" : company ? companies.find((c) => c.id === company)?.name ?? "" : "";
  const empty = (!!company || !!unit) && !units.some((u) => addUp(byMonth([u], months.length)).planRev || u.rev.some(Boolean) || u.exp.some(Boolean));
  const end = outlook(units, done);
  // Before the months commence there is no revenue to split, so the mix is that of the last year.
  const mix = ahead ? book.filter((b) => inScope(b.unit)) : mixOf(book, units, at), mixTime = ahead ? bookLabel : period, map = !locked && mix.some((b) => b.state && b.revenue > 0);
  const sample = at.some((i) => year.sample.rev[i] || year.sample.exp[i]);
  const compared = mode === "actual" && now.planRev > 0;

  if (!year.months.length) return <Card><CardBody className="py-14 text-center text-[14px] text-ink-muted">The fiscal periods for this year have not been set up.</CardBody></Card>;

  const base = expected(units, done), entered = enteredMonths(units, done).entered;
  const look = figure === "year" && !end ? "rev" : figure, n = months.length, trying = look === "year" && done < n, last = Math.max(0, done - 1);
  const row = (u: UnitYear, t: Totals) => ({ id: u.id ?? "", name: u.id ? names.get(u.id) ?? "Closed vertical" : "Not assigned", ...t }), inMonths = (u: UnitYear, then = at) => { const m = byMonth([u], n); return addUp(then.map((i) => m[i])); };
  const parts = units.map((u) => row(u, inMonths(u)));
  const ids = new Set(units.flatMap((u) => (u.id ? [u.id] : [])));

  const headsOf = (at: number[]) => {
    const by = new Map<string, { name: string; now: number; plan: number }>();
    for (const c of year.costs) if (inScope(c.unit)) {
      const a = by.get(c.name) ?? { name: c.name, now: 0, plan: 0 };
      for (const i of at) { a.now += c.v[i]; a.plan += c.plan[i]; }
      by.set(c.name, a);
    }
    return [...by.values()];
  }, accounts = headsOf(at);

  // Every vertical of the company or the group stays in the table when one of them is chosen.
  const beside = year.units.filter((u) => (one ? (u.id ? !company || verticals.some((v) => v.id === u.id && v.company_id === company) : !company) : inScope(u.id)));
  const table = beside.map((u) => row(u, look === "year" ? addUp(expected([u], done)) : inMonths(u))).filter((r) => r.rev || r.exp || r.planRev || r.planExp);
  const rank = (rows: typeof parts) => rows.filter((r) => r.id && r.planRev > 0).sort((a, b) => share(b.rev, b.planRev) - share(a.rev, a.planRev)), ranked = rank(parts), fives = !locked && !one && mode === "actual" && ranked.length > 1;
  // What each vertical still has to earn a month to finish the full-year AOP.
  const still = (id: string) => { const all = byMonth(year.units.filter((u) => u.id === id), n); return Math.max(0, addUp(all).planRev - addUp(all.slice(0, done)).rev) / Math.max(1, n - done); };

  // These concern the year as it stands today, whichever period is shown.
  const places = units.filter((u) => u.id && names.has(u.id)).map((u) => { const m = byMonth([u], n); return { id: u.id!, name: names.get(u.id!)!, head: verticals.find((v) => v.id === u.id)?.head ?? null, ytd: addUp(m.slice(0, done)), year: addUp(m) }; });
  const decisions = decide({ tasks, places, renewals, today, narrowed: !locked && !!(unit || company), mine: locked, team: !!team, gap: end ? end.planRev - end.rev : 0 });

  const trialOf: Trial = { changed: trial, set: (i, v) => setTrial((t) => ({ ...t, [i]: v })), back: (i) => setTrial(({ [i]: _, ...t }) => t), reach: () => setTrial(toReachAop(base, done)), reset: () => setTrial({}), moves, setMoves }, tried = whatIf(base, done, trial, moves);
  // The year to date, and its latest month or, before the first one has ended, the month in progress.
  const ended = year.months.map((_, i) => i).slice(0, done), ytd = addUp(ended.map((i) => months[i])), month = months[last], before = months[last - 1], name = year.months[last].label;
  const peak = ended.reduce((a, i) => (months[i].rev > months[a].rev ? i : a), 0), policies = mixOf(book, units, ended);
  const first = (label: string, list: [string, number][]): Running[] => (list.length > 1 ? [{ label, value: `${list[0][0]}, ${money(list[0][1])}` }] : []);
  // The three verticals that have earned the most, each with its code.
  const leaders = units.flatMap((u) => (u.id && names.has(u.id) ? [{ id: u.id, t: inMonths(u, ended) }] : [])).filter((x) => x.t.rev > 0).sort((a, b) => ebitda(b.t) - ebitda(a.t)).slice(0, 3);
  const best: Running[] = leaders.length > 1 ? leaders.map(({ id, t }, i) => ({ label: `No. ${i + 1} by EBITDA`, value: names.get(id)!, more: [["Revenue", money(t.rev)], ["EBITDA", money(ebitda(t))]] })) : [];
  // Revenue, and right after it what is left once Retail has paid its distributors.
  const [earned, ...others] = figures("YTD", ytd, money), fees = units.reduce((t, u) => t + ended.reduce((s, i) => s + (u.fees?.[i] ?? 0), 0), 0);
  const net: Running[] = fees >= 1 ? [{ label: "YTD net revenue", value: money(ytd.rev - fees), more: [["Distribution fees of Retail", money(fees)]] }] : [];
  const band = [earned, ...net, ...others, ...best, ...(done > 1 ? [{ label: "Highest month", value: `${year.months[peak].label}, ${money(months[peak].rev)}` }] : []),
    ...first("Largest vertical", units.flatMap((u): [string, number][] => (u.id && names.has(u.id) ? [[names.get(u.id)!, inMonths(u, ended).rev]] : [])).sort((a, b) => b[1] - a[1])), ...first("Largest product line", added(policies, "product")), ...first("Largest state", added(policies, "state"))];
  // The latest month by itself, each figure against the month before it.
  const changed = (l: Look) => {
    const m = MEASURE[l];
    if (!done || !before || before.rev <= 0 || (!m.points && m.now(before) <= 0)) return undefined;
    const gap = m.now(month) - m.now(before), text = m.points ? `${Math.abs(gap).toFixed(1)} points` : `${Math.abs((gap / m.now(before)) * 100).toFixed(1)}%`;
    return { text, up: gap > 0, good: l === "exp" || !/[1-9]/.test(text) ? undefined : gap > 0 }; // cost grows with revenue
  };
  const latest: Latest | undefined = month.rev !== 0 || month.exp !== 0 ? {
    name, before: done > 1 ? year.months[last - 1].label : undefined, choose: (l) => { setSpan([last, last]); setLook(l); },
    figures: LOOKS.filter((l) => l !== "year").map((l) => ({ look: l, name: MEASURE[l].name, value: MEASURE[l].points ? percent(MEASURE[l].now(month)) : money(MEASURE[l].now(month)), change: changed(l) })),
  } : undefined;
  // Of a hundred earned. What is left over after rounding goes to the other costs, so that it adds up.
  const spent = accounts.filter((a) => a.now > 0).sort((a, b) => b.now - a.now), of100 = (v: number) => Math.round((v / now.rev) * 1000) / 10, top = spent.slice(0, 3).map((a) => ({ name: a.name, v: of100(a.now), open: () => open_line({ name: a.name, figure: "exp", heads: [a.name] }) })), kept = of100(ebitda(now));
  const hundred: Hundred | undefined = !ahead && now.rev > 0 && spent.length ? {
    title: `Of every ${cur.symbol}100 earned, ${period}`,
    parts: [...top, ...(spent.length > 3 ? [{ name: spent.length > 4 ? "Other costs" : spent[3].name, v: Math.round((100 - kept - top.reduce((t, p) => t + p.v, 0)) * 10) / 10, open: () => open_line({ name: spent.length > 4 ? "Other costs" : spent[3].name, figure: "exp", heads: spent.slice(3).map((a) => a.name) }) }] : []), { name: "EBITDA", v: kept, kept: true, open: () => open_line({ name: "EBITDA", figure: "ebitda" }) }],
  } : undefined;
  const ideas = ideasFor({ months: year.months, done, units, names, costs: year.costs.filter((c) => inScope(c.unit)), open: end && done < n ? addUp(base.slice(done)) : null, reach, ids: picked, states: added(policies, "state"), today, full });
  const act = (i: Idea) => (i.unit ? showUnit(i.unit) : i.href && router.push(i.href));
  // Where the year stands, whichever period is shown.
  const all = addUp(months), left = n - done, rest = left ? spanLabel(year.months, [done, n - 1]) : "", days = done && ytd.planRev > 0 ? aopDays(year.months, ended, ytd.rev, months.map((t) => t.planRev)) : null, apart = days && Math.round(Math.abs(days.days));
  const revenue = () => open_line({ name: "Revenue", figure: "rev" }), facts: Fact[] = [
    ...(done ? [{ name: "Average revenue a month", value: money(ytd.rev / done), note: spanLabel(year.months, [0, last]), open: revenue }] : []),
    ...(left && all.planRev > 0 ? [{ name: "Required a month for the AOP", value: all.planRev > ytd.rev ? money((all.planRev - ytd.rev) / left) : "AOP achieved", note: rest, open: end ? () => { setLook("year"); open_("overview"); } : revenue }] : []),
    ...(now.rev > 0 ? [{ name: "Cost to revenue", value: `${share(now.exp, now.rev).toFixed(1)}%`, note: compared && now.planExp > 0 ? `AOP ${share(now.planExp, now.planRev).toFixed(1)}%` : period, open: () => open_line({ name: "Cost", figure: "exp" }) }] : []),
    ...(days && apart !== null ? [{ name: "Revenue against the AOP in days", value: apart ? `${apart} day${apart > 1 ? "s" : ""} ${days.days < 0 ? "behind" : "ahead"}` : "On the day", note: `The AOP ${days.days < 0 ? "reached" : "reaches"} it on ${days.date}`, tone: apart ? (days.days < 0 ? "text-edred" : "text-edgreen") : undefined, open: revenue }] : []),
  ];
  // A period that is not compared with the AOP has no variance of its own, so it shows that of the year to date.
  const todate = compared || !done ? { at, label: period } : inPeriod(year.months, null);
  const shown = addUp(todate.at.map((i) => months[i])), variance = (of: Look, most?: number) => <Variance look={of} now={shown} compared={shown.planRev > 0 && (compared || done > 0)} period={todate.label} other={todate.label !== period} accounts={headsOf(todate.at)} lost={(by) => causes(renewals, ids, todate.at, year.fy, today, by)} most={most} open={(line) => setDetail({ line, todate: true })} />;
  const badge = mode !== "actual" || sample ? undefined : at.every((i) => year.months[i].final) ? "Final" : "Provisional", choose = (l: Look) => { setLook(l); if (!["overview", "verticals"].includes(view) && !(view === "mine" && board.cards.some((c) => c.key === "months" || c.key === "verticals"))) open_("overview"); };
  // Said under the greeting, where the period needs it.
  const notes = empty ? [`No revenue, cost or AOP has been entered for ${group ? "these verticals" : unit ? "this vertical" : "this company"} in ${year.fy}.`] : [
    blank ? "Nothing has been posted yet; the figures shown are the AOP." : ahead ? `${at.length > 1 ? "These months have" : "This month has"} not commenced; the figures shown are the AOP.`
      : running ? (at.some((i) => year.months[i].state === "due") ? `The books of ${period} are not complete, so it is not compared with the AOP.` : `${period} is in progress, so it is not compared with the full-month AOP.`) : compared ? "" : "No AOP is available for this period.",
    waiting && `${waiting} ${/ to /.test(waiting) ? "have" : "has"} not closed and ${/ to /.test(waiting) ? "are" : "is"} excluded.`, !span && due && `${due} will be included once revenue and cost are posted.`,
  ].filter(Boolean);

  // Every card once. A view shows some of them, and My view those that were chosen for it.
  const whole = group?.name ?? (company ? companies.find((c) => c.id === company)?.short_code || companies.find((c) => c.id === company)?.name || "Total" : team ? "All my verticals" : "All verticals");
  const table12 = <MonthTable months={months} year={year} span={span} pick={pick} open={open_line} />;
  const every: Known[] = [
    { id: "months", title: "Key figure by month", about: "Revenue, cost, EBITDA or margin by month against the AOP.", size: 2, show: () => <Months look={look} months={year.months} totals={months} base={base} tried={tried} now={now} at={at} mode={mode} span={span} pick={pick} reset={span && done ? () => setSpan(null) : undefined} end={end} entered={entered} trial={trialOf} estimate={end && left ? () => { setLook("year"); open_("overview"); } : undefined} /> },
    { id: "waterfall", title: "From revenue to EBITDA", about: "What each cost takes from the revenue.", size: 2, show: () => (trying ? <WhatIf months={year.months} done={done} earned={ytd.rev} base={base} tried={tried} trial={trialOf} close={() => setLook("rev")} /> : <Waterfall costs={accounts.map((a) => [a.name, ahead ? a.plan : a.now])} revenue={ahead ? now.planRev : now.rev} plan={ahead} period={period} open={open_line} />) },
    { id: "decisions", title: "Decisions today", about: "What needs your decision, with its amount.", size: 3, show: () => <Decisions list={decisions} show={showUnit} /> },
    { id: "fives", title: "Top and bottom verticals", about: "The best and the weakest by their share of the AOP.", size: 2, none: "The verticals are ranked once several of them have an AOP and a month has ended.", show: () => fives && <Fives ranked={ranked} still={still} period={period} pick={showUnit} open={done < n} fy={year.fy} /> },
    { id: "mix", title: "Product mix", about: "Revenue by product line.", size: 2, show: () => <ProductMix book={mix} note={ahead ? `Policies of ${mixTime}` : undefined} open={open_line} /> },
    { id: "map", title: "Revenue by state", about: "The map of India with the leading states.", size: 2, none: "No revenue of this selection has a state.", show: () => map && <States book={mix} order={stateOrder} names={names} time={mixTime} money={money} full={full} /> },
    { id: "verticals", title: "Verticals against AOP", about: "Every vertical with its variance, days and margin.", size: 3, show: () => <Verticals look={look} choose={choose} year={!!end} rows={table} mode={mode} period={look === "year" ? year.fy : period} unit={one} pick={showUnit} whole={whole}
      days={(id) => aopDays(year.months, at, addUp(at.map((i) => byMonth(beside.filter((u) => !id || u.id === id), n)[i])).rev, byMonth(beside.filter((u) => !id || u.id === id), n).map((t) => t.planRev))?.days} /> },
    { id: "renewals", title: "Renewals lost or unresolved", about: "By client or product, for the chosen months.", size: 2, show: () => variance("rev") },
    { id: "cost", title: "Cost variance by head", about: "Which cost heads are above or below the AOP.", size: 2, show: () => variance("exp") },
    { id: "ebitda", title: "EBITDA variance", about: "How much of it is revenue and how much is cost.", size: 2, show: () => variance("ebitda") },
    { id: "margin", title: "EBITDA margin trend", about: "The margin by month against the AOP.", size: 2, show: () => <MarginTrend months={year.months} base={end ? base : months} done={done} on={(i) => at.includes(i)} pick={pick} /> },
    { id: "table", title: `${year.fy}, month by month`, about: "Revenue, cost and EBITDA with the AOP in twelve columns.", size: 3, show: () => table12 },
    { id: "advice", title: `${ASSISTANT}'s advice`, about: "Steps to raise revenue and EBITDA, with their worth.", size: 3, show: () => <AIInsightsCard page="dashboard" density="wide" title={`${ASSISTANT}'s advice`} lead={<Advice ideas={ideas} act={act} />} context={{
      org, period, scope, revenue_inr: now.rev, expense_inr: now.exp, ebitda_inr: ebitda(now), ebitda_margin_pct: share(ebitda(now), now.rev), aop_revenue_inr: now.planRev, aop_expense_inr: now.planExp, currency: "INR",
      note: "Insurance broker MIS. Actuals and AOP cover the same months.",
    }} /> },
  ], known = every.filter((k) => !locked || !["fives", "verticals", "map"].includes(k.id)), card = (id: string) => known.find((k) => k.id === id)?.show();
  const below = [...(fives ? ["fives"] : []), "mix", ...(map ? ["map"] : locked ? ["renewals"] : [])];
  const views: { id: View; label: string; count?: number }[] = VIEWS.filter((v) => v !== "verticals" || !locked).map((id) => ({ id, label: VIEW[id], count: id === "advice" ? ideas.length : undefined }));

  // A chart of one's own, with the figures of the page.
  const single = locked || !!one, world: World = { months: year.months, at, units, costs: year.costs.filter((c) => inScope(c.unit)), mix, names, groupings: ways };
  const draw = (wanted: Spec, edit?: () => void) => {
    // As in the table of the verticals, the others stay beside the one that is chosen.
    const s = fitting(wanted, locked, ways), wide = !!one && !locked && (s.by === "unit" || s.by.startsWith("g:")), list = partsOf(wide ? { ...world, units: beside } : world, s.by), time = s.by === "month" ? year.fy : byPolicy(s.by) && ahead ? `Policies of ${mixTime}` : period;
    return (
      <Card className="flex h-full flex-col">
        <CardHeader title={titleOf(s, locked, ways)} right={<><span className="text-[12.5px] text-ink-subtle">{s.figure === "margin" ? "Per cent" : unitOf(cur)}{s.aop && s.form !== "table" && s.form !== "share" && (s.by === "month" || compared) && " · line: AOP"} · {time}</span>{edit && <button type="button" onClick={edit} className={quiet}>Edit</button>}</>} />
        {list.length ? <Plot {...s} list={list} mode={mode} months={year.months} done={done} on={(i) => at.includes(i)} head={waysOf(s.figure, locked, ways).find((w) => w.id === s.by)?.label ?? ""} pick={pick}
          chosen={!wide ? undefined : s.by === "unit" ? one : ways.find((g) => `g:${g.id}` === s.by)?.groups.find((g) => g.units.includes(one))?.id}
          open={s.by === "unit" ? (p) => showUnit(p.key) : s.by.startsWith("g:") && s.by !== "g:company" ? (p) => showUnit(groupValue(s.by.slice(2), p.key)) : s.by === "head" ? (p) => open_line({ name: p.name, figure: "exp", heads: [p.key] }) : s.by === "product" ? (p) => open_line({ name: p.name, figure: "rev", products: [p.key] }) : s.by === "state" ? (p) => open_line({ name: p.name, figure: "rev", state: p.key }) : undefined} /> : <p className="px-5 py-4 text-[13.5px] text-ink-muted">There is nothing to show for this selection.</p>}
      </Card>
    );
  };

  return (
    <div className="fm-home">
      <Hero person={person} chosen={locked ? "" : chosen} badge={badge} hundred={hundred} symbol={cur.symbol} latest={latest}>{notes.length > 0 && notes.join(" ")}</Hero>

      <div className="flex flex-col gap-2.5 empty:hidden print:hidden">
        {!empty && done > 0 && <Band name="YTD" title="Year to date" period={spanLabel(year.months, [0, last])} items={band} on={!span} choose={() => setSpan(null)} />}
        <NewsBand ideas={ideas} products={added(policies, "product")} states={added(policies, "state")} renewals={renewals.filter((r) => inScope(r.unit))} today={today} full={full} money={money} act={act} go={(href) => router.push(href)} />
      </div>

      {/* The choices stay in view on the way down the page. */}
      <div className="fm-choices flex flex-wrap items-center gap-2 print:hidden">
        {done > 0 && <Choice<"mtd" | "ytd" | ""> big label="Period" value={!span ? "ytd" : span[0] === last && span[1] === last ? "mtd" : ""} onChange={(v) => setSpan(v === "ytd" ? null : [last, last])} options={[{ id: "mtd", label: "MTD", title: name }, { id: "ytd", label: "YTD", title: spanLabel(year.months, [0, last]) }]} />}
        <PeriodPicker fy={year.fy} months={year.months} span={span} onChange={setSpan} />
        {!locked && <CompanyVerticalFilter companies={companies} verticals={verticals} value={unit} company={company} onChange={setUnit} onCompanyChange={setCompany} />}
        {!empty && <span className="ml-auto"><ExportButtons reportName={`Dashboard ${scope} ${year.fy}`} containerRef={view === "verticals" ? verticalTable : monthTable} /></span>}
      </div>

      {empty ? <Card><CardBody className="py-14 text-center"><p className="font-serif text-[22px] font-semibold text-ink">{chosen}</p><p className="mt-2 text-[14px] text-ink-muted">Nothing has been entered in {year.fy} yet.</p></CardBody></Card> : <>
      <Kpis look={look} choose={choose} now={now} end={end} base={end ? base : months} at={at} done={done} mode={mode} open={blank ? "Nothing posted yet" : "Not commenced"} />
      <Facts list={facts} />

      <Views list={views} value={view} onChange={open_} />

      {view === "overview" && <>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><div className="min-w-0">{card("months")}</div><div className="min-w-0">{card("waterfall")}</div></div>
        {card("decisions")}
        <div className={cn("grid gap-4 xl:grid-cols-2", below.length === 3 && "min-[1850px]:grid-cols-3")}>{below.map((id, i) => <div key={id} className={cn("min-w-0", below.length % 2 > 0 && i === below.length - 1 && "xl:col-span-2", below.length === 3 && "min-[1850px]:!col-span-1")}>{card(id)}</div>)}</div>
      </>}
      {view === "verticals" && <div ref={verticalTable}>{card("verticals")}</div>}
      {view === "variance" && <div className={cn("grid gap-4 xl:grid-cols-2", !locked && "min-[1850px]:grid-cols-3")}>{(locked ? ["cost", "ebitda"] : ["renewals", "cost", "ebitda"]).map((id, i) => <div key={id} className={cn("min-w-0", i === 2 && "xl:col-span-2 min-[1850px]:col-span-1")}>{card(id)}</div>)}</div>}
      {/* The months are what Export writes from every view but the verticals, so they are always there. */}
      <div ref={monthTable} className={view === "months" ? "min-w-0" : "hidden"}>{table12}</div>
      {view === "months" && card("margin")}
      {view === "advice" && card("advice")}
      {view === "mine" && <MyView board={board} known={known} draw={draw} one={single} groupings={ways} />}
      </>}

      {detail && <Detail line={detail.line} world={detail.todate ? { ...world, at: todate.at, mix: mixOf(book, units, todate.at) } : world} scope={scope} period={detail.todate ? todate.label : period} note={ahead && !detail.todate ? `Policies of ${mixTime}` : undefined}
        mode={detail.todate ? "actual" : mode} compared={compared || !!detail.todate} months={year.months} done={done} on={(i) => (detail.todate ? todate.at : at).includes(i)} pick={pick} full={full} show={(id) => id !== unit && showUnit(id)} close={() => setDetail(null)} />}
    </div>
  );
}

/** The cards a login can choose for My view. */
const CARDS = ["months", "waterfall", "decisions", "fives", "mix", "map", "verticals", "renewals", "cost", "ebitda", "margin", "table", "advice"];
const VIEW = { overview: "Overview", verticals: "Verticals", variance: "Variance analysis", months: "Month by month", advice: `${ASSISTANT}'s advice`, mine: "My view" };
type View = keyof typeof VIEW;
const VIEWS = Object.keys(VIEW) as View[];

function States(of: { book: Book; order: string[]; names: Map<string, string>; time: string; money: (v: number) => string; /** The Sales Map shows the company. */ full: boolean }) {
  const { time, full } = of;
  return (
    <Card className="h-full">
      <CardHeader title="Revenue by state" right={<span className="flex items-center gap-3 text-[12.5px] text-ink-subtle">{time[0]?.toUpperCase() + time.slice(1)}{full && <Link href="/sales-map" className="font-semibold text-navy hover:underline">View map</Link>}</span>} />
      <CardBody><StatesMap {...of} /></CardBody>
    </Card>
  );
}

function MonthTable({ months, year, span, pick, open }: { months: Totals[]; year: Year; span: Span | null; pick: (i: number, extend?: boolean) => void; /** Shows what is behind a row. */ open: (line: Line) => void }) {
  const cur = useCurrency(), all = addUp(months), rows: { label: string; figure: Line["figure"]; of: (t: Totals, i?: number) => React.ReactNode; strong?: boolean; /** Its colour: what is actual, or the AOP. */ is?: "actual" | "aop" }[] = [
    { label: "Actual revenue", figure: "rev", of: (t) => <Money v={t.rev} bare />, strong: true, is: "actual" },
    { label: "AOP revenue", figure: "rev", of: (t) => <Money v={t.planRev} bare />, is: "aop" },
    { label: "Actual cost", figure: "exp", of: (t) => <Money v={t.exp} bare />, strong: true, is: "actual" },
    { label: "AOP cost", figure: "exp", of: (t) => <Money v={t.planExp} bare />, is: "aop" },
    { label: "EBITDA", figure: "ebitda", of: (t) => <Money v={ebitda(t)} bare />, strong: true },
    { label: "EBITDA margin", figure: "margin", of: (t) => (t.rev > 0 ? percent(share(ebitda(t), t.rev)) : "—") },
  ];
  const partial = year.months.filter((m) => m.state === "running" || m.state === "due"), posted = (i: number) => months[i].rev !== 0 || months[i].exp !== 0;
  const nothing = (i: number) => year.months[i].state !== "done" && !posted(i), some = year.months.some((m, i) => partial.includes(m) && posted(i)), many = partial.length > 1;
  const on = (i: number) => !!span && i >= span[0] && i <= span[1];
  return (
    <Card>
      <CardHeader title={`${year.fy}, month by month`} right={<span className="text-[12.5px] text-ink-subtle">{unitOf(cur)}</span>} />
      <div className="overflow-x-auto">
        <table className="fm-table whitespace-nowrap">
          <thead><tr><th className="left-0 !pl-5">Figure</th>{year.months.map((m, i) => <th key={m.label} className="r !px-2"><button onClick={(e) => pick(i, e.shiftKey)} aria-pressed={on(i)} className={cn("hover:underline", on(i) && "underline")}>{m.label}</button></th>)}<th className="r sticky right-0 z-[4]">Year</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={cn(r.is && `is-${r.is}`, r.strong && "font-semibold")}>
                <td className="sticky left-0 z-[1] bg-card !pl-5 text-[13.5px] text-ink"><LineName name={r.label} open={() => open({ name: MEASURE[r.figure].name, figure: r.figure })} /></td>
                {months.map((m, i) => <td key={i} className={cn("r !px-2", on(i) && "on bg-navy/[0.09]", !r.strong && "text-ink-muted")}>{nothing(i) && !r.label.startsWith("AOP") ? "—" : r.of(m)}</td>)}
                <td className="r sticky right-0 z-[1] border-l border-[var(--border)] bg-card font-semibold">{r.of(all)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {partial.length > 0 && <p className="px-5 py-2.5 text-[12.5px] text-ink-subtle">{monthsInWords(partial.map((m) => m.label))} {many ? "are" : "is"} {some ? "not complete" : "not posted yet"}. The Year column {some ? `includes ${many ? "them" : "it"} for revenue and cost, and` : "has the posted months of revenue and cost, and"} all twelve months {some ? "for" : "of"} the AOP.</p>}
    </Card>
  );
}
