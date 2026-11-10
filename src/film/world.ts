/**
 * Silver Tide's world (the Weft video's headland, sea, moon, lanterns, keeper, traveller and boat)
 * redrawn as the face screen draws a head: glowing lines on black, blue for structure and amber
 * for light. Everything is immediate-mode: each frame a shot calls these into one Beams kit.
 *
 * Units are body cm (the heads' own), so a 3D head drops onto a body at true size. y is up, the
 * sea's mean surface is y = 0, and a figure's forward is its `yaw` turned from +x.
 */
import * as THREE from "three";
import { Beams, Poly } from "../ui/render/beams3d.ts";
import { V, mix } from "../ui/colors.ts";

export const AMBER = V.amber;
const P = new Poly();
const TAU = Math.PI * 2;

/** an integer hash → [0, 1): scattered things must not fall on a lattice */
export function hash(n: number): number {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 13), 0x2c1b3c6d);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

// ------------------------------------------------------------------ the sea

/** the sea's height (cm) at x, z: three long swells and a chop */
export function wave(x: number, z: number, t: number): number {
  return (
    22 * Math.sin(x * 0.0021 + z * 0.0013 + t * 0.55) +
    14 * Math.sin(-x * 0.0013 + z * 0.0029 + t * 0.8 + 1.3) +
    7 * Math.sin(x * 0.0061 - z * 0.0047 + t * 1.6 + 2.1) +
    3 * Math.sin(x * 0.015 + z * 0.011 + t * 2.7)
  );
}

export interface SeaOpts {
  x0: number;
  x1: number;
  /** near and far edge (z, near > far) */
  zNear: number;
  zFar: number;
  rows?: number;
  cols?: number;
  /** the moon's glitter: the camera and the moon (world), so the path runs under the moon */
  cam?: THREE.Vector3;
  moon?: THREE.Vector3;
  color?: string;
  /** x of a headland's waterline at z: the sea stops there */
  shore?: (z: number) => number;
}

/** the sea as a wire grid: rows across, denser near, and a few lines running away */
export function sea(b: Beams, t: number, o: SeaOpts): void {
  const rows = o.rows ?? 70, cols = o.cols ?? 0, nx = 220;
  // nothing behind the camera: a line through the near plane draws as a streak across the frame
  if (o.cam) o = { ...o, zNear: Math.min(o.zNear, o.cam.z - 60) };
  const col = o.color ?? V.blueMid;
  for (let i = 0; i <= rows; i++) {
    const u = i / rows;
    const z = o.zNear - Math.pow(u, 1.9) * (o.zNear - o.zFar);
    const x0 = o.shore ? Math.max(o.x0, o.shore(z)) : o.x0;
    if (x0 >= o.x1) continue;
    P.reset();
    for (let k = 0; k <= nx; k++) {
      const x = lerp(x0, o.x1, k / nx);
      P.p(x, wave(x, z, t), z);
    }
    b.poly(P, col, 1.05, { alpha: 0.75 - 0.35 * u });
    // the glitter: short bright strokes along the row where the moon's path crosses it
    if (o.cam && o.moon) {
      const f = (o.cam.z - z) / (o.cam.z - o.moon.z);
      if (f <= 0) continue;
      const gx = o.cam.x + (o.moon.x - o.cam.x) * f;
      const half = 60 + 0.045 * (o.cam.z - z);
      for (let k = 0; k < 7; k++) {
        const h = hash(i * 131 + k * 7 + 3);
        const flick = 0.5 + 0.5 * Math.sin(t * (2.2 + 3 * h) + h * TAU);
        if (flick < 0.35) continue;
        const cx = gx + (h - 0.5) * 2 * half;
        const len = (0.25 + 0.5 * hash(i * 17 + k)) * half * 0.6;
        if (o.shore && cx - len < o.shore(z)) continue;
        const y0 = wave(cx - len, z, t) + 2, y1 = wave(cx + len, z, t) + 2;
        b.seg(cx - len, y0, z, cx + len, y1, z, V.white, 1.3, (0.35 + 0.65 * flick) * (1 - 0.6 * u));
      }
    }
  }
  for (let j = 0; j <= cols; j++) {
    const x = lerp(o.x0, o.x1, j / cols);
    P.reset();
    for (let k = 0; k <= 60; k++) {
      const z = o.zNear - Math.pow(k / 60, 1.9) * (o.zNear - o.zFar);
      if (o.shore && x < o.shore(z)) {
        if (P.n > 1) b.poly(P, V.blueDim, 0.85, { alpha: 0.5 });
        P.reset();
        continue;
      }
      P.p(x, wave(x, z, t), z);
    }
    b.poly(P, V.blueDim, 0.85, { alpha: 0.5 });
  }
}

// ------------------------------------------------------------------ sky

/** a circle of radius r at c, facing the camera */
function facingRing(b: Beams, cam: THREE.Camera, c: THREE.Vector3, r: number, color: string, width: number, alpha: number, hot = false, a0 = 0, a1 = TAU, n = 72): void {
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  P.reset();
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    P.p(c.x + r * (Math.cos(a) * right.x + Math.sin(a) * up.x), c.y + r * (Math.cos(a) * right.y + Math.sin(a) * up.y), c.z + r * (Math.cos(a) * right.z + Math.sin(a) * up.z));
  }
  b.poly(P, color, width, { alpha, hot });
}

/** the moon: a hot rim, a few seas as arcs, and two halo rings */
export function moon(b: Beams, cam: THREE.Camera, c: THREE.Vector3, r: number, t: number): void {
  facingRing(b, cam, c, r, V.white, 2.1, 1, true);
  facingRing(b, cam, c, r * 0.94, V.white, 0.85, 0.35);
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  const seas: [number, number, number][] = [[-0.3, 0.25, 0.22], [0.2, 0.35, 0.16], [0.1, -0.2, 0.28], [-0.35, -0.3, 0.12]];
  for (const [sx, sy, sr] of seas) facingRing(b, cam, c.clone().addScaledVector(right, sx * r).addScaledVector(up, sy * r), sr * r, V.blueMid, 0.85, 0.55);
  const breathe = 1 + 0.02 * Math.sin(t * 0.7);
  facingRing(b, cam, c, r * 1.35 * breathe, V.blueMid, 1.05, 0.45);
  facingRing(b, cam, c, r * 1.85 * breathe, V.blueDim, 0.85, 0.35);
}

/** stars: hashed directions on a dome round `centre`, each a small cross that twinkles */
export function stars(b: Beams, cam: THREE.Camera, centre: THREE.Vector3, radius: number, t: number, n = 320, minEl = 0.02, fade = 1): void {
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  for (let i = 0; i < n; i++) {
    const az = hash(i * 3 + 1) * TAU;
    const el = minEl + Math.pow(hash(i * 3 + 2), 0.8) * (Math.PI / 2 - minEl);
    const p = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).multiplyScalar(radius).add(centre);
    const mag = Math.pow(hash(i * 7 + 5), 3);
    const tw = 0.6 + 0.4 * Math.sin(t * (0.8 + 2.5 * hash(i * 11)) + hash(i * 13) * TAU);
    const s = radius * (0.0011 + 0.0028 * mag);
    const col = hash(i * 5) < 0.25 ? V.white : hash(i * 5) < 0.5 ? mix(V.blue, V.amber, 0.25) : V.blue;
    const a = (0.35 + 0.65 * mag) * tw * fade;
    b.seg(p.x - right.x * s, p.y - right.y * s, p.z - right.z * s, p.x + right.x * s, p.y + right.y * s, p.z + right.z * s, col, 1.05, a);
    b.seg(p.x - up.x * s, p.y - up.y * s, p.z - up.z * s, p.x + up.x * s, p.y + up.y * s, p.z + up.z * s, col, 1.05, a);
  }
}

// ------------------------------------------------------------------ the headland

/** a headland on the left: its sea edge (x) at z, the top's height at x, z, and its face */
export interface Headland {
  edge(z: number): number;
  top(x: number, z: number): number;
}

export const HEADLAND: Headland = {
  edge: (z) => 260 * Math.sin(z * 0.0009) + 140 * Math.sin(z * 0.0023 + 1),
  top: (x, z) => 2400 + 140 * Math.sin(x * 0.0011 + z * 0.0007) + 90 * Math.sin(z * 0.0021) - 0.02 * Math.max(0, -x - 1500),
};

/** the face's sideways jag at height y and depth z (cm, positive out to sea) */
function jag(y: number, z: number): number {
  return 70 * Math.sin(y * 0.006 + z * 0.002) + 40 * Math.sin(y * 0.017 + z * 0.005 + 2) + 18 * Math.sin(y * 0.05 + z * 0.013);
}

/** one cross-section of the headland at z, from inland to the waterline: (x, y) pairs */
export function headlandSection(h: Headland, z: number, inland = -9000, n = 40): [number, number][] {
  const e = h.edge(z);
  const out: [number, number][] = [];
  // the top, inland to the brink (a rounded lip over its last 3 m)
  for (let i = 0; i <= n; i++) {
    const x = lerp(inland, e - 300, i / n);
    out.push([x, h.top(x, z)]);
  }
  const H = h.top(e - 300, z);
  out.push([e - 160, H - 30], [e - 60, H - 120]);
  // the face, top to the water, out over a little scree at the foot
  for (let i = 1; i <= 14; i++) {
    const y = H - 120 - (i / 14) * (H - 120);
    out.push([e + jag(y, z) + 0.06 * (H - y), y]);
  }
  out.push([e + 0.06 * H + 180, -40]);
  return out;
}

export interface HeadlandOpts {
  /** the camera's z: sections behind it are skipped */
  camZ?: number;
  zNear: number;
  zFar: number;
  sections?: number;
  inland?: number;
}

/** the headland as a wireframe: cross-sections at intervals, and lines run along its length */
export function headland(b: Beams, h: Headland, o: HeadlandOpts): void {
  const ns = o.sections ?? 34;
  if (o.camZ !== undefined) o = { ...o, zNear: Math.min(o.zNear, o.camZ - 60) };
  const secs: [number, number][][] = [];
  const zs: number[] = [];
  for (let k = 0; k <= ns; k++) {
    const z = o.zNear - Math.pow(k / ns, 1.6) * (o.zNear - o.zFar);
    zs.push(z);
    const s = headlandSection(h, z, o.inland);
    secs.push(s);
    P.reset();
    for (const [x, y] of s) P.p(x, y, z);
    b.poly(P, V.blueMid, k === 0 ? 1.3 : 1.05, { alpha: k === 0 ? 0.95 : 0.8 });
  }
  // along its length: every few points of the section
  const m = secs[0].length;
  for (let j = 0; j < m; j += j < 30 ? 5 : 1) {
    P.reset();
    for (let k = 0; k <= ns; k++) P.p(secs[k][j][0], secs[k][j][1], zs[k]);
    const brink = j >= 40 && j <= 42;
    b.poly(P, brink ? V.blue : V.blueMid, brink ? 1.3 : 0.85, { alpha: brink ? 0.95 : 0.6 });
  }
}

/** a mesh that hides what is behind the headland (drawn first, depth only) */
export function headlandOccluder(h: Headland, o: HeadlandOpts): THREE.Mesh {
  const ns = 60;
  const rows: [number, number, number][][] = [];
  for (let k = 0; k <= ns; k++) {
    const z = o.zNear - (k / ns) * (o.zNear - o.zFar);
    // set back a hair, so the wire on its surface still passes the depth test
    rows.push(headlandSection(h, z, o.inland).map(([x, y]) => [x - 8, y - 8, z] as [number, number, number]));
  }
  const m = rows[0].length;
  const pos: number[] = [];
  for (let k = 0; k < ns; k++)
    for (let j = 0; j < m - 1; j++) {
      const a = rows[k][j], c = rows[k][j + 1], d = rows[k + 1][j], e = rows[k + 1][j + 1];
      pos.push(...a, ...c, ...d, ...c, ...e, ...d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = -1;
  return mesh;
}

/** a plane just under the troughs: the sea hides what is below it */
export function seaOccluder(): THREE.Mesh {
  const g = new THREE.PlaneGeometry(400000, 400000);
  g.rotateX(-Math.PI / 2);
  g.translate(0, -48, 0);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
  mesh.renderOrder = -1;
  return mesh;
}

// ------------------------------------------------------------------ figures

/** a figure's frame: where it stands, which way it faces (yaw from +x, about y) */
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
  p(f: number, u: number, sd: number): [number, number, number] {
    return [this.x + f * this.c + sd * this.s, this.y + u, this.z - f * this.s + sd * this.c];
  }
  /** a world head placement for a local glottis point */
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

type L3 = [number, number, number];

function pl(b: Beams, F: Frame, pts: L3[], color: string, width: number, alpha: number, hot = false, close = false): void {
  P.reset();
  for (const [f, u, s] of pts) {
    const [x, y, z] = F.p(f, u, s);
    P.p(x, y, z);
  }
  b.poly(P, color, width, { alpha, hot, close });
}

/** an ellipse in the figure's horizontal plane at height u */
function hring(b: Beams, F: Frame, cf: number, u: number, rf: number, rs: number, color: string, width: number, alpha: number, n = 28, a0 = 0, a1 = TAU, sway = (_a: number) => 0): void {
  const pts: L3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    pts.push([cf + rf * Math.cos(a) + sway(a), u, rs * Math.sin(a)]);
  }
  pl(b, F, pts, color, width, alpha);
}

/** a bone: a doubled line (shaft) with knobbed ends */
function bone(b: Beams, F: Frame, a: L3, c: L3, w: number, alpha: number): void {
  const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const L = Math.hypot(d[0], d[1], d[2]) || 1;
  // a perpendicular in the figure's side plane where possible
  let n: L3 = [-d[1] / L, d[0] / L, 0];
  if (Math.hypot(n[0], n[1]) < 0.2) n = [0, 0, 1];
  const o = (p: L3, k: number): L3 => [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k];
  pl(b, F, [o(a, w), o(c, w * 0.8)], V.white, 1.05, alpha * 0.8);
  pl(b, F, [o(a, -w), o(c, -w * 0.8)], V.white, 1.05, alpha * 0.8);
  for (const [p, r] of [[a, w * 1.6], [c, w * 1.4]] as [L3, number][]) {
    const pts: L3[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = (i / 14) * TAU;
      pts.push([p[0] + r * Math.cos(t), p[1] + r * Math.sin(t), p[2]]);
    }
    pl(b, F, pts, V.white, 0.85, alpha * 0.55);
  }
}

/** the spine, ribs and pelvis between pelvis height up and the neck */
function torso(b: Beams, F: Frame, pelvis: number, neck: number, lean: number, alpha: number): void {
  const spine: L3[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    spine.push([-6 + lean * u * (neck - pelvis) - 2.5 * Math.sin(u * Math.PI), lerp(pelvis, neck, u), 0]);
  }
  pl(b, F, spine, V.white, 1.3, alpha, true);
  // vertebrae: short ticks
  for (let i = 1; i < 12; i++) {
    const [f, u] = spine[i];
    pl(b, F, [[f - 1.6, u, -1.4], [f - 1.6, u, 1.4]], V.white, 0.85, alpha * 0.6);
  }
  // the ribs: arcs round the front, smaller at the top and bottom
  const H = neck - pelvis;
  for (let r = 0; r < 8; r++) {
    const u = pelvis + H * (0.4 + 0.065 * r);
    const k = Math.sin(((r + 1) / 9) * Math.PI) * 0.35 + 0.65;
    const cf = -6 + lean * (u - pelvis) + 3;
    hring(b, F, cf, u - 3 * Math.sin(0), 9.5 * k, 12.5 * k, V.white, 0.85, alpha * 0.55, 20, -Math.PI * 0.95, Math.PI * 0.95);
  }
  // the sternum
  pl(b, F, [[3.5 + lean * H * 0.62, pelvis + H * 0.62, 0], [4 + lean * H * 0.86, pelvis + H * 0.86, 0]], V.white, 1.05, alpha * 0.8);
  // the pelvis: a basin
  hring(b, F, -2, pelvis + 4, 8, 13, V.white, 1.05, alpha * 0.7, 24);
  hring(b, F, -2, pelvis - 3, 5, 8, V.white, 0.85, alpha * 0.5, 20);
}

export interface KeeperPose {
  /** the lantern arm: 0 hanging at her side, 1 held up in front */
  raise: number;
  /** false: no hood (the traveller standing, a cloak to the shoulders) */
  hood?: boolean;
  /** wind on the mantle */
  t: number;
  lit: number;
}

/** the keeper: a hooded mantle (dim wire), her skeleton inside (white), the lantern (amber).
 *  Returns her head's place (the glottis) for the 3D head, and the lantern's world position. */
export function keeper(b: Beams, F: Frame, pose: KeeperPose): { head: HeadPlace; lantern: L3 } {
  const A = 0.85;
  const pelvis = 92, neck = 140, lean = 0.02;
  torso(b, F, pelvis, neck, lean, A);
  // legs under the mantle
  for (const s of [-1, 1]) {
    bone(b, F, [-2, pelvis - 4, 9 * s], [1, 48, 8 * s], 1.6, A * 0.9);
    bone(b, F, [1, 48, 8 * s], [-1, 8, 8 * s], 1.4, A * 0.9);
    pl(b, F, [[-3, 4, 8 * s], [-1, 8, 8 * s], [10, 1, 8 * s]], V.white, 1.05, A * 0.7);
  }
  // clavicles
  const sh = neck - 4;
  for (const s of [-1, 1]) pl(b, F, [[2, neck - 6, 1.5 * s], [-1, sh, 17 * s]], V.white, 1.05, A * 0.8);
  // the free arm hangs, a little forward (holding the mantle closed)
  bone(b, F, [-1, sh, -17], [3, sh - 30, -18], 1.3, A * 0.85);
  bone(b, F, [3, sh - 30, -18], [12, sh - 52, -12], 1.1, A * 0.85);
  // the lantern arm: shoulder angle from hanging to forward and up; the elbow bends as it rises
  const r = smooth(pose.raise);
  const a1 = lerp(0.08, 1.55, r); // upper arm from straight down, forwards
  const elb: L3 = [-1 + 30 * Math.sin(a1), sh - 30 * Math.cos(a1), 18];
  const a2 = a1 + lerp(0.15, -0.35, r);
  const wr: L3 = [elb[0] + 26 * Math.sin(a2), elb[1] - 26 * Math.cos(a2), 17];
  bone(b, F, [-1, sh, 17], elb, 1.3, A * 0.9);
  bone(b, F, elb, wr, 1.1, A * 0.9);
  pl(b, F, [wr, [wr[0] + 3, wr[1] - 4, wr[2]], [wr[0] + 1, wr[1] - 7, wr[2]]], V.white, 1.05, A * 0.8);
  // the mantle: rings from the shoulders to the hem, wider and swaying lower down
  const wind = (u: number) => (a: number) => (1 - u / 150) * 6 * Math.sin(pose.t * 1.3 + a * 2 + u * 0.03) - (1 - u / 150) * 10;
  const levels = [142, 128, 112, 96, 78, 60, 42, 24, 6];
  for (const u of levels) {
    const k = (150 - u) / 150;
    hring(b, F, -3 - 6 * k, u, 13 + 22 * k, 21 + 16 * k, V.blueMid, 1.05, u === 6 ? 0.85 : 0.5, 30, 0, TAU, wind(u));
  }
  for (let m = 0; m < 14; m++) {
    const a = (m / 14) * TAU;
    // the arm's side opens where the lantern arm comes out
    const pts: L3[] = [];
    for (const u of levels) {
      const k = (150 - u) / 150;
      pts.push([-3 - 6 * k + (13 + 22 * k) * Math.cos(a) + wind(u)(a), u, (21 + 16 * k) * Math.sin(a)]);
    }
    pl(b, F, pts, V.blueDim, 0.85, 0.55);
  }
  // the hood: arcs behind and over the head
  if (pose.hood !== false) for (let i = 0; i < 5; i++) {
    const u = 146 + i * 6.5;
    const rr = 12.5 - Math.pow(i / 4, 2) * 5;
    hring(b, F, -2 - i * 0.6, u, rr, rr * 0.92, V.blueMid, 1.05, 0.55, 24, Math.PI * 0.42, Math.PI * 1.58);
  }
  if (pose.hood !== false) {
    const hoodTop: L3[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI;
      hoodTop.push([-1 + 13 * Math.cos(a), 150 + 24 * Math.sin(a), 0]);
    }
    pl(b, F, hoodTop, V.blueMid, 1.05, 0.6);
  } else {
    // a collar
    hring(b, F, -2, 141, 11, 15, V.blueMid, 1.05, 0.6, 24);
  }
  // the lantern hangs below her fist by its bail
  const lp: L3 = [wr[0] + 2, wr[1] - 24, wr[2] + 1];
  const [lx, ly, lz] = F.p(lp[0], lp[1], lp[2]);
  lantern(b, lx, ly, lz, 1, pose.lit, pose.t);
  const [hx, hy, hz] = F.p(wr[0] + 1, wr[1] - 5, wr[2]);
  b.seg(hx, hy, hz, lx, ly + 15, lz, AMBER, 0.85, 0.7);
  return { head: F.head(3, 143, 0), lantern: [lx, ly, lz] };
}

/** a lantern: a hexagonal cage, cap and bail; an amber flame and its glow while lit */
export function lantern(b: Beams, x: number, y: number, z: number, s: number, lit: number, t: number, spin = 0): void {
  const h = 15 * s, r = 6 * s;
  const ring = (yy: number, rr: number, color: string, w: number, al: number) => {
    P.reset();
    for (let i = 0; i <= 6; i++) {
      const a = spin + (i / 6) * TAU;
      P.p(x + rr * Math.cos(a), yy, z + rr * Math.sin(a));
    }
    b.poly(P, color, w, { alpha: al });
  };
  const cage = mix(V.blueMid, AMBER, 0.5 * lit);
  ring(y, r, cage, 1.05, 0.9);
  ring(y + h, r * 0.9, cage, 1.05, 0.9);
  ring(y + h + 2.5 * s, r * 0.45, cage, 1.05, 0.8);
  for (let i = 0; i < 6; i++) {
    const a = spin + (i / 6) * TAU;
    b.seg(x + r * Math.cos(a), y, z + r * Math.sin(a), x + 0.9 * r * Math.cos(a), y + h, z + 0.9 * r * Math.sin(a), cage, 0.85, 0.75);
  }
  P.reset();
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    P.p(x + 4 * s * Math.cos(a), y + h + 2.5 * s + 5 * s * Math.sin(a), z);
  }
  b.poly(P, cage, 0.85, { alpha: 0.7 });
  if (lit <= 0.01) return;
  // the flame: a teardrop that flickers, and halo rings round it
  const fl = 1 + 0.12 * Math.sin(t * 13) + 0.07 * Math.sin(t * 29 + 1);
  P.reset();
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * TAU;
    const rr = 2.2 * s * (1 - 0.5 * Math.max(0, Math.sin(a)));
    P.p(x + rr * Math.cos(a), y + 5 * s + (Math.sin(a) > 0 ? 6 * s * fl * Math.sin(a) : 2.4 * s * Math.sin(a)), z);
  }
  b.poly(P, AMBER, 2.1, { alpha: lit, hot: true, close: true });
  for (const [k, al] of [[1.6, 0.5], [2.5, 0.28], [3.6, 0.14]]) {
    P.reset();
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * TAU;
      P.p(x + k * r * fl * Math.cos(a), y + 7 * s + k * r * fl * Math.sin(a), z);
    }
    b.poly(P, AMBER, 1.05, { alpha: al * lit });
  }
}

export interface BoatPose {
  t: number;
  /** the oar's stroke phase (rad) */
  stroke: number;
  lit: number;
}

/** the boat at F (forward = the bow), rocking on the sea; the traveller seated in it, rowing with
 *  a steering oar over the stern. Returns his head's place and the bow lantern's position. */
export function boat(b: Beams, F0: Frame, pose: BoatPose): { head: HeadPlace; lantern: L3; frame: Frame } {
  // rock: heave with the sea at the boat, a little pitch felt as heave at the ends
  const heave = wave(F0.x, F0.z, pose.t);
  const F = new Frame(F0.x, F0.y + heave, F0.z, F0.yaw + 0.04 * Math.sin(pose.t * 0.6));
  const pitch = (f: number) => 0.035 * f * Math.sin(pose.t * 0.9 + 0.7);
  const L = 230, B = 70, D = 45;
  // hull ribs: U sections along its length, narrower to bow and stern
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
      rib.push([f, -10 + sheer - (sheer + 10) * Math.sin(a) * (0.6 + 0.4 * (1 - Math.abs(2 * u - 1))) + pitch(f), w * Math.cos(a)]);
    }
    ribs.push(rib);
    if (i > 0 && i < NR) pl(b, F, rib, V.blueMid, 1.05, 0.7);
  }
  for (let k = 0; k <= 12; k += 2) pl(b, F, ribs.map((r) => r[k]), k === 0 || k === 12 ? V.blue : V.blueDim, k === 0 || k === 12 ? 1.3 : 0.85, k === 0 || k === 12 ? 0.9 : 0.55);
  // stem and stern posts
  pl(b, F, [[L, D + 18 + pitch(L), 0], [L + 14, D + 40 + pitch(L), 0]], V.blue, 1.3, 0.9);
  pl(b, F, [[-L, D + 18 + pitch(-L), 0], [-L - 8, D + 30 + pitch(-L), 0]], V.blue, 1.3, 0.9);
  // thwarts
  for (const f of [-40, 90]) pl(b, F, [[f, D - 6 + pitch(f), -B * 0.85], [f, D - 6 + pitch(f), B * 0.85]], V.blueMid, 1.05, 0.7);
  // the traveller, seated on the aft thwart facing forward, a steering oar in his right hand
  const seat = D - 6 + pitch(-40);
  const hipF = -44;
  const A = 0.85;
  const P2 = (f: number, u: number, s: number): L3 => [f, u + pitch(f), s];
  // torso upright, slight lean into the stroke
  const lean = 0.08 + 0.06 * Math.sin(pose.stroke);
  const T = new Frame(F.x, F.y, F.z, F.yaw);
  const local = (p: L3): L3 => [p[0] + hipF, p[1] + seat, p[2]];
  const shift = (pts: L3[]) => pts.map(local);
  // spine and ribs, drawn in a shifted frame
  const H = 56;
  const spine: L3[] = [];
  for (let i = 0; i <= 10; i++) spine.push(P2(-6 + lean * H * (i / 10), 4 + H * (i / 10), 0));
  pl(b, T, shift(spine), V.white, 1.3, A, true);
  for (let r = 0; r < 7; r++) {
    const u = 4 + H * (0.38 + 0.08 * r);
    const k = Math.sin(((r + 1) / 8) * Math.PI) * 0.35 + 0.7;
    const pts: L3[] = [];
    for (let i = 0; i <= 18; i++) {
      const a = lerp(-Math.PI * 0.95, Math.PI * 0.95, i / 18);
      pts.push(P2(-3 + lean * (u - 4) + 10.5 * k * Math.cos(a), u, 14 * k * Math.sin(a)));
    }
    pl(b, T, shift(pts), V.white, 0.85, A * 0.55);
  }
  // legs: thighs forward along the boat, shins down to the boards
  for (const s of [-1, 1]) {
    pl(b, T, shift([P2(-2, 2, 10 * s), P2(40, 6, 11 * s), P2(44, -32, 11 * s), P2(56, -36, 11 * s)]), V.white, 1.05, A * 0.85);
  }
  // shoulders and arms: both hands on the oar's loom, which pivots over the stern quarter
  const shU = 4 + H - 4;
  const shF = -6 + lean * H;
  const grip: L3 = P2(shF + 22 + 10 * Math.cos(pose.stroke), shU - 22 + 6 * Math.sin(pose.stroke), 18);
  for (const s of [-1, 1]) {
    const shoulder = P2(shF, shU, 18 * s);
    const hand: L3 = [grip[0] - 6 * s, grip[1], grip[2] + (s < 0 ? -14 : 0)];
    const elbow: L3 = [(shoulder[0] + hand[0]) / 2 - 4, (shoulder[1] + hand[1]) / 2 - 12, (shoulder[2] + hand[2]) / 2 + 4 * s];
    pl(b, T, shift([P2(shF + 6, shU + 2, 2 * s), shoulder]), V.white, 1.05, A * 0.8);
    pl(b, T, shift([shoulder, elbow, hand]), V.white, 1.05, A * 0.9);
  }
  // the oar: from the grip back over the stern quarter into the water
  const pivot: L3 = [-L + 30, D + 8 + pitch(-L + 30), B * 0.7];
  const g2 = local(grip);
  const dir = [pivot[0] - g2[0], pivot[1] - g2[1], pivot[2] - g2[2]];
  const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const blade: L3 = [pivot[0] + (dir[0] / dl) * 150, pivot[1] + (dir[1] / dl) * 150 - 50, pivot[2] + (dir[2] / dl) * 150];
  pl(b, F, [g2, pivot, blade], V.blue, 1.3, 0.9);
  // the blade
  pl(b, F, [[blade[0] - 14, blade[1] + 18, blade[2]], [blade[0] - 4, blade[1] - 6, blade[2]], [blade[0] + 8, blade[1] - 2, blade[2]], [blade[0] - 2, blade[1] + 22, blade[2]]], V.blue, 1.05, 0.85, false, true);
  // a cloak: rings round the torso, open at the front
  for (let i = 0; i < 6; i++) {
    const u = 6 + i * 10;
    const pts: L3[] = [];
    for (let k = 0; k <= 20; k++) {
      const a = lerp(Math.PI * 0.3, Math.PI * 1.7, k / 20);
      pts.push(P2(-4 + lean * u + (14 + 0.05 * (60 - u)) * Math.cos(a), u, (20 + 0.1 * (60 - u)) * Math.sin(a)));
    }
    pl(b, T, shift(pts), V.blueMid, 1.05, 0.45);
  }
  // the bow lantern on its pole
  const pole: L3 = [L - 20, D + 10 + pitch(L - 20), 0];
  const top: L3 = [L - 6, D + 120 + pitch(L - 6), 0];
  pl(b, F, [pole, top, [top[0] + 22, top[1] + 6, 0]], V.blue, 1.3, 0.9);
  const [lx, ly, lz] = F.p(top[0] + 22, top[1] - 22, 0);
  b.seg(...F.p(top[0] + 22, top[1] + 6, 0), lx, ly + 18, lz, AMBER, 0.85, 0.6);
  lantern(b, lx, ly, lz, 1, pose.lit, pose.t, 0.3);
  const neck = local(P2(shF + 1, shU + 4, 0));
  return { head: F.head(neck[0] + 3, neck[1] + 3, 0), lantern: [lx, ly, lz], frame: F };
}

/** a thread of light between two points, sagging a little, with a bright bead travelling it */
export function thread(b: Beams, a: L3, c: L3, t: number, alpha = 1): void {
  P.reset();
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const sag = -Math.sin(u * Math.PI) * 0.06 * Math.hypot(c[0] - a[0], c[2] - a[2]);
    P.p(lerp(a[0], c[0], u), lerp(a[1], c[1], u) + sag + 4 * Math.sin(u * 9 + t * 2), lerp(a[2], c[2], u));
  }
  b.poly(P, AMBER, 1.6, { alpha, hot: true });
  const u = (t * 0.35) % 1;
  const i = Math.floor(u * n) * 3;
  const pa = P.a;
  b.seg(pa[i] - 6, pa[i + 1], pa[i + 2], pa[i] + 6, pa[i + 1], pa[i + 2], V.white, 2.1, alpha);
}

/** a plain skull for a figure whose 3D head isn't drawn (too small in the frame to sing) */
export function skull(b: Beams, h: HeadPlace, alpha = 0.85): void {
  const F = new Frame(h.x, h.y, h.z, h.yaw);
  hring(b, F, 1, 14, 9.5, 7.8, V.white, 1.05, alpha * 0.8, 24);
  const side: L3[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * TAU;
    side.push([1 + 9.5 * Math.cos(a), 15 + 10.5 * Math.sin(a), 0]);
  }
  pl(b, F, side, V.white, 1.05, alpha);
  pl(b, F, [[8, 8, 0], [10, 2, 0], [6, -1, 0], [0, 3, 0]], V.white, 1.05, alpha * 0.8);
  pl(b, F, [[2, 6, 0], [2, -2, 0]], V.white, 1.05, alpha * 0.6);
}

/** sky lanterns lifting off the sea: each rises from its own place and time, drifts, and dims
 *  into a star as it climbs */
export function skyLanterns(b: Beams, t: number, o: { t0: number; n: number; x0: number; x1: number; zNear: number; zFar: number; rise: number; seed?: number; scale?: number }): void {
  const seed = o.seed ?? 1;
  for (let i = 0; i < o.n; i++) {
    const h1 = hash(i * 7 + seed), h2 = hash(i * 13 + seed * 3), h3 = hash(i * 19 + seed * 5);
    const start = o.t0 + h3 * 6;
    const age = t - start;
    if (age < 0) continue;
    const x = lerp(o.x0, o.x1, h1) + 60 * Math.sin(age * 0.3 + h2 * 6);
    const z = lerp(o.zNear, o.zFar, Math.pow(h2, 0.8));
    const y = wave(x, z, t) + 20 + o.rise * (0.6 + 0.8 * hash(i * 23 + seed)) * age * age * 0.5 / (1 + age * 0.25);
    const s = (o.scale ?? 1) * (1.3 + 1.2 * hash(i * 29 + seed));
    const lit = Math.min(1, age * 1.5);
    lantern(b, x, y, z, s, lit, t + i, h1 * TAU);
  }
}

/** gulls wheeling round a centre: each a body and two wings (shoulder, wrist, tip) that flap */
export function gulls(b: Beams, t: number, o: { x: number; y: number; z: number; n: number; r: number; seed?: number; scale?: number }): void {
  const seed = o.seed ?? 3;
  const sc = o.scale ?? 1;
  for (let i = 0; i < o.n; i++) {
    const h1 = hash(i * 31 + seed), h2 = hash(i * 37 + seed), h3 = hash(i * 41 + seed);
    const dirn = h3 < 0.5 ? 1 : -1;
    const a = h1 * TAU + dirn * t * (0.25 + 0.15 * h2);
    const rr = o.r * (0.5 + 0.6 * h2);
    const x = o.x + rr * Math.cos(a), z = o.z + rr * Math.sin(a) * 0.6, y = o.y + 250 * (h3 - 0.5) + 60 * Math.sin(t * 0.5 + i);
    // heading: along the circle
    const F = new Frame(x, y, z, -a - dirn * Math.PI / 2);
    // flap, with a glide now and then
    const glide = Math.sin(t * 0.4 + h1 * 9) > 0.3;
    const ph = glide ? 0.15 : Math.sin(t * (6 + 2 * h2) + h1 * TAU);
    const span = 70 * sc * (0.85 + 0.3 * h2);
    for (const s of [-1, 1]) {
      const wrist: L3 = [-4 * sc, 0.35 * span * (0.2 + ph * 0.6), s * 0.45 * span];
      const tip: L3 = [-18 * sc, 0.35 * span * (0.05 + ph * 0.9) - 0.1 * span, s * span];
      pl(b, F, [[2 * sc, 0, s * 4 * sc], wrist, tip], V.white, 1.05, 0.85);
    }
    pl(b, F, [[14 * sc, 1 * sc, 0], [-16 * sc, 0, 0], [-24 * sc, 2 * sc, 0]], V.white, 1.05, 0.7);
  }
}

/** cloud banks low in the sky: puffy tops over flat bases, in vertical planes facing the camera's side */
export function clouds(b: Beams, t: number, o: { z: number; n: number; x0: number; x1: number; y0: number; y1: number; seed?: number }): void {
  const seed = o.seed ?? 5;
  for (let i = 0; i < o.n; i++) {
    const h1 = hash(i * 43 + seed), h2 = hash(i * 47 + seed), h3 = hash(i * 53 + seed);
    const cx = lerp(o.x0, o.x1, h1) + t * 40 * (0.5 + h2);
    const cy = lerp(o.y0, o.y1, h2);
    const z = o.z * (0.8 + 0.4 * h3);
    const L = 6000 + 9000 * h3;
    const H = 900 + 900 * h2;
    // the outline: the base, then bumps along the top
    P.reset();
    P.p(cx - L / 2, cy, z);
    const bumps = 4 + Math.floor(h1 * 4);
    for (let k = 0; k <= bumps * 10; k++) {
      const u = k / (bumps * 10);
      const bump = Math.abs(Math.sin(u * bumps * Math.PI)) * (0.55 + 0.45 * hash(i * 59 + Math.floor(u * bumps)));
      const env = Math.sin(u * Math.PI);
      P.p(cx - L / 2 + u * L, cy + H * env * (0.5 + 0.5 * bump), z);
    }
    P.p(cx + L / 2, cy, z);
    b.poly(P, V.blueMid, 1.05, { alpha: 0.45, close: true });
    // a few inner contour lines
    for (let c = 1; c <= 2; c++) {
      P.reset();
      for (let k = 0; k <= 40; k++) {
        const u = k / 40;
        P.p(cx - L / 2 + (0.1 + 0.8 * u) * L, cy + H * (0.18 * c) * Math.sin(u * Math.PI) + 40 * Math.sin(u * 7 + c), z);
      }
      b.poly(P, V.blueDim, 0.85, { alpha: 0.4 });
    }
  }
}
