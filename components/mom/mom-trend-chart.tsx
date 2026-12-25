"use client";

import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { axisTick, gridStroke, tooltipStyle } from "@/lib/ui/chart-theme";

/** Rupees. actual is null for a month that has not started, aop when none is set. */
type Pt = { month: string; actual: number | null; aop: number | null };

export default function MoMTrendChart({ revenue, expense }: { revenue: Pt[]; expense: Pt[] }) {
  return (
    <div className="overflow-hidden rounded-[14px] border border-[var(--border)] bg-card shadow-soft">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--border-2)] px-5 py-3.5">
        <h3 className="flex-1 font-serif text-[15.5px] font-bold text-navy">Revenue and expense, actual against AOP</h3>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-muted"><i className="h-3 w-2.5 rounded-sm bg-[var(--navy-3)]" />Actual</span>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-muted"><i className="w-4 border-t-2 border-dashed border-[var(--text)]" />AOP</span>
      </div>
      <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">
        <Months title="Revenue" data={revenue} color="var(--navy-3)" />
        <Months title="Expense" data={expense} color="var(--orange)" />
      </div>
    </div>
  );
}

function Months({ title, data, color }: { title: string; data: Pt[]; color: string }) {
  const currency = useCurrency(), money = (v: number) => formatCurrencyLakhs(v, currency);
  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink"><i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />{title}</div>
      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={gridStroke} vertical={false} />
            <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={74} tickFormatter={(v) => money(v).replace(/\.\d+/, "")} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgb(var(--navy-rgb) / 0.08)" }} formatter={(v: number) => money(v)} />
            <Bar dataKey="actual" name="Actual" fill={color} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
            <Line dataKey="aop" name="AOP" stroke="var(--text)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
