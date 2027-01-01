import { cn } from "@/lib/utils";

/** An amount with its symbol and its unit set small, in the colour around it. */
export default function Amount({ text }: { text: string }) {
  const p = /^(-?)([^\d-]*)([\d,.]+)(.*)$/.exec(text), small = "text-[0.6em] font-medium opacity-75";
  return p ? <>{p[1] && "−"}{p[2] && <span className={cn(small, "mr-px")}>{p[2]}</span>}{p[3]}{p[4] && <span className={cn(small, p[4] === "%" ? "ml-0.5" : "ml-1")}>{p[4].trim()}</span>}</> : <>{text}</>;
}

/** Up or down, drawn: it takes the colour of the text around it. */
export const Arrow = ({ up }: { up: boolean }) => <svg aria-hidden viewBox="0 0 10 8" className={cn("inline-block h-[7px] w-[9px] flex-shrink-0 fill-current", !up && "rotate-180")}><path d="M5 0l5 8H0z" /></svg>;
