/**
 * Silver Tide's two figures and the boat, X-rayed: the skeleton in white inside clothes drawn as
 * lofted rings (each garment a stack of cross-sections with lines down it and a translucent
 * cloth between), lanterns in amber. The 3D heads (the face screen's, replaying the voices) go
 * on at the returned head place; a figure too small to sing gets a plain skull instead.
 *
 * Local frame: f forward, u up, s to the figure's side; Frame turns it by yaw about y.
 */
import { V } from "../ui/colors.ts";
import { AMBER, LOOK, P, TAU, lerp, smooth, wave, lantern, type Ctx, type L3 } from "./world.ts";

export class Frame {
  private c: number;
  private s: number;
  constructor(
    readonly x: number,
    readonly y: number,
    readonly z: number,
    readonly yaw: number,
  ) {
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
  }
  /** local (forward, up, side) → world */
  p(f: number, u: number, sd: number): L3 {
    return [this.x + f * this.c + sd * this.s, this.y + u, this.z - f * this.s + sd * this.c];
  }
  head(f: number, u: number, sd: number): HeadPlace {
    const [x, y, z] = this.p(f, u, sd);
    return { x, y, z, yaw: this.yaw };
  }
}

export interface HeadPlace {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type HeadMode = "3d" | "skull";

// ------------------------------------------------------------------ drawing helpers

function pl(c: Ctx, F: Frame, pts: L3[], color: string, width: number, alpha: number, hot = false, close = false): void {
  P.reset();
  for (const [f, u, s] of pts) P.p(...F.p(f, u, s));
  c.b.poly(P, color, width, { alpha, hot, close });
}

/** a ring of a garment: n points round an ellipse at height u (angle 0 is forward), from a0 to a1 */
function ring(cf: number, u: number, rf: number, rs: number, n: number, a0 = 0, a1 = TAU, warp?: (a: number) => [number, number]): L3[] {
  const out: L3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    const [df, du] = warp ? warp(a) : [0, 0];
    out.push([cf + rf * Math.cos(a) + df, u + du, rs * Math.sin(a)]);
  }
  return out;
}

export interface Cloth {
  rings: L3[][];
  line: string;
  fill: string;
  /** ring alpha, the lines down it, the cloth's alpha */
  alpha: number;
  fillAlpha: number;
  /** every how many points a line runs down the garment */
  every?: number;
}

/** a garment: its rings, the lines down it, and a translucent cloth between them */
function cloth(c: Ctx, F: Frame, g: Cloth): void {
  const W = g.rings.map((r) => r.map(([f, u, s]) => F.p(f, u, s)));
  for (let k = 0; k < W.length; k++) {
    P.reset();
    for (const p of W[k]) P.p(...p);
    c.b.poly(P, g.line, k === W.length - 1 ? 1.3 : 1.05, { alpha: k === W.length - 1 ? Math.min(1, g.alpha * 1.3) : g.alpha });
    if (k > 0) c.f.strip(W[k - 1], W[k], g.fill, g.fillAlpha);
  }
  const n = W[0].length, every = g.every ?? 3;
  for (let j = 0; j < n; j += every) {
    P.reset();
    for (const r of W) P.p(...r[Math.min(j, r.length - 1)]);
    c.b.poly(P, g.line, 0.85, { alpha: g.alpha * 0.6 });
  }
}

/** a tube along a polyline of joints (a sleeve, a trouser leg): rings of the given radii */
function tube(path: L3[], radii: number[], n = 12): L3[][] {
  const out: L3[][] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    let d: L3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(...d) || 1;
    d = [d[0] / L, d[1] / L, d[2] / L];
    // two perpendiculars: one in the side plane where it can be
    let e1: L3 = [-d[1], d[0], 0];
    const l1 = Math.hypot(...e1);
    e1 = l1 < 0.2 ? [0, 0, 1] : [e1[0] / l1, e1[1] / l1, 0];
    const e2: L3 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
    const r = radii[i];
    const rg: L3[] = [];
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * TAU;
      rg.push([path[i][0] + r * (Math.cos(t) * e1[0] + Math.sin(t) * e2[0]), path[i][1] + r * (Math.cos(t) * e1[1] + Math.sin(t) * e2[1]), path[i][2] + r * (Math.cos(t) * e1[2] + Math.sin(t) * e2[2])]);
    }
    out.push(rg);
  }
  return out;
}

/** points along a polyline, every `step` cm (a sleeve's rings sit evenly down the arm) */
function along(pts: L3[], steps: number): L3[] {
  const out: L3[] = [];
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]));
  const total = seg.reduce((a, b) => a + b, 0);
  for (let k = 0; k <= steps; k++) {
    let d = (k / steps) * total, i = 0;
    while (i < seg.length - 1 && d > seg[i]) d -= seg[i++];
    const u = seg[i] ? d / seg[i] : 0;
    out.push([lerp(pts[i][0], pts[i + 1][0], u), lerp(pts[i][1], pts[i + 1][1], u), lerp(pts[i][2], pts[i + 1][2], u)]);
  }
  return out;
}

/** a bone: a doubled shaft with knobbed ends */
function bone(c: Ctx, F: Frame, a: L3, d: L3, w: number, alpha: number): void {
  const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const L = Math.hypot(v[0], v[1], v[2]) || 1;
  let n: L3 = [-v[1] / L, v[0] / L, 0];
  if (Math.hypot(n[0], n[1]) < 0.2) n = [0, 0, 1];
  const o = (p: L3, k: number): L3 => [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k];
  pl(c, F, [o(a, w), o(d, w * 0.8)], V.white, 1.05, alpha * 0.8);
  pl(c, F, [o(a, -w), o(d, -w * 0.8)], V.white, 1.05, alpha * 0.8);
  for (const [p, r] of [[a, w * 1.6], [d, w * 1.4]] as [L3, number][]) {
    const pts: L3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * TAU;
      pts.push([p[0] + r * Math.cos(t), p[1] + r * Math.sin(t), p[2]]);
    }
    pl(c, F, pts, V.white, 0.85, alpha * 0.55);
  }
}

/** spine, ribs, sternum and pelvis from the pelvis's height up to the neck */
function torso(c: Ctx, F: Frame, pelvis: number, neck: number, lean: number, alpha: number, scale = 1): void {
  const spine: L3[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    spine.push([-6 * scale + lean * u * (neck - pelvis) - 2.5 * Math.sin(u * Math.PI), lerp(pelvis, neck, u), 0]);
  }
  pl(c, F, spine, V.white, 1.3, alpha, true);
  for (let i = 1; i < 12; i++) {
    const [f, u] = spine[i];
    pl(c, F, [[f - 1.6, u, -1.4], [f - 1.6, u, 1.4]], V.white, 0.85, alpha * 0.6);
  }
  const H = neck - pelvis;
  for (let r = 0; r < 8; r++) {
    const u = pelvis + H * (0.4 + 0.065 * r);
    const k = (Math.sin(((r + 1) / 9) * Math.PI) * 0.35 + 0.65) * scale;
    pl(c, F, ring(-6 * scale + lean * (u - pelvis) + 3, u, 9.5 * k, 12.5 * k, 20, -Math.PI * 0.95, Math.PI * 0.95), V.white, 0.85, alpha * 0.55);
  }
  pl(c, F, [[3.5 + lean * H * 0.62, pelvis + H * 0.62, 0], [4 + lean * H * 0.86, pelvis + H * 0.86, 0]], V.white, 1.05, alpha * 0.8);
  pl(c, F, ring(-2, pelvis + 4, 8 * scale, 13 * scale, 24), V.white, 1.05, alpha * 0.7);
  pl(c, F, ring(-2, pelvis - 3, 5 * scale, 8 * scale, 20), V.white, 0.85, alpha * 0.5);
}

/** an arm from the shoulder: forward swing, outward lift, elbow bend (rad); lengths in cm */
function armPose(sh: L3, side: number, fwd: number, out: number, bend: number, up = 29, fore = 26): [L3, L3] {
  const dir = (a: number, o: number): L3 => [Math.sin(a) * Math.cos(o), -Math.cos(a) * Math.cos(o), side * Math.sin(o)];
  const d1 = dir(fwd, out);
  const el: L3 = [sh[0] + up * d1[0], sh[1] + up * d1[1], sh[2] + up * d1[2]];
  const d2 = dir(fwd + bend, out * 0.5);
  return [el, [el[0] + fore * d2[0], el[1] + fore * d2[1], el[2] + fore * d2[2]]];
}

/** a plain skull for a figure whose 3D head isn't drawn */
export function skull(c: Ctx, h: HeadPlace, alpha = 0.85): void {
  const F = new Frame(h.x, h.y, h.z, h.yaw);
  pl(c, F, ring(1, 14, 9.5, 7.8, 24), V.white, 1.05, alpha * 0.8);
  const side: L3[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * TAU;
    side.push([1 + 9.5 * Math.cos(a), 15 + 10.5 * Math.sin(a), 0]);
  }
  pl(c, F, side, V.white, 1.05, alpha);
  pl(c, F, [[8, 8, 0], [10, 2, 0], [6, -1, 0], [0, 3, 0]], V.white, 1.05, alpha * 0.8);
  pl(c, F, [[2, 6, 0], [2, -2, 0]], V.white, 1.05, alpha * 0.6);
}

// ------------------------------------------------------------------ the keeper

export interface KeeperPose {
  /** the lantern arm: 0 hanging at her side, 1 held up in front */
  raise: number;
  /** extra bend at the elbow (rad): the arm folds in before it lowers */
  elbow?: number;
  lit: number;
  head?: HeadMode;
  /** wind in the mantle (0..1) */
  wind?: number;
}

/** the keeper: a fitted gown under a long hooded mantle (open at the front and the face), a bell
 *  sleeve on the lantern arm, her skeleton inside, the lantern hanging from her fist */
export function keeper(c: Ctx, F: Frame, pose: KeeperPose): { head: HeadPlace; lantern: L3 } {
  const t = c.t;
  const A = 0.8;
  const pelvis = 92, neck = 140;
  torso(c, F, pelvis, neck, 0.02, A);
  for (const s of [-1, 1]) {
    bone(c, F, [-2, pelvis - 4, 9 * s], [1, 48, 8 * s], 1.6, A * 0.8);
    bone(c, F, [1, 48, 8 * s], [-1, 8, 8 * s], 1.4, A * 0.8);
  }
  const sh = neck - 4;
  for (const s of [-1, 1]) pl(c, F, [[2, neck - 6, 1.5 * s], [-1, sh, 17 * s]], V.white, 1.05, A * 0.8);
  // the free arm, under the mantle, holding it closed
  const [fe, fw] = armPose([-1, sh, -17], -1, 0.35, 0.05, 0.9);
  bone(c, F, [-1, sh, -17], fe, 1.3, A * 0.7);
  bone(c, F, fe, fw, 1.1, A * 0.7);
  // the lantern arm
  const r = smooth(pose.raise);
  const [el, wr] = armPose([-1, sh, 17], 1, lerp(0.06, 1.5, r), lerp(0.1, 0.18, r), lerp(0.12, -0.3, r) + (pose.elbow ?? 0));
  bone(c, F, [-1, sh, 17], el, 1.3, A);
  bone(c, F, el, wr, 1.1, A);
  const wind = (pose.wind ?? 0.6) * (0.6 + 0.4 * Math.sin(t * 0.7));
  const sway = (u: number) => (a: number): [number, number] => {
    const low = Math.max(0, 1 - u / 140);
    return [-low * (8 + 6 * wind * Math.sin(t * 1.3 + a * 2 + u * 0.03)) * (0.6 + 0.4 * Math.cos(a)) - low * 6 * wind, 0];
  };
  const blue = LOOK.bright, mid = LOOK.line;
  // the gown: fitted to the chest and waist, falling straight to the floor
  const gown: [number, number, number, number][] = [[124, 3, 11.5, 15.5], [112, 3, 11, 14.5], [101, 2, 11, 15], [86, 1, 13, 17.5], [62, 0, 15.5, 19.5], [36, -1, 18, 21.5], [8, -2, 20, 23]];
  cloth(c, F, { rings: gown.map(([u, cf, rf, rs]) => ring(cf, u, rf, rs, 24, 0, TAU, sway(u))), line: mid, fill: LOOK.fill, alpha: 0.5, fillAlpha: 0.07, every: 3 });
  // the mantle: from a yoke over the shoulders, open down the front, flaring to the hem
  const mantle: [number, number, number, number, number][] = [[140, -1, 12, 21, 0], [130, -2, 15, 23, 0.25], [112, -4, 17, 24, 0.42], [88, -6, 20, 26.5, 0.55], [60, -8, 23.5, 29.5, 0.62], [32, -10, 26.5, 32, 0.68], [6, -12, 28.5, 34, 0.72]];
  cloth(c, F, {
    rings: mantle.map(([u, cf, rf, rs, gap]) => ring(cf, u - 3 * 0, rf, rs, 26, gap, TAU - gap, (a) => {
      const [df] = sway(u)(a);
      // the shoulders slope away from the neck
      return [df, u > 135 ? -5 * Math.pow(Math.sin(a), 2) : 0];
    })),
    line: blue, fill: LOOK.fill, alpha: 0.7, fillAlpha: 0.12, every: 2,
  });
  // the bell sleeve round the lantern arm, wider at the cuff
  const sleevePath = along([[-1, sh, 18], el, wr], 6);
  cloth(c, F, { rings: tube(sleevePath, [7, 6.5, 6.5, 7, 8, 9.5, 11]), line: blue, fill: LOOK.fill, alpha: 0.65, fillAlpha: 0.1, every: 2 });
  // the hood: an ellipsoid shell round the head, open at the face, its peak a little back
  const H: L3 = [4.5, 156, 0];
  const hood: L3[][] = [];
  for (let i = 0; i <= 8; i++) {
    const v = lerp(-13, 15, i / 8);
    const k = Math.sqrt(Math.max(0.05, 1 - Math.pow(v / 16.5, 2)));
    const open = v > -9 && v < 11 ? 0.95 * Math.sin(((v + 9) / 20) * Math.PI) + 0.25 : 0.25;
    hood.push(ring(H[0] - 2.5 - 0.12 * Math.max(0, v), H[1] + v, 13.5 * k + 1.5, 11.5 * k + 1.2, 22, open, TAU - open));
  }
  cloth(c, F, { rings: hood, line: blue, fill: LOOK.fill, alpha: 0.7, fillAlpha: 0.12, every: 2 });
  // the lantern hangs below her fist by its bail
  const lp: L3 = [wr[0] + 2, wr[1] - 24, wr[2] + 1];
  const [lx, ly, lz] = F.p(lp[0], lp[1], lp[2]);
  pl(c, F, [[wr[0] + 1, wr[1] - 2, wr[2]], [wr[0] + 3, wr[1] - 5, wr[2]], [wr[0], wr[1] - 7, wr[2]]], V.white, 1.05, A);
  lantern(c, lx, ly, lz, 1, pose.lit, 0, 0);
  const [hx, hy, hz] = F.p(wr[0] + 1, wr[1] - 5, wr[2]);
  c.b.seg(hx, hy, hz, lx, ly + 15, lz, AMBER, 0.85, 0.7);
  // her light on the cloth: the lantern side of the mantle warms
  if (pose.lit > 0) c.f.glow(lx, ly + 8, lz, 70, AMBER, 0.1 * pose.lit);
  const head = F.head(3, 143, 0);
  if ((pose.head ?? "3d") === "skull") skull(c, head);
  return { head, lantern: [lx, ly, lz] };
}

// ------------------------------------------------------------------ the traveller

export interface TravellerPose {
  /** both arms: forward swing, outward lift, elbow bend */
  armL?: [number, number, number];
  armR?: [number, number, number];
  head?: HeadMode;
  wind?: number;
}

/** the traveller standing: a little taller than the keeper, in a belted tunic, trousers and
 *  boots, a knee-length cloak open at the front, its hood down in folds behind the neck */
export function traveller(c: Ctx, F: Frame, pose: TravellerPose): { head: HeadPlace; hands: [L3, L3] } {
  const t = c.t;
  const A = 0.8;
  const S = 1.07;
  const pelvis = 92 * S, neck = 140 * S, knee = 50 * S;
  torso(c, F, pelvis, neck, 0.01, A, 1.08);
  const legs: L3[][] = [];
  for (const s of [-1, 1]) {
    const hip: L3 = [-2, pelvis - 4, 9.5 * s], kn: L3 = [1, knee, 9 * s], an: L3 = [-1, 9, 9 * s];
    bone(c, F, hip, kn, 1.7, A * 0.8);
    bone(c, F, kn, an, 1.5, A * 0.8);
    legs.push(along([hip, kn, an], 6));
  }
  const sh = neck - 4;
  for (const s of [-1, 1]) pl(c, F, [[2, neck - 6, 1.5 * s], [-1, sh, 19 * s]], V.white, 1.05, A * 0.8);
  const hands: L3[] = [];
  const arms: L3[][] = [];
  for (const [s, a] of [[-1, pose.armL ?? [0.12, 0.08, 0.15]], [1, pose.armR ?? [0.12, 0.08, 0.15]]] as [number, [number, number, number]][]) {
    const shoulder: L3 = [-1, sh, 19 * s];
    const [el, wr] = armPose(shoulder, s, a[0], a[1], a[2], 31, 27);
    bone(c, F, shoulder, el, 1.4, A);
    bone(c, F, el, wr, 1.2, A);
    hands.push(wr);
    arms.push(along([shoulder, el, wr], 5));
  }
  const blue = LOOK.bright, mid = LOOK.line;
  // trousers and boots
  for (const leg of legs) {
    cloth(c, F, { rings: tube(leg.slice(0, 5), [9, 8, 7, 6.5, 6]), line: mid, fill: LOOK.fill, alpha: 0.45, fillAlpha: 0.06, every: 3 });
    cloth(c, F, { rings: tube(leg.slice(4), [6.5, 6.5, 7]), line: blue, fill: LOOK.fill, alpha: 0.6, fillAlpha: 0.09, every: 3 });
  }
  // the tunic, belted
  const tunic: [number, number, number, number][] = [[146, 1, 11.5, 19], [132, 3, 12.5, 18], [116, 3, 12, 16.5], [102, 2, 12, 16.5], [86, 1, 13.5, 18.5], [72, 1, 14.5, 19.5]];
  cloth(c, F, { rings: tunic.map(([u, cf, rf, rs]) => ring(cf, u, rf, rs, 24)), line: mid, fill: LOOK.fill, alpha: 0.5, fillAlpha: 0.07, every: 3 });
  pl(c, F, ring(2.5, 100, 12.8, 17.2, 24), blue, 1.3, 0.85);
  // sleeves, fitted
  for (const arm of arms) cloth(c, F, { rings: tube(arm, [7, 6.5, 6, 5.5, 5, 5.5]), line: mid, fill: LOOK.fill, alpha: 0.5, fillAlpha: 0.07, every: 3 });
  // the cloak from the shoulders to the knee, open at the front, moving in the wind
  const wind = (pose.wind ?? 0.6) * (0.6 + 0.4 * Math.sin(t * 0.8 + 1));
  const cloak: [number, number, number, number, number][] = [[150, -2, 12.5, 22.5, 0.5], [138, -3, 15, 25, 0.6], [118, -5, 16.5, 25.5, 0.85], [96, -7, 18, 27, 0.95], [74, -9, 19.5, 28.5, 1.0], [54, -11, 21, 30, 1.05]];
  cloth(c, F, {
    rings: cloak.map(([u, cf, rf, rs, gap]) => ring(cf, u, rf, rs, 24, gap, TAU - gap, (a) => {
      const low = Math.max(0, 1 - u / 150);
      return [-low * 7 * wind * (1 + Math.sin(t * 1.2 + a * 2)) * (0.5 - 0.5 * Math.cos(a)), u > 145 ? -5 * Math.pow(Math.sin(a), 2) : 0];
    })),
    line: blue, fill: LOOK.fill, alpha: 0.7, fillAlpha: 0.11, every: 2,
  });
  // the hood, down: folds lying behind the neck and over the shoulders
  for (let i = 0; i < 4; i++) {
    const u = 150 + i * 3.2;
    pl(c, F, ring(-6 - i * 1.5, u, 10 - i * 1.5, 13 - i * 2, 16, Math.PI * 0.55, Math.PI * 1.45), blue, 1.05, 0.65);
  }
  const head = F.head(3, 143 * S + 2, 0);
  if ((pose.head ?? "3d") === "skull") skull(c, head);
  return { head, hands: [F.p(...hands[0]), F.p(...hands[1])] };
}

// ------------------------------------------------------------------ the boat

export interface BoatPose {
  /** the oar's stroke phase (rad) */
  stroke: number;
  lit: number;
  sail?: boolean;
  head?: HeadMode;
  /** how far up from the sea the boat sits (0 afloat; a beached boat leans) */
  beached?: boolean;
}

/** the boat at F (forward = the bow), rocking on the sea, a small sail; the traveller seated
 *  aft steering with an oar over the stern. Returns his head's place and the bow lantern. */
export function boat(c: Ctx, F0: Frame, pose: BoatPose): { head: HeadPlace; lantern: L3; frame: Frame } {
  const t = c.t;
  const heave = pose.beached ? 0 : wave(F0.x, F0.z, t);
  const F = new Frame(F0.x, F0.y + heave, F0.z, F0.yaw + (pose.beached ? 0 : 0.04 * Math.sin(t * 0.6)));
  const roll = pose.beached ? 0.06 : 0.03 * Math.sin(t * 0.7 + 0.4);
  const pitch = (f: number, s = 0) => (pose.beached ? 0.04 * f : 0.035 * f * Math.sin(t * 0.9 + 0.7)) + roll * s;
  const L = 230, B = 70, D = 45;
  const blue = LOOK.bright, mid = LOOK.line;
  const NR = 13;
  const ribs: L3[][] = [];
  for (let i = 0; i <= NR; i++) {
    const u = i / NR;
    const f = lerp(-L, L, u);
    const w = B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), 2.2)), 0.6);
    const sheer = D + 18 * Math.pow(Math.abs(2 * u - 1), 2.5);
    const rib: L3[] = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      const s = w * Math.cos(a);
      rib.push([f, -10 + sheer - (sheer + 10) * Math.sin(a) * (0.6 + 0.4 * (1 - Math.abs(2 * u - 1))) + pitch(f, s), s]);
    }
    ribs.push(rib);
    if (i > 0 && i < NR) pl(c, F, rib, mid, 1.05, 0.7);
  }
  // the planking: lines along the hull, and the hull shaded
  for (let k = 0; k <= 12; k += 2) pl(c, F, ribs.map((r) => r[k]), k === 0 || k === 12 ? blue : LOOK.dim, k === 0 || k === 12 ? 1.3 : 0.85, k === 0 || k === 12 ? 0.9 : 0.55);
  const W = ribs.map((r) => r.map(([f, u, s]) => F.p(f, u, s)));
  for (let i = 1; i < W.length; i++) c.f.strip(W[i - 1], W[i], LOOK.fill, 0.12);
  pl(c, F, [[L, D + 18 + pitch(L), 0], [L + 14, D + 40 + pitch(L), 0]], blue, 1.3, 0.9);
  pl(c, F, [[-L, D + 18 + pitch(-L), 0], [-L - 8, D + 30 + pitch(-L), 0]], blue, 1.3, 0.9);
  for (const f of [-40, 90]) pl(c, F, [[f, D - 6 + pitch(f, -B * 0.85), -B * 0.85], [f, D - 6 + pitch(f, B * 0.85), B * 0.85]], mid, 1.05, 0.7);
  // the sail: a mast forward, a boom, a bellied triangle shaded
  if (pose.sail !== false) {
    const mf = 70;
    const base: L3 = [mf, D - 10 + pitch(mf), 0];
    const top: L3 = [mf, 330 + pitch(mf), 0];
    pl(c, F, [base, top], blue, 1.3, 0.9);
    const belly = 18 + 6 * Math.sin(t * 0.9);
    const boom: L3 = [mf - 190, D + 30 + pitch(mf - 190), belly * 0.6];
    pl(c, F, [[mf, D + 30 + pitch(mf), 0], boom], blue, 1.05, 0.85);
    const rows: L3[][] = [];
    for (let i = 0; i <= 6; i++) {
      const v = i / 6;
      const row: L3[] = [];
      for (let j = 0; j <= 8; j++) {
        const u = j / 8;
        const tip = lerp(D + 30, 330, v);
        const f0 = mf, f1 = lerp(mf - 190, mf, v);
        row.push([lerp(f0, f1, u), lerp(tip, lerp(D + 30, 330, v), u) + pitch(lerp(f0, f1, u)), belly * Math.sin(u * Math.PI) * (1 - v) + belly * 0.6 * u * (1 - v)]);
      }
      rows.push(row);
    }
    const SW = rows.map((r) => r.map(([f, u, s]) => F.p(f, u, s)));
    for (let i = 1; i < SW.length; i++) c.f.strip(SW[i - 1], SW[i], LOOK.glint, 0.07);
    for (let i = 0; i < rows.length; i += 2) pl(c, F, rows[i], LOOK.glint, i === 0 ? 1.3 : 0.85, i === 0 ? 0.9 : 0.4);
    pl(c, F, rows.map((r) => r[8]), LOOK.glint, 1.3, 0.85);
    pl(c, F, [rows[0][0], rows[6][0]], LOOK.glint, 1.05, 0.5);
  }
  // the traveller, seated aft facing forward, steering
  const seat = D - 6 + pitch(-40);
  const hipF = -44;
  const A = 0.8;
  const lean = 0.08 + 0.06 * Math.sin(pose.stroke);
  const T = (p: L3): L3 => [p[0] + hipF, p[1] + seat + pitch(p[0] + hipF), p[2]];
  const H = 58;
  const spine: L3[] = [];
  for (let i = 0; i <= 10; i++) spine.push(T([-6 + lean * H * (i / 10), 4 + H * (i / 10), 0]));
  pl(c, F, spine, V.white, 1.3, A, true);
  for (let r = 0; r < 7; r++) {
    const u = 4 + H * (0.38 + 0.08 * r);
    const k = Math.sin(((r + 1) / 8) * Math.PI) * 0.35 + 0.7;
    pl(c, F, ring(-3 + lean * (u - 4), u, 10.5 * k, 14 * k, 18, -Math.PI * 0.95, Math.PI * 0.95).map(T), V.white, 0.85, A * 0.55);
  }
  const legs: L3[][] = [];
  for (const s of [-1, 1]) {
    const pts = [T([-2, 2, 10 * s]), T([42, 6, 11 * s]), T([46, -32, 11 * s]), T([58, -36, 11 * s])];
    pl(c, F, pts, V.white, 1.05, A * 0.85);
    legs.push(along(pts.slice(0, 3), 6));
  }
  const shU = 4 + H - 4, shF = -6 + lean * H;
  const grip = T([shF + 22 + 10 * Math.cos(pose.stroke), shU - 22 + 6 * Math.sin(pose.stroke), 20]);
  const arms: L3[][] = [];
  for (const s of [-1, 1]) {
    const shoulder = T([shF, shU, 19 * s]);
    const hand: L3 = [grip[0] - 6 * s, grip[1], grip[2] + (s < 0 ? -14 : 0)];
    const elbow: L3 = [(shoulder[0] + hand[0]) / 2 - 4, (shoulder[1] + hand[1]) / 2 - 12, (shoulder[2] + hand[2]) / 2 + 4 * s];
    pl(c, F, [T([shF + 6, shU + 2, 2 * s]), shoulder], V.white, 1.05, A * 0.8);
    pl(c, F, [shoulder, elbow, hand], V.white, 1.05, A * 0.9);
    arms.push(along([shoulder, elbow, hand], 5));
  }
  for (const leg of legs) cloth(c, F, { rings: tube(leg, [10, 9.5, 9, 8, 7, 6.5, 6]), line: mid, fill: LOOK.fill, alpha: 0.45, fillAlpha: 0.07, every: 3 });
  for (const arm of arms) cloth(c, F, { rings: tube(arm, [7, 6.5, 6, 5.5, 5, 5.5]), line: mid, fill: LOOK.fill, alpha: 0.5, fillAlpha: 0.07, every: 3 });
  // his cloak, from the shoulders over the seat, open at the front
  const cl: [number, number, number, number][] = [[shU + 8, 12.5, 22, 0.5], [shU - 6, 15, 24, 0.7], [shU - 24, 16.5, 24.5, 0.9], [shU - 42, 18, 26, 1.0], [4, 20, 28, 1.05]];
  cloth(c, F, { rings: cl.map(([u, rf, rs, gap]) => ring(-4 + lean * u - 2, u, rf, rs, 22, gap, TAU - gap).map(T)), line: blue, fill: LOOK.fill, alpha: 0.7, fillAlpha: 0.11, every: 2 });
  for (let i = 0; i < 3; i++) pl(c, F, ring(-8 + lean * H - i * 1.5, shU + 14 + i * 3, 9 - i * 1.5, 12 - i * 2, 14, Math.PI * 0.55, Math.PI * 1.45).map(T), blue, 1.05, 0.65);
  // the oar: from the grip back over the stern quarter into the water
  const pivot: L3 = [-L + 30, D + 8 + pitch(-L + 30), B * 0.7];
  const dir = [pivot[0] - grip[0], pivot[1] - grip[1], pivot[2] - grip[2]];
  const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const blade: L3 = [pivot[0] + (dir[0] / dl) * 150, pivot[1] + (dir[1] / dl) * 150 - 50, pivot[2] + (dir[2] / dl) * 150];
  pl(c, F, [grip, pivot, blade], blue, 1.3, 0.9);
  pl(c, F, [[blade[0] - 14, blade[1] + 18, blade[2]], [blade[0] - 4, blade[1] - 6, blade[2]], [blade[0] + 8, blade[1] - 2, blade[2]], [blade[0] - 2, blade[1] + 22, blade[2]]], blue, 1.05, 0.85, false, true);
  // the bow lantern on its pole
  const pole: L3 = [L - 20, D + 10 + pitch(L - 20), 0];
  const top: L3 = [L - 6, D + 120 + pitch(L - 6), 0];
  pl(c, F, [pole, top, [top[0] + 22, top[1] + 6, 0]], blue, 1.3, 0.9);
  const [lx, ly, lz] = F.p(top[0] + 22, top[1] - 22, 0);
  c.b.seg(...F.p(top[0] + 22, top[1] + 6, 0), lx, ly + 18, lz, AMBER, 0.85, 0.6);
  lantern(c, lx, ly, lz, 1, pose.lit, 0.3, 2);
  const nk = T([shF + 1, shU + 4, 0]);
  const head = F.head(nk[0] + 3, nk[1] + 3, 0);
  if ((pose.head ?? "3d") === "skull") skull(c, head);
  return { head, lantern: [lx, ly, lz], frame: F };
}
