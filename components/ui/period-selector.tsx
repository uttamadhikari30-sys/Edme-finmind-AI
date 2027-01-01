"use client";

import { useRouter } from "next/navigation";
import Pick from "@/components/ui/pick";

export default function PeriodSelector({ periods, active, basePath }: { periods: { id: string; period_label: string }[]; active: string; basePath: string }) {
  const router = useRouter();
  const show = (id: string) => { const q = new URLSearchParams(window.location.search); q.set("period", id); router.push(`${basePath}?${q}`); };
  return <Pick label="Period" value={active} onChange={show}>{periods.map((p) => <option key={p.id} value={p.id}>{p.period_label}</option>)}</Pick>;
}
