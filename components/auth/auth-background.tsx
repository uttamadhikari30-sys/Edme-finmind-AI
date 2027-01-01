"use client";

import { useEffect, useRef, useState } from "react";
import { useSignInGround } from "@/components/shell/arrive";
import { MARK, MARK_BLUE, MARK_RED } from "@/lib/brand/edme-mark";
import { startScene, type Look, type Scene } from "./scene/engine";

/** Below this width there is no room beside the card to see anything: the engraved ink alone is enough. */
const WIDE = "(min-width: 1240px)";

/** The scene's colours, from the theme in use. */
function lookNow(): Look {
  const css = getComputedStyle(document.documentElement);
  const c = (name: string) => { const v = css.getPropertyValue(name).trim(); return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as Look["blue"]; };
  return { deep: [c("--deep-1"), c("--deep-2"), c("--deep-3")], strand: c("--on-deep"), accent: c("--target"), blue: c("--edme-blue"), red: c("--edme-red") };
}

/**
 * Behind the sign-in card: the Edme mark afloat in the space beside it, its strands running behind the card.
 * The flat logo on engraved ink is there from the first moment and stays wherever the scene cannot run.
 */
export default function AuthBackground() {
  const host = useRef<HTMLDivElement>(null), place = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  useSignInGround();

  useEffect(() => {
    let scene: Scene | null = null, timer = 0, again = 0, spare = 2;
    const wide = window.matchMedia(WIDE), calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = () => {
      window.clearTimeout(timer); window.clearTimeout(again); scene?.stop(); scene = null; setLive(false);
      if (wide.matches && host.current && place.current) scene = startScene(host.current, place.current, lookNow(), calm.matches, () => setLive(true), taken);
    };
    // The graphics card can be taken away, by another program for example: the flat logo stands in, then the scene starts again.
    const taken = () => { scene = null; setLive(false); if (spare-- > 0) again = window.setTimeout(start, 4000); };
    const typed = () => scene?.press();
    const sent = () => { scene?.gather(true); window.clearTimeout(timer); timer = window.setTimeout(() => scene?.gather(false), 3500); };
    const first = window.setTimeout(start, 80);              // the form comes first
    wide.addEventListener("change", start); calm.addEventListener("change", start);
    document.addEventListener("input", typed); document.addEventListener("submit", sent);
    return () => {
      window.clearTimeout(first); window.clearTimeout(timer); window.clearTimeout(again); scene?.stop();
      wide.removeEventListener("change", start); calm.removeEventListener("change", start);
      document.removeEventListener("input", typed); document.removeEventListener("submit", sent);
    };
  }, []);

  return (
    <div ref={host} className="auth-scene" data-live={live || undefined} aria-hidden="true">
      <div className="fm-engraved" />
      <div ref={place} className="auth-mark">
        <svg viewBox={`${MARK.x} ${MARK.y} ${MARK.w} ${MARK.h}`}>
          <path d={MARK_BLUE} fill="var(--edme-blue-lit)" />
          <path d={MARK_RED} fill="var(--edme-red)" />
        </svg>
      </div>
    </div>
  );
}
