/**
 * The Edme logo as numbers, traced from public/edme-logo.png and checked against it. Units are the pixels
 * of that file. Each ribbon has an upper and a lower edge: a knot every twenty-odd pixels, a cubic curve
 * between knots. The flat logo (SVG) and the floating one on the sign-in page (3D) both come from here,
 * so they are always the same shape. It is the company's logo: do not redraw it.
 */
export type Edge = { x: number[]; y: number[] };
export type Ribbon = { ink: "blue" | "red"; top: Edge; bottom: Edge };

/** The mark mirrors about this line, apart from the leaf. */
export const AXIS = 255.1;
/** Where the two red ribbons cross. */
export const CROSS_X = 411;
/** The box around the mark. */
export const MARK = { x: 188.9, y: 52, w: 573, h: 406.2 };
/** The point of the blue line at the left, outside and inside. */
const TIP = 368.3, INNER_TIP = 341.5;

const RED_X = [188.9, 215, 240, 256, 272, 290, 308, 326, 346, 366, 388, 410, 432, 454, 474, 494, 516, 540, 566, 594, 624, 656, 690, 726, 761.9];
/** Red, from the upper left down to the lower right. */
const falling: Ribbon = {
  ink: "red",
  top: { x: RED_X, y: [169.1, 169.1, 169.1, 169.5, 170.8, 173.6, 178, 184.7, 195, 207.5, 223.8, 243, 263.3, 283.7, 301.1, 315.5, 327.4, 336.9, 343.9, 348.3, 349.5, 347.2, 341.7, 333.5, 322.6] },
  bottom: { x: RED_X, y: [186.7, 186.7, 186.7, 187, 188.4, 191.2, 195.7, 202.7, 213.8, 228, 246, 265.3, 285.3, 305.2, 322.4, 338.1, 352.8, 365.4, 375, 381.1, 383.9, 383.4, 379.3, 370.9, 358.6] },
};
/** Red, the leaf that makes the ribbons read as an e. */
const LEAF_X = [523.8, 546, 570, 594, 618, 642, 666, 688, 706, 722, 736, 748, 761.9];
const leaf: Ribbon = {
  ink: "red",
  top: { x: LEAF_X, y: [235.5, 238.2, 240.1, 240.8, 240.2, 238.2, 234.5, 229.4, 223.4, 216.3, 208.4, 199.7, 187.6] },
  bottom: { x: LEAF_X, y: [243.6, 251.9, 258.7, 263.2, 265.5, 265.6, 263.7, 260.3, 256.3, 251.7, 246.8, 242, 235.6] },
};
/** Blue, the upper ribbon at the right. It starts underneath the red. */
const FAN_X = [416, 434, 454, 474, 494, 516, 540, 566, 594, 624, 656, 690, 726, 761.9];
const fan: Ribbon = {
  ink: "blue",
  top: { x: [374, 398, ...FAN_X], y: [223.2, 195.6, 174.5, 153.7, 132, 112.7, 96.4, 82.1, 70.9, 62.5, 56.7, 53.4, 52.3, 54.1, 59.7, 69.8] },
  bottom: { x: [374, 386, 398, ...FAN_X], y: [224.4, 232, 222.4, 201.1, 180.9, 161.2, 144.2, 129.6, 116, 104.2, 94.7, 88.3, 85.6, 86.3, 90.4, 97.6, 106.8] },
};
/** Blue, the upper half of the line at the left that ends in a point. */
const line: Ribbon = {
  ink: "blue",
  top: { x: [188.9, 215, 240, 256, 272, 288, 304, 320, 336, 352, TIP], y: [201.9, 201.9, 202, 202, 203, 205.7, 211.2, 218.6, 228.3, 240.3, AXIS] },
  bottom: { x: [188.9, 215, 240, 256, 268, 280, 292, 304, 317, 330, INNER_TIP], y: [219.8, 219.8, 219.7, 219.6, 220, 221.8, 225.1, 229.9, 236.7, 245.7, AXIS] },
};

const mirror = (e: Edge): Edge => ({ x: e.x, y: e.y.map((y) => 2 * AXIS - y) });
const flip = (r: Ribbon): Ribbon => ({ ink: r.ink, top: mirror(r.bottom), bottom: mirror(r.top) });

/** Every ribbon, in the order they are laid down. */
export const RIBBONS: Ribbon[] = [line, flip(line), fan, flip(fan), flip(falling), leaf, falling];

const slope = ({ x, y }: Edge, k: number) => {
  const a = Math.max(k - 1, 0), b = Math.min(k + 1, x.length - 1);
  return (y[b] - y[a]) / (x[b] - x[a]);
};

/** The height of an edge at x. The inside of the blue line runs along the axis once it has reached it. */
export function at(e: Edge, q: number): number {
  const { x, y } = e, last = x.length - 1;
  if (q >= x[last]) return y[last];
  let k = 0;
  while (k < last - 1 && q > x[k + 1]) k++;
  const h = x[k + 1] - x[k], t = Math.max(0, (q - x[k]) / h), s = 1 - t;
  return y[k] * s * s * (1 + 2 * t) + y[k + 1] * t * t * (3 - 2 * t) + h * (slope(e, k) * t * s * s - slope(e, k + 1) * t * t * s);
}

const n = (v: number) => String(Math.round(v * 10) / 10);
const p = (x: number, y: number) => `${n(x)} ${n(y)}`;
/** An edge as SVG curves, left to right or back again. The pen is already on its first point. */
function run(e: Edge, back = false): string {
  const { x, y } = e, d: string[] = [];
  for (let k = 0; k < x.length - 1; k++) {
    const h = (x[k + 1] - x[k]) / 3;
    const a = p(x[k] + h, y[k] + slope(e, k) * h), b = p(x[k + 1] - h, y[k + 1] - slope(e, k + 1) * h);
    d.push(back ? `C${b} ${a} ${p(x[k], y[k])}` : `C${a} ${b} ${p(x[k + 1], y[k + 1])}`);
  }
  return (back ? d.reverse() : d).join("");
}
const first = (e: Edge) => p(e.x[0], e.y[0]), end = (e: Edge) => p(e.x[e.x.length - 1], e.y[e.y.length - 1]);
const outline = (r: Ribbon) => `M${first(r.top)}${run(r.top)}L${end(r.bottom)}${run(r.bottom, true)}Z`;

/** The mark as SVG paths, one per colour. Draw the blue first. */
export const MARK_BLUE =
  `M${first(line.top)}${run(line.top)}${run(mirror(line.top), true)}L${first(mirror(line.bottom))}${run(mirror(line.bottom))}${run(line.bottom, true)}Z` +
  outline(fan) + outline(flip(fan));
export const MARK_RED = outline(flip(falling)) + outline(leaf) + outline(falling);
