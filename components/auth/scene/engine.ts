/**
 * The Edme mark afloat behind the sign-in card. Fine strands arrive tangled from the left, pass the crossing
 * of the mark and open into calm, even lines that run behind the card and leave at the other side: the
 * company's "Clarity in Complexity", drawn.
 *
 * Plain WebGL 2, no library. The graphics card works every strand out from a handful of numbers, so the
 * processor stays free for typing. On a slow computer the scene draws less; without WebGL 2 it does not
 * start, and the flat logo underneath stays.
 */
import { AXIS, CROSS_X, MARK, RIBBONS, at } from "@/lib/brand/edme-mark";

type RGB = [number, number, number];
export type Look = { deep: [RGB, RGB, RGB]; strand: RGB; accent: RGB; blue: RGB; red: RGB };
export type Scene = { press(): void; gather(on: boolean): void; stop(): void };

const STRANDS = 132, STEPS = 200, KEYS = 6;
/** Finest first. A slow computer gets a softer picture with fewer strands, never a slow page. */
const GRADES: [sharp: number, strands: number][] = [[1.5, STRANDS], [1.2, STRANDS], [1, STRANDS], [1, 88], [0.8, 64]];
/** The middle of the mark, in logo pixels, and the distance of the eye, in screen pixels. */
const MID = { x: MARK.x + MARK.w / 2, y: AXIS }, EYE = 1500;
/** With nobody at the page the picture rests, so that a screen left open does not run down the battery. */
const REST = 180_000;

/* ── Shaders ─────────────────────────────────────────────────────────────── */

const BACK_V = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

/** Deep ink with light behind the crossing. A grain finer than one step of colour keeps it free of bands. */
const BACK_F = `#version 300 es
precision highp float;
uniform vec2 u_size, u_c; uniform float u_s, u_dpr, u_open; uniform vec3 u_deep[3];
out vec4 o;
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main(){
  vec2 p = vec2(gl_FragCoord.x, u_size.y * u_dpr - gl_FragCoord.y) / u_dpr, d = (p - u_c) / u_s;
  vec3 c = mix(u_deep[1], u_deep[0], smoothstep(.1, 2.3, length(d * vec2(.8, 1.15))));
  c += u_deep[2] * .55 * exp(-dot(d * vec2(1., 1.25), d * vec2(1., 1.25)) * 1.5) * u_open;
  float high = d.y / (.35 + max(d.x, 0.) * .6);
  c += u_deep[2] * .34 * smoothstep(0., 4., d.x) * exp(-high * high) * u_open;
  o = vec4(c + (grain(gl_FragCoord.xy) - .5) / 255. * 1.6, 1.);
}`;

const STRAND_V = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_v;   // along 0..1, side -1..1
layout(location=1) in vec4 a_s;   // place in the fan -1..1, two phases, tint
layout(location=2) in vec4 a_l;   // width, light, pace, offset
uniform vec2 u_size, u_c, u_ends, u_point; uniform float u_s, u_time, u_flow, u_open, u_pull, u_push, u_room, u_many;
uniform vec3 u_keys[${KEYS}], u_strand, u_accent; uniform float u_front;
out float v_side; out vec3 v_c;

vec3 path(float k){
  float y = a_s.x, p = a_s.y, q = a_s.z, right = max(k, 0.), left = max(-k, 0.), high = u_size.y * .52 / u_s;
  vec3 P = vec3(k, y * .03, .03 * sin(p));
  // The right: every strand finds its own place and keeps it.
  float open = tanh(right * 1.02);
  P.y += y * high * open + open * .010 * sin(k * 3.1 + p + u_time * .45);
  P.z += open * .34 * sin(y * 2.6 + k * .9 + u_time * .13);
  // The left: strands cross, loop and wander.
  float w = smoothstep(.04, u_room, left), loose = w * (1. - u_pull * .8);
  P.y += -y * high * .50 * tanh(left * .95);
  P.y += loose * (.26 * sin(k * 4.1 + p + u_time * .21) + .15 * sin(k * 7.7 + q - u_time * .27) + .05 * sin(k * 12.9 + p * 2.7 + u_time * .36));
  P.x += loose * (.15 * sin(k * 6.3 + q + u_time * .17) + .06 * sin(k * 11.3 + p - u_time * .23));
  P.z += loose * .55 * sin(k * 3.4 + q * 1.7 + u_time * .15);
  // Signing in draws everything together.
  P.yz *= mix(1., .30, u_pull);
  return P;
}
vec2 place(float k, out float z){
  vec3 P = path(k) * u_s; float s = ${EYE}. / (${EYE}. - P.z); z = P.z / u_s;
  vec2 at = u_c + P.xy * s, d = at - u_point;               // the pointer parts them, softly
  return at + d / (length(d) + 1.) * u_push * exp(-dot(d, d) / 16000.);
}
void main(){
  // Half of the steps are for the tangle, where the turns are tight.
  float k = a_v.x < .5 ? mix(u_ends.x, .4, a_v.x * 2.) : mix(.4, u_ends.y, a_v.x * 2. - 1.), z, z2;
  vec2 a = place(k, z), b = place(k + .012, z2), dir = normalize(b - a + 1e-5);
  float near = clamp(z * 1.3 + .5, 0., 1.), half_ = a_l.x * mix(.75, 1.5, near);
  vec2 px = a + vec2(-dir.y, dir.x) * a_v.y * half_;
  gl_Position = vec4(px.x / u_size.x * 2. - 1., 1. - px.y / u_size.y * 2., 0., 1.);

  float t = (k - u_ends.x) / (u_ends.y - u_ends.x), light = a_l.y * mix(.35, 1.2, near);
  light *= smoothstep(0., .05, t) * mix(1., .72, smoothstep(.5, 2.2, k));
  light *= 1. - .84 * exp(-k * k * 13.);                     // they are packed close here
  float behind = fract(a_l.w + u_flow * a_l.z) * 1.35 - t;   // a point of light with a tail
  light += step(.6, fract(a_s.y * 3.7)) * mix(.8, .45, smoothstep(.6, 3., k)) * smoothstep(-.006, .004, behind) * exp(-max(behind, 0.) * 15.) * smoothstep(0., .1, t);
  for (int i = 0; i < ${KEYS}; i++) {                         // one for each key pressed
    vec3 e = u_keys[i]; float g = e.z;                        // which strand, from where, how far on
    if (g > 0. && g < 1.) { float h = k - mix(e.y, 0., g * g * (3. - 2. * g)), off = (a_s.x - e.x) * 26.; light += 2.6 * exp(-off * off) * smoothstep(-.02, .01, h) * exp(-max(h, 0.) * 7.); }
  }
  float front = mix(u_ends.x - .3, u_ends.y + .5, u_open);
  light *= 1. - smoothstep(front - .5, front, k);
  light *= u_front > .5 ? .5 * smoothstep(.20, .34, z) : 1. - smoothstep(.20, .34, z);
  light *= smoothstep(.1, .9, length(b - a) / (.012 * u_s));    // in a tight turn a strand would be a speck
  light *= clamp(u_many - float(gl_InstanceID), 0., 1.);        // strands come and go one by one
  v_side = a_v.y; v_c = mix(u_strand, u_accent, a_s.w) * light;
}`;

const STRAND_F = `#version 300 es
precision mediump float;
in float v_side; in vec3 v_c; out vec4 o;
void main(){ o = vec4(v_c * exp(-v_side * v_side * 4.5), 0.); }`;

const RIBBON_V = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_p;   // from the middle of the mark, in logo pixels
layout(location=1) in vec4 a_q;   // across -1..1, x, distance to a cut end, which ribbon
layout(location=2) in vec3 a_t;   // the way it runs
layout(location=3) in vec4 a_w;   // the way across it, half its width
uniform mat3 u_turn; uniform vec2 u_size, u_m; uniform float u_k, u_cast;
out vec3 v_n, v_t, v_w; out vec4 v_q; out vec2 v_p;
void main(){
  vec3 p = a_p;
  vec2 out_ = normalize(vec2(-a_t.y, a_t.x)) * a_q.x; float spare = 1.5 / u_k;
  p.xy += u_cast > 0. ? out_ * 13. + vec2(5., 13.) : out_ * spare;   // the shadow is wider and a little lower
  vec3 P = u_turn * p * u_k; float s = ${EYE}. / (${EYE}. - P.z); vec2 px = u_m + P.xy * s;
  gl_Position = vec4(px.x / u_size.x * 2. - 1., 1. - px.y / u_size.y * 2., 0., 1.);
  v_t = u_turn * a_t; v_w = u_turn * a_w.xyz; v_n = u_turn * cross(a_t, a_w.xyz); v_p = a_p.xy;
  v_q = a_q; if (u_cast <= 0.) v_q.x *= 1. + spare / max(a_w.w, .6);
}`;

/** Silk: soft light from the upper left, a sheen that follows the run of the ribbon, a lit edge. */
const RIBBON_F = `#version 300 es
precision highp float;
in vec3 v_n, v_t, v_w; in vec4 v_q; in vec2 v_p;
uniform vec3 u_blue, u_red; uniform vec2 u_light; uniform float u_sweep, u_beat, u_cast, u_k;
out vec4 o;
void main(){
  float across = v_q.x, fine = fwidth(across) * .5, red = step(3.5, v_q.w);
  if (u_cast > 0.) { o = vec4(0., 0., 0., u_cast * (1. - smoothstep(.1, 1., abs(across))) * smoothstep(0., 22., v_q.z)); return; }
  float cover = (1. - smoothstep(1. - fine, 1. + fine, abs(across))) * clamp(v_q.z * u_k + .3, 0., 1.);
  across = clamp(across, -1., 1.);
  // The blue is lit harder than the red, so that both hold against the ink; the hues are the logo's own.
  vec3 ink = mix(u_blue * 1.9, u_red, red), hot = mix(ink / max(ink.r, max(ink.g, ink.b)), vec3(1.), mix(.38, .26, red));
  vec3 n = normalize(normalize(v_n) + normalize(v_w) * across * .30), t = normalize(v_t);
  vec3 l = normalize(vec3(-.36 + u_light.x, -.62 + u_light.y, .72)), h = normalize(l + vec3(0., 0., 1.));
  float d = max(dot(n, l), 0.), th = dot(t, h), silk = pow(max(1. - th * th, 0.), 14.) * pow(max(dot(n, h), 0.), 26.);
  vec3 c = ink * (mix(.36, .24, red) + mix(.95, 1.02, red) * d * d);
  c += hot * silk * mix(.60, .46, red);
  c += hot * .22 * pow(clamp(1. - n.z, 0., 1.), 3.);
  c += hot * .10 * smoothstep(.80, .97, abs(across));        // the woven edge
  // Where a ribbon passes under another it is in shade.
  vec2 x = v_p - vec2(${(CROSS_X - MID.x).toFixed(1)}, 0.);
  float over = max((v_q.w < 5.5 ? abs(x.y - x.x * .885) * .749 : 99.) - 7., 0.) / 11.;
  c *= 1. - .62 * exp(-over * over) * (1. - smoothstep(40., 70., abs(x.x)));
  float run = (v_q.y - u_sweep) / 44.;                       // light running along the ribbons
  c += hot * .55 * exp(-run * run);
  c += hot * u_beat * exp(-dot(x, x) / 9000.);
  o = vec4(pow(c, vec3(.4545)) * cover, cover);
}`;

/* ── Meshes ──────────────────────────────────────────────────────────────── */

/** How far each ribbon stands towards the eye, and how it leans, along its length (u: 0 at the left of the mark, 1 at the right). */
const wave = (u: number, at: number, wide: number) => Math.exp(-(((u - at) / wide) ** 2));
const FORM: ((u: number) => [z: number, lean: number])[] = [
  (u) => [-6 - 14 * wave(u, 0.12, 0.13), 0.5 - 2.2 * u], (u) => [-6 - 14 * wave(u, 0.12, 0.13), -0.5 + 2.2 * u],
  (u) => [4 - 36 * wave(u, 0.7, 0.2), 0.7 - 1.4 * u], (u) => [-8 - 28 * wave(u, 0.7, 0.2), -0.7 + 1.4 * u],
  (u) => [-4 + 24 * wave(u, 0.62, 0.2) + 8 * u, 0.55 * Math.sin(u * 5.6 + 0.2)],
  (u) => [4 + 58 * (1 - u) ** 1.6, -0.6 * (1 - u) - 0.27],
  (u) => [14 + 22 * wave(u, 0.72, 0.18) - 10 * wave(u, 0.12, 0.14), -0.55 * Math.sin(u * 5.6 + 0.2)],
];

/** The ribbons as strips. Seen from the front their outline is exactly the logo; only the depth is added. */
function ribbonMesh() {
  const v: number[] = [], runs: [number, number][] = [], unit = (a: number[]) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
  RIBBONS.forEach((r, i) => {
    const xs = [...r.top.x, ...r.bottom.x], x0 = Math.min(...xs), x1 = Math.max(...xs), steps = Math.ceil((x1 - x0) / 5);
    const mid = (x: number) => (at(r.top, x) + at(r.bottom, x)) / 2, z = (x: number) => FORM[i]((x - MARK.x) / MARK.w)[0];
    runs.push([v.length / 14, (steps + 1) * 2]);
    for (let k = 0; k <= steps; k++) {
      const x = x0 + ((x1 - x0) * k) / steps, a = Math.max(x - 3, x0), b = Math.min(x + 3, x1);
      const lap = x > 338 ? 2.5 : 0;                                                                                  // the halves of the blue line overlap at its point
      const y0 = at(r.top, x) - (i === 1 ? lap : 0), y1 = at(r.bottom, x) + (i === 0 ? lap : 0), rise = (mid(b) - mid(a)) / (b - a), lean = FORM[i]((x - MARK.x) / MARK.w)[1];
      const half = (y1 - y0) / 2 / Math.hypot(1, rise), t = unit([1, rise, ((z(b) - z(a)) / (b - a)) * 1.8]);      // light sees the folds a little deeper than they are
      const w = unit([-rise * Math.cos(lean), Math.cos(lean), Math.hypot(1, rise) * Math.sin(lean)]);
      for (const side of [-1, 1]) {
        const depth = z(x) + side * half * Math.tan(lean) * 0.6, near = (EYE - depth) / EYE;                         // undo the perspective, so the flat view is true
        v.push((x - MID.x) * near, ((side < 0 ? y0 : y1) - MID.y) * near, depth, side, x, Math.min(x - x0, x1 - x), i, ...t, ...w, half);
      }
    }
  });
  return { data: new Float32Array(v), runs };
}

/** The same strands every time: chosen numbers, not chance. */
function strandData(count: number) {
  let seed = 20261231;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out: number[] = [];
  for (let n = 0; n < count; n++) {
    // Taken in strides of 47, so that the first 64 or 88 are already spread evenly over the whole fan.
    const i = (n * 47) % count, y = (i / (count - 1)) * 2 - 1, red = Math.abs(Math.abs(y) - 0.4) < 0.085 && rnd() < 0.62 ? 1 : 0, strong = rnd() < 0.16 ? 1 : 0;
    out.push(y, rnd() * 6.283, rnd() * 6.283, red, 1.5 + strong * 0.8 + rnd() * 0.5, 0.10 + rnd() * 0.13 + strong * 0.22, 0.035 + rnd() * 0.05, rnd());
  }
  return new Float32Array(out);
}

/* ── The scene ───────────────────────────────────────────────────────────── */

/**
 * Starts the scene in `host`, with the mark exactly over `place`. `still` draws one picture and no movement.
 * `ready` is called when the first picture is up, `lost` if the graphics card takes it away again.
 */
export function startScene(host: HTMLElement, place: HTMLElement, look: Look, still: boolean, ready: () => void, lost: () => void): Scene | null {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
  if (!context) return null;
  const gl = context;

  function program(v: string, f: string) {
    const p = gl.createProgram()!, at: Record<string, WebGLUniformLocation | null> = {};
    for (const [type, text] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const one = gl.createShader(type)!; gl.shaderSource(one, text); gl.compileShader(one); gl.attachShader(p, one); }
    gl.linkProgram(p);
    return { p, u: (name: string) => (name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name))) };
  }
  const back = program(BACK_V, BACK_F), strand = program(STRAND_V, STRAND_F), ribbon = program(RIBBON_V, RIBBON_F);
  const all = (what: number) => [back, strand, ribbon].every((x) => gl.getProgramParameter(x.p, what));

  const buffer = (data: Float32Array) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); };
  const attribute = (n: number, size: number, stride: number, offset: number, each = 0) => { gl.enableVertexAttribArray(n); gl.vertexAttribPointer(n, size, gl.FLOAT, false, stride * 4, offset * 4); gl.vertexAttribDivisor(n, each); };
  const none = gl.createVertexArray(), lines = gl.createVertexArray(), bands = gl.createVertexArray(), mesh = ribbonMesh();
  gl.bindVertexArray(lines);
  buffer(new Float32Array(Array.from({ length: (STEPS + 1) * 2 }, (_, i) => [(i >> 1) / STEPS, i & 1 ? 1 : -1]).flat())); attribute(0, 2, 2, 0);
  buffer(strandData(STRANDS)); attribute(1, 4, 8, 0, 1); attribute(2, 4, 8, 4, 1);
  gl.bindVertexArray(bands);
  buffer(mesh.data); attribute(0, 3, 14, 0); attribute(1, 4, 14, 3); attribute(2, 3, 14, 7); attribute(3, 4, 14, 10);

  // Where things stand, in CSS pixels.
  let W = 1, H = 1, grade = 0, mark = { x: 0, y: 0, w: 1 };
  const sharp = (g: number) => Math.min(window.devicePixelRatio || 1, GRADES[g][0], Math.sqrt((g ? 2.8e6 : 5e6) / (W * H)));
  function measure() {
    const r = host.getBoundingClientRect(), m = place.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    const w = Math.round(W * sharp(grade)), h = Math.round(H * sharp(grade));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    mark = { x: m.left - r.left + m.width / 2, y: m.top - r.top + m.height / 2, w: Math.max(40, m.width) };
  }

  // What moves. At time 0 the mark faces the eye squarely, over the flat logo it replaces.
  const now = { time: 0, flow: 0, open: 0, glow: 0, pull: 0, rate: 1, tx: 0, ty: 0, push: 0, beat: 0, many: STRANDS };
  const goal = { pull: 0, tx: 0, ty: 0 }, pointer = { x: -9999, y: -9999, speed: 0 };
  const keys = Array.from({ length: KEYS }, () => ({ y: 0, k: 1, t: -9 }));
  let pressed = 0, last = 0, frame = 0, timer = 0, shown = 0, pace = 16, check = 0, pause = 2500, seen = performance.now(), over = false;

  function draw() {
    const t = now.time, S = mark.w, k = S / MARK.w;
    const ry = now.tx * 0.17 + Math.sin(t * 0.31) * 0.17, rx = -now.ty * 0.1 + Math.sin(t * 0.43) * 0.08;
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), turn = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];   // columns
    const mx = mark.x + Math.sin(t * 0.34) * 0.022 * S, my = mark.y + Math.sin(t * 0.55) * 0.045 * S;
    // Where the crossing of the mark is now: the strands pass through it.
    const off = (CROSS_X - MID.x) * k, near = EYE / (EYE - turn[2] * off), ox = mx + turn[0] * off * near, oy = my + turn[1] * off * near;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND); gl.useProgram(back.p); gl.bindVertexArray(none);
    gl.uniform2f(back.u("u_size"), W, H); gl.uniform2f(back.u("u_c"), ox, oy); gl.uniform1f(back.u("u_s"), S);
    gl.uniform1f(back.u("u_dpr"), canvas.width / W); gl.uniform1f(back.u("u_open"), now.glow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const strands = (front: number) => { gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(strand.p); gl.bindVertexArray(lines); gl.uniform1f(strand.u("u_front"), front); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (STEPS + 1) * 2, Math.ceil(now.many)); };
    gl.enable(gl.BLEND); gl.useProgram(strand.p);
    gl.uniform2f(strand.u("u_size"), W, H); gl.uniform2f(strand.u("u_c"), ox, oy); gl.uniform2f(strand.u("u_ends"), -ox / S - 0.36, ((W - ox) * (1 + (0.4 * S) / EYE) + 20) / S); gl.uniform2f(strand.u("u_point"), pointer.x, pointer.y);
    gl.uniform1f(strand.u("u_s"), S); gl.uniform1f(strand.u("u_time"), t); gl.uniform1f(strand.u("u_flow"), now.flow); gl.uniform1f(strand.u("u_open"), now.open);
    gl.uniform1f(strand.u("u_pull"), now.pull); gl.uniform1f(strand.u("u_push"), now.push); gl.uniform1f(strand.u("u_many"), now.many); gl.uniform1f(strand.u("u_room"), Math.min(1.1, Math.max(0.5, (ox / S) * 1.2)));
    gl.uniform3fv(strand.u("u_keys"), keys.flatMap((e) => [e.y, e.k, (t - e.t) / 0.85]));
    strands(0);

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(ribbon.p); gl.bindVertexArray(bands);
    gl.uniformMatrix3fv(ribbon.u("u_turn"), false, turn); gl.uniform2f(ribbon.u("u_size"), W, H); gl.uniform2f(ribbon.u("u_m"), mx, my); gl.uniform1f(ribbon.u("u_k"), k);
    gl.uniform2f(ribbon.u("u_light"), now.tx * 0.3 + Math.sin(t * 0.37) * 0.35, now.ty * 0.2 + Math.sin(t * 0.29) * 0.15);
    gl.uniform1f(ribbon.u("u_sweep"), MARK.x - 200 + ((now.flow * 0.16) % 1) * 1900); gl.uniform1f(ribbon.u("u_beat"), now.beat);
    for (const cast of [0.62, 0]) { gl.uniform1f(ribbon.u("u_cast"), cast); for (const [from, n] of mesh.runs) gl.drawArrays(gl.TRIANGLE_STRIP, from, n); }

    strands(1);
  }

  function step(dt: number) {
    const ease = (from: number, to: number, speed: number) => from + (to - from) * (1 - Math.exp(-dt * speed));
    now.time += dt; now.rate = ease(now.rate, goal.pull ? 7 : 1, 2); now.flow += dt * now.rate;
    now.open = Math.min(1, now.open + dt / 1.9); now.glow = ease(now.glow, 1, 1.8); now.pull = ease(now.pull, goal.pull, 3.2);
    now.tx = ease(now.tx, goal.tx, 2.4); now.ty = ease(now.ty, goal.ty, 2.4);
    now.push = ease(now.push, Math.min(26, pointer.speed * 0.05), 6); pointer.speed = ease(pointer.speed, 0, 4);
    now.many += Math.max(-dt * 30, Math.min(dt * 30, GRADES[grade][1] - now.many));
    let beat = now.pull * 0.4;
    for (const e of keys) { const g = (now.time - e.t) / 0.85; if (g > 0.85 && g < 2) beat += 0.5 * Math.sin(((g - 0.85) / 1.15) * Math.PI); }
    now.beat = ease(now.beat, Math.min(beat, 1), 9);
  }

  /** What one picture of grade g costs the graphics card, in milliseconds. It is not for showing. */
  function cost(g: number) {
    const was = grade, many = now.many; grade = g; now.many = GRADES[g][1]; measure();
    const from = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    grade = was; now.many = many; return performance.now() - from;
  }

  /** The first pictures are unseen trials: the quickest says how much this computer can draw. */
  const trials: number[] = [];
  function trial() {
    const n = trials.push(cost(0)), best = Math.min(...trials.slice(1));
    if (n < 4 || (n < 10 && best > 8 && best <= 60)) { frame = requestAnimationFrame(trial); return; }       // a card at rest needs a few pictures to wake up
    // Perhaps the computer is only busy just now: the flat logo stays, and five more pictures over half a minute ask again.
    if (best > 60) { if (n < 9) timer = window.setTimeout(trial, 1000 * 2 ** (n - 4)); else stop(); return; }
    grade = best <= 8 ? 0 : best <= 12 ? 1 : best <= 17 ? 2 : best <= 26 ? 3 : 4;
    now.many = GRADES[grade][1]; measure(); last = seen = performance.now(); check = last + pause; frame = requestAnimationFrame(tick);
  }

  /** Pictures that come late because they are dear: draw less. Room to spare after a busy start: draw more. */
  function fit() {
    const late = pace > 24 && grade < GRADES.length - 1, dear = (g: number, limit: number) => Math.min(cost(g), cost(g)) > limit;
    if (late && dear(grade, 10)) { grade++; pause = 2500; }    // late alone is no reason: browsers also hold frames back
    else if (grade && pause < 20_000 && !dear(grade - 1, 8)) { grade--; pause = 2500; }
    else pause = Math.min(pause * 2, 20_000);                  // ask less and less often
    measure(); draw(); check = performance.now() + pause;
  }

  function tick(ms: number) {
    if (ms - seen > REST) { frame = 0; return; }
    frame = requestAnimationFrame(tick);
    const gap = ms - last; if (gap < 12) return;               // no more than a screen needs
    last = ms;
    step(Math.min(gap, 50) / 1000); draw();
    if (++shown === 2) ready();
    pace += (Math.min(gap, 100) - pace) * 0.05;
    if (ms > check) fit();
  }
  const wake = () => { seen = performance.now(); if (!frame && !still) { last = seen; frame = requestAnimationFrame(tick); } };

  const move = (e: PointerEvent) => {
    const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (pointer.x > -9000) pointer.speed = Math.min(900, pointer.speed + Math.hypot(x - pointer.x, y - pointer.y) * 6);
    pointer.x = x; pointer.y = y; goal.tx = (x / W) * 2 - 1; goal.ty = (y / H) * 2 - 1; wake();
  };
  const leave = () => { goal.tx = goal.ty = 0; };
  const sizes = new ResizeObserver(() => { measure(); draw(); });       // a new size empties the canvas
  function stop() {
    if (over) return; over = true;
    window.clearTimeout(timer); cancelAnimationFrame(frame); frame = -1; sizes.disconnect(); canvas.removeEventListener("webglcontextlost", taken); canvas.remove();
    window.removeEventListener("pointermove", move); window.removeEventListener("keydown", wake); document.documentElement.removeEventListener("pointerleave", leave);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  const taken = () => { stop(); lost(); };

  function begin() {
    if (!all(gl.LINK_STATUS)) { stop(); return; }
    // The colours stay as they are while the page is open.
    const linear = (c: RGB) => c.map((x) => Math.pow(x, 2.2));
    gl.useProgram(back.p); gl.uniform3fv(back.u("u_deep"), look.deep.flat());
    gl.useProgram(strand.p); gl.uniform3fv(strand.u("u_strand"), look.strand); gl.uniform3fv(strand.u("u_accent"), look.accent);
    gl.useProgram(ribbon.p); gl.uniform3fv(ribbon.u("u_blue"), linear(look.blue)); gl.uniform3fv(ribbon.u("u_red"), linear(look.red));
    if (still) now.open = now.glow = 1;
    measure(); draw(); host.appendChild(canvas); sizes.observe(host); sizes.observe(place);
    if (still) { ready(); return; }
    window.addEventListener("pointermove", move, { passive: true }); window.addEventListener("keydown", wake); document.documentElement.addEventListener("pointerleave", leave);
    frame = requestAnimationFrame(trial);
  }

  // The shaders get ready beside the page, so that typing never waits for them.
  const beside = gl.getExtension("KHR_parallel_shader_compile");
  const poll = () => { if (beside && !all(beside.COMPLETION_STATUS_KHR)) timer = window.setTimeout(poll, 25); else begin(); };
  canvas.addEventListener("webglcontextlost", taken); timer = window.setTimeout(poll, 25);

  return {
    /** A key pressed in the form: a point of light runs from the card to the mark. */
    press() { const e = keys[pressed++ % KEYS]; e.y = Math.sin(pressed * 2.4) * 0.42; e.k = Math.min(1.35, ((W - mark.x) / mark.w) * 0.8); e.t = now.time; },
    /** While signing in, everything draws together. */
    gather(on) { goal.pull = on ? 0.55 : 0; },
    stop,
  };
}
