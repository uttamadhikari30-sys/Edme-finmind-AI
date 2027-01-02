import Link from "next/link";
import type { Sharing } from "@/lib/allocation/effect";
import { driverLabel, type Category, type Way } from "@/lib/allocation/model";

/** Names the chosen drivers whose volumes are made up until Finance enters the real ones. */
export default function DemoNote({ d, ways }: { d: Sharing; ways: Way[] }) {
  const names = [...new Set(ways.flatMap((w) => w.filter((s) => s.pct > 0 && d.figures[s.driver]?.demo).map((s) => driverLabel(s.driver))))];
  return names.length ? <>{names.join(", ").replace(/, ([^,]*)$/, " and $1")}: demo volumes until Finance enters the real ones. </> : null;
}

/** Fixed percentages come before the drivers, so a driver would seem to do nothing. */
export const FixedNote = ({ d, category }: { d: Sharing; category: Category }) => !d.fixed || d.frozen || category !== "support" ? null : (
  <p className="mt-2 text-[12.5px] leading-snug text-ink-muted"><b className="font-semibold text-gold">Fixed percentages are in use.</b> They come first for the Support cost that is entered. <Link href="/rule-engine/allocation?show=fixed" className="font-semibold text-navy hover:underline">Open them</Link></p>
);
