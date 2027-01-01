"use client";

import { useEffect, useLayoutEffect, useState } from "react";

const beforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
let left = false;

/** For the ground of the sign-in pages: remembers that it was on the screen until now. */
export function useSignInGround() { beforePaint(() => () => { left = true; }, []); }

/** The same ground lies over the page that follows a sign-in page and fades away, so that the colours do not jump from
 *  one to the other. A page that is opened in any other way appears at once. */
export default function Arrive() {
  const [on, setOn] = useState(false);
  beforePaint(() => { if (left) setOn(true); left = false; }, []);
  return on ? <div aria-hidden className="fm-arrive" onAnimationEnd={() => setOn(false)}><div className="fm-engraved" /></div> : null;
}
