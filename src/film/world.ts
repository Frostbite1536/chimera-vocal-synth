/**
 * Silver Tide's world (the Weft video's sea, sky, headland and lights) redrawn as the face screen
 * draws a head: glowing lines on black, blue for structure and amber for light, over a faint
 * translucent shading. Everything is immediate-mode: each frame a shot calls these into one
 * Beams kit (lines) and one Fills kit (shading and glows).
 *
 * Units are body cm (the heads' own), so a 3D head drops onto a body at true size. y is up and
 * the sea's mean surface is y = 0. LOOK is the palette, warmed by setLook for the last sections.
 */
import * as THREE from "three";
import { Beams, Poly } from "../ui/render/beams3d.ts";
import { V, mix } from "../ui/colors.ts";
import type { Fills } from "./fills.ts";

export const AMBER = V.amber;
export const TAU = Math.PI * 2;
export const P = new Poly();
export type L3 = [number, number, number];

/** what every drawing call needs: the line kit, the shading kit, the camera, the song time */
export interface Ctx {
  b: Beams;
  f: Fills;
  cam: THREE.PerspectiveCamera;
  t: number;
}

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
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

// ------------------------------------------------------------------ the palette

export const LOOK = {
  /** the world's structure: rows of the sea, the headland's sections */
  line: V.blueMid as string,
  dim: V.blueDim as string,
  bright: V.blue as string,
  /** the glints on the water and the moon */
  glint: V.white as string,
  /** the shading under the lines */
  fill: "#0e3150",
  /** how far into the dawn (0 night, 1 morning) */
  dawn: 0,
  /** the sea's height, as a fraction of its night swell (the bridge lies glassy) */
  swell: 1,
};

/** warm the palette for dawn (0 night .. 1 full morning) */
export function setLook(dawn: number, swell = 1): void {
  const d = clamp01(dawn);
  LOOK.dawn = d;
  LOOK.swell = swell;
  LOOK.line = mix(V.blueMid, "#d98a78", 0.7 * d);
  LOOK.dim = mix(V.blueDim, "#7c4652", 0.7 * d);
  LOOK.bright = mix(V.blue, "#ffc08a", 0.65 * d);
  LOOK.glint = mix(V.white, "#ffd590", d);
  LOOK.fill = mix("#0e3150", "#4a2430", d);
}

// ------------------------------------------------------------------ the sea

/** the sea's height (cm) at x, z: three long swells and a chop */
export function wave(x: number, z: number, t: number): number {
  return (
    LOOK.swell *
    (22 * Math.sin(x * 0.0021 + z * 0.0013 + t * 0.55) +
      14 * Math.sin(-x * 0.0013 + z * 0.0029 + t * 0.8 + 1.3) +
      7 * Math.sin(x * 0.0061 - z * 0.0047 + t * 1.6 + 2.1) +
      3 * Math.sin(x * 0.015 + z * 0.011 + t * 2.7))
  );
}

export interface SeaOpts {
  x0: number;
  x1: number;
  /** near and far edge (z, near > far) */
  zNear: number;
  zFar: number;
  rows?: number;
  /** a light the water reflects as a road of glints (the moon, the sun) */
  light?: THREE.Vector3;
  /** the road's brightness and its colour */
  glitter?: number;
  glitterColor?: string;
  /** x of a shore at z: the sea stops there */
  shore?: (z: number) => number;
  /** fade the rows in from the far edge (0..1), for a sea that wakes */
  wake?: number;
}

/** the sea: rows across (denser near), a faint sheen between them, and the light's glitter road */
export function sea(c: Ctx, o: SeaOpts): void {
  const { b, f, t, cam } = c;
  const rows = o.rows ?? 80, nx = 220;
  // nothing behind the camera: a line through the near plane draws as a streak across the frame
  const zNear = Math.min(o.zNear, cam.position.z - 60);
  let prev: L3[] | null = null;
  for (let i = 0; i <= rows; i++) {
    const u = i / rows;
    const z = zNear - Math.pow(u, 1.9) * (zNear - o.zFar);
    const x0 = o.shore ? Math.max(o.x0, o.shore(z)) : o.x0;
    if (x0 >= o.x1) continue;
    const wake = o.wake === undefined ? 1 : clamp01(o.wake * 1.6 - (1 - u) * 0.6);
    P.reset();
    const row: L3[] = [];
    for (let k = 0; k <= nx; k++) {
      const x = lerp(x0, o.x1, k / nx);
      const y = wave(x, z, t);
      P.p(x, y, z);
      if (k % 10 === 0) row.push([x, y - 1, z]);
    }
    b.poly(P, LOOK.line, 1.05, { alpha: (0.75 - 0.35 * u) * wake });
    if (prev && i % 2 === 0) f.strip(prev, row, LOOK.fill, 0.05 * wake);
    if (i % 2 === 0) prev = row;
    if (!o.light) continue;
    // the glitter: short bright strokes along the row where the light's road crosses it
    const L = o.light;
    const fz = (cam.position.z - z) / (cam.position.z - L.z);
    if (fz <= 0) continue;
    const gx = cam.position.x + (L.x - cam.position.x) * fz;
    const half = 60 + 0.05 * (cam.position.z - z);
    const g = (o.glitter ?? 1) * wake;
    const gc = o.glitterColor ?? LOOK.glint;
    for (let k = 0; k < 9; k++) {
      const h = hash(i * 131 + k * 7 + 3);
      const flick = 0.5 + 0.5 * Math.sin(t * (2.2 + 3 * h) + h * TAU);
      if (flick < 0.35) continue;
      const cx = gx + (h - 0.5) * 2 * half;
      const len = (0.25 + 0.5 * hash(i * 17 + k)) * half * 0.6;
      if (o.shore && cx - len < o.shore(z)) continue;
      const y0 = wave(cx - len, z, t) + 2, y1 = wave(cx + len, z, t) + 2;
      b.seg(cx - len, y0, z, cx + len, y1, z, gc, 1.3, Math.min(1, (0.35 + 0.65 * flick) * (1 - 0.6 * u) * g));
    }
  }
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

// ------------------------------------------------------------------ sky

function camAxes(cam: THREE.Camera): [THREE.Vector3, THREE.Vector3] {
  return [new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)];
}

/** a circle of radius r at p, facing the camera (an arc a0..a1) */
export function facingRing(c: Ctx, p: THREE.Vector3, r: number, color: string, width: number, alpha: number, hot = false, a0 = 0, a1 = TAU, n = 72): void {
  const [R, U] = camAxes(c.cam);
  P.reset();
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
    P.p(p.x + ca * R.x + sa * U.x, p.y + ca * R.y + sa * U.y, p.z + ca * R.z + sa * U.z);
  }
  c.b.poly(P, color, width, { alpha, hot });
}

/** the moon: a hot rim, its seas as arcs, halo rings and a soft glow. Below the horizon the
 *  rim is not drawn (a setting moon sinks into the sea) */
export function moon(c: Ctx, p: THREE.Vector3, r: number, alpha = 1): void {
  const [R, U] = camAxes(c.cam);
  P.reset();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * TAU;
    const x = p.x + Math.cos(a) * r * R.x + Math.sin(a) * r * U.x;
    const y = p.y + Math.cos(a) * r * R.y + Math.sin(a) * r * U.y;
    const z = p.z + Math.cos(a) * r * R.z + Math.sin(a) * r * U.z;
    if (y < 0) {
      if (P.n > 1) c.b.poly(P, LOOK.glint, 2.1, { alpha, hot: true });
      P.reset();
      continue;
    }
    P.p(x, y, z);
  }
  c.b.poly(P, LOOK.glint, 2.1, { alpha, hot: true });
  const seas: [number, number, number][] = [[-0.3, 0.25, 0.22], [0.2, 0.35, 0.16], [0.1, -0.2, 0.28], [-0.35, -0.3, 0.12]];
  for (const [sx, sy, sr] of seas) {
    const q = p.clone().addScaledVector(R, sx * r).addScaledVector(U, sy * r);
    if (q.y - sr * r > 0) facingRing(c, q, sr * r, LOOK.line, 0.85, 0.55 * alpha);
  }
  const br = 1 + 0.02 * Math.sin(c.t * 0.7);
  if (p.y > r * 1.9) {
    facingRing(c, p, r * 1.35 * br, LOOK.line, 1.05, 0.45 * alpha);
    facingRing(c, p, r * 1.85 * br, LOOK.dim, 0.85, 0.35 * alpha);
  }
  c.f.glow(p.x, p.y, p.z, r * 3.2, LOOK.glint, 0.22 * alpha);
  c.f.glow(p.x, p.y, p.z, r * 1.25, LOOK.glint, 0.18 * alpha);
}

/** the sun: a hot disc, its rays turning slowly, a broad warm glow */
export function sun(c: Ctx, p: THREE.Vector3, r: number, rays: number, alpha = 1): void {
  const [R, U] = camAxes(c.cam);
  facingRing(c, p, r, "#fff2d0", 2.1, alpha, true);
  facingRing(c, p, r * 0.7, AMBER, 1.3, 0.7 * alpha);
  facingRing(c, p, r * 0.4, "#fff2d0", 1.05, 0.6 * alpha);
  for (let i = 0; i < 28 && rays > 0; i++) {
    const a = (i / 28) * TAU + c.t * 0.03;
    const len = r * (1.6 + 2.2 * hash(i * 3 + 1)) * rays * (0.85 + 0.15 * Math.sin(c.t * 0.8 + i));
    const d0 = r * 1.25;
    const cx = Math.cos(a), sy = Math.sin(a);
    const y0 = p.y + d0 * (cx * R.y + sy * U.y);
    const d1 = d0 + len;
    const y1 = p.y + d1 * (cx * R.y + sy * U.y);
    if (y1 < 0 || y0 < 0) continue;
    c.b.seg(p.x + d0 * (cx * R.x + sy * U.x), y0, p.z + d0 * (cx * R.z + sy * U.z), p.x + d1 * (cx * R.x + sy * U.x), y1, p.z + d1 * (cx * R.z + sy * U.z), AMBER, 1.05, 0.5 * alpha * rays);
  }
  c.f.glow(p.x, p.y, p.z, r * 9, AMBER, 0.32 * alpha);
  c.f.glow(p.x, p.y, p.z, r * 2.4, "#fff2d0", 0.45 * alpha);
}

/** a warm glow along the horizon (dawn): a wide band of glows low in the sky */
export function horizonGlow(c: Ctx, x: number, z: number, width: number, color: string, alpha: number): void {
  if (alpha <= 0.01) return;
  for (let i = -4; i <= 4; i++) c.f.glow(x + (i / 4) * width * 0.5, 0, z, width * 0.28, color, alpha * (1 - Math.abs(i) / 6));
}

/** stars: hashed directions on a dome round the camera, each a small cross that twinkles; a
 *  band (the Milky Way) adds a denser, dimmer drift of them across the sky */
export function stars(c: Ctx, o: { n?: number; fade?: number; band?: number; radius?: number } = {}): void {
  const { cam, t, b } = c;
  const radius = o.radius ?? 90000;
  const [R, U] = camAxes(cam);
  const fade = o.fade ?? 1;
  if (fade <= 0.01) return;
  const n = o.n ?? 340;
  const band = o.band ?? 0;
  const total = n + Math.round(band * 260);
  for (let i = 0; i < total; i++) {
    let az: number, el: number;
    if (i < n) {
      az = hash(i * 3 + 1) * TAU;
      el = 0.03 + Math.pow(hash(i * 3 + 2), 0.8) * (Math.PI / 2 - 0.03);
    } else {
      // the band: an arc tilted across the sky, scattered about it
      const s = hash(i * 3 + 7) * TAU;
      const off = (hash(i * 5 + 11) - 0.5) * 0.22 + (hash(i * 7 + 13) - 0.5) * 0.12;
      az = -0.4 + 1.6 * Math.cos(s);
      el = 0.12 + 0.9 * Math.abs(Math.sin(s)) + off;
      if (el < 0.03) continue;
    }
    const p = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).multiplyScalar(radius).add(cam.position);
    const mag = i < n ? Math.pow(hash(i * 7 + 5), 3) : 0.15 * hash(i * 7 + 5);
    const tw = 0.6 + 0.4 * Math.sin(t * (0.8 + 2.5 * hash(i * 11)) + hash(i * 13) * TAU);
    const s = radius * (0.0011 + 0.0028 * mag);
    const h = hash(i * 5);
    const col = h < 0.25 ? V.white : h < 0.5 ? mix(V.blue, V.amber, 0.25) : V.blue;
    const a = (0.35 + 0.65 * mag) * tw * fade * (i < n ? 1 : band * 0.8);
    if (a <= 0.01) continue;
    b.seg(p.x - R.x * s, p.y - R.y * s, p.z - R.z * s, p.x + R.x * s, p.y + R.y * s, p.z + R.z * s, col, 1.05, a);
    b.seg(p.x - U.x * s, p.y - U.y * s, p.z - U.z * s, p.x + U.x * s, p.y + U.y * s, p.z + U.z * s, col, 1.05, a);
    if (mag > 0.5) c.f.glow(p.x, p.y, p.z, s * 3, col, 0.25 * a);
  }
}

/** a point on the sky dome in the direction (azimuth from −z towards +x, elevation) */
export function skyPoint(c: Ctx, az: number, el: number, radius = 80000): THREE.Vector3 {
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).multiplyScalar(radius).add(c.cam.position);
}

/** a constellation drawing itself on: stars (az, el) joined in order up to progress 0..1 */
export function constellation(c: Ctx, pts: [number, number][], progress: number, alpha = 1): void {
  if (progress <= 0) return;
  const ps = pts.map(([az, el]) => skyPoint(c, az, el));
  const segs = ps.length - 1;
  const done = progress * segs;
  for (let i = 0; i < ps.length; i++) {
    const on = clamp01(done - i + 1);
    if (on <= 0) continue;
    c.f.glow(ps[i].x, ps[i].y, ps[i].z, 900, V.white, 0.5 * on * alpha);
    facingRing(c, ps[i], 260, V.white, 1.3, on * alpha, true, 0, TAU, 16);
  }
  for (let i = 0; i < segs; i++) {
    const u = clamp01(done - i);
    if (u <= 0) break;
    const a = ps[i], d = ps[i + 1];
    c.b.seg(a.x, a.y, a.z, lerp(a.x, d.x, u), lerp(a.y, d.y, u), lerp(a.z, d.z, u), V.white, 0.85, 0.6 * alpha);
  }
}

/** a shooting star crossing the sky over 0.9 s from `start` */
export function shootingStar(c: Ctx, start: number, az: number, el: number, alpha = 1): void {
  const u = (c.t - start) / 0.9;
  if (u < 0 || u > 1) return;
  const a = skyPoint(c, az - 0.25 * u, el - 0.12 * u);
  const d = skyPoint(c, az - 0.25 * Math.max(0, u - 0.18), el - 0.12 * Math.max(0, u - 0.18));
  const k = Math.sin(u * Math.PI) * alpha;
  c.b.seg(d.x, d.y, d.z, a.x, a.y, a.z, V.white, 1.6, k);
  c.f.glow(a.x, a.y, a.z, 700, V.white, 0.6 * k);
}

/** cloud banks: puffy tops over flat bases in vertical planes far off, with a faint fill */
export function clouds(c: Ctx, o: { z: number; n: number; x0: number; x1: number; y0: number; y1: number; seed?: number; alpha?: number }): void {
  const seed = o.seed ?? 5;
  const al = o.alpha ?? 1;
  for (let i = 0; i < o.n; i++) {
    const h1 = hash(i * 43 + seed), h2 = hash(i * 47 + seed), h3 = hash(i * 53 + seed);
    const cx = lerp(o.x0, o.x1, h1) + c.t * 40 * (0.5 + h2);
    const cy = lerp(o.y0, o.y1, h2);
    const z = o.z * (0.8 + 0.4 * h3);
    const L = 6000 + 9000 * h3;
    const H = 900 + 900 * h2;
    const outline: L3[] = [[cx - L / 2, cy, z]];
    const bumps = 4 + Math.floor(h1 * 4);
    for (let k = 0; k <= bumps * 10; k++) {
      const u = k / (bumps * 10);
      const bump = Math.abs(Math.sin(u * bumps * Math.PI)) * (0.55 + 0.45 * hash(i * 59 + Math.floor(u * bumps)));
      outline.push([cx - L / 2 + u * L, cy + H * Math.sin(u * Math.PI) * (0.5 + 0.5 * bump), z]);
    }
    outline.push([cx + L / 2, cy, z]);
    P.reset();
    for (const p of outline) P.p(p[0], p[1], p[2]);
    c.b.poly(P, LOOK.line, 1.05, { alpha: 0.45 * al, close: true });
    c.f.fan(outline, LOOK.fill, 0.12 * al);
    for (let k = 1; k <= 2; k++) {
      P.reset();
      for (let j = 0; j <= 40; j++) {
        const u = j / 40;
        P.p(cx - L / 2 + (0.1 + 0.8 * u) * L, cy + H * (0.18 * k) * Math.sin(u * Math.PI) + 40 * Math.sin(u * 7 + k), z);
      }
      c.b.poly(P, LOOK.dim, 0.85, { alpha: 0.4 * al });
    }
  }
}

/** a ribbon of wind: a long sinuous double line sweeping across, from x0 to x1 over `dur` */
export function ribbon(c: Ctx, o: { start: number; dur: number; x0: number; x1: number; y: number; z: number; len: number; amp: number; color?: string; alpha?: number }): void {
  const u = (c.t - o.start) / o.dur;
  if (u < -0.2 || u > 1.2) return;
  const head = lerp(o.x0, o.x1, u);
  const env = Math.sin(clamp01(u) * Math.PI);
  for (const off of [0, 1]) {
    P.reset();
    for (let i = 0; i <= 60; i++) {
      const k = i / 60;
      const x = head - k * o.len;
      P.p(x, o.y + o.amp * Math.sin(x * 0.0009 + c.t * 0.6 + off * 0.5) + off * o.amp * 0.18 * Math.sin(k * 9), o.z + off * 40);
    }
    c.b.poly(P, o.color ?? LOOK.bright, off ? 0.85 : 1.05, { alpha: env * (o.alpha ?? 0.6) * (off ? 0.5 : 1) });
  }
}

/** mist: wavy bands low over the water, lifting and thinning */
export function mist(c: Ctx, o: { x0: number; x1: number; z0: number; z1: number; lift: number; alpha: number }): void {
  for (let i = 0; i < 9; i++) {
    const z = lerp(o.z0, o.z1, i / 8);
    const y = 60 + 140 * hash(i * 3) + o.lift * (300 + 500 * hash(i * 5));
    P.reset();
    for (let k = 0; k <= 80; k++) {
      const x = lerp(o.x0, o.x1, k / 80);
      P.p(x, y + 40 * Math.sin(x * 0.0011 + c.t * 0.3 + i), z);
    }
    c.b.poly(P, LOOK.glint, 1.05, { alpha: o.alpha * (0.25 + 0.2 * hash(i * 7)) });
  }
}

// ------------------------------------------------------------------ land

/** a headland: its sea edge (x) at z, the top's height at x, z */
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

/** where the headland's foot meets the water at z */
export const shoreX = (h: Headland, z: number) => h.edge(z) + 0.06 * h.top(h.edge(z) - 300, z) + 160;

/** one cross-section of the headland at z, from inland to the waterline: (x, y) pairs */
export function headlandSection(h: Headland, z: number, inland = -9000, n = 40): [number, number][] {
  const e = h.edge(z);
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(inland, e - 300, i / n);
    out.push([x, h.top(x, z)]);
  }
  const H = h.top(e - 300, z);
  out.push([e - 160, H - 30], [e - 60, H - 120]);
  for (let i = 1; i <= 14; i++) {
    const y = H - 120 - (i / 14) * (H - 120);
    out.push([e + jag(y, z) + 0.06 * (H - y), y]);
  }
  out.push([e + 0.06 * H + 180, -40]);
  return out;
}

export interface HeadlandOpts {
  zNear: number;
  zFar: number;
  sections?: number;
  inland?: number;
}

/** the headland as a wireframe: cross-sections, lines along its length, its rock shaded */
export function headland(c: Ctx, h: Headland, o: HeadlandOpts): void {
  const { b, f } = c;
  const zNear = Math.min(o.zNear, c.cam.position.z - 60);
  const ns = o.sections ?? 50;
  const secs: [number, number][][] = [];
  const zs: number[] = [];
  for (let k = 0; k <= ns; k++) {
    const z = zNear - Math.pow(k / ns, 1.6) * (zNear - o.zFar);
    zs.push(z);
    const s = headlandSection(h, z, o.inland);
    secs.push(s);
    P.reset();
    for (const [x, y] of s) P.p(x, y, z);
    b.poly(P, LOOK.line, k === 0 ? 1.3 : 1.05, { alpha: k === 0 ? 0.95 : 0.8 });
    if (k > 0) {
      const A = secs[k - 1].map(([x, y]) => [x, y, zs[k - 1]] as L3), B = s.map(([x, y]) => [x, y, z] as L3);
      // the face reads darker than the top: the top catches the sky
      f.strip(A.slice(0, 41), B.slice(0, 41), LOOK.fill, 0.07);
      f.strip(A.slice(40), B.slice(40), LOOK.fill, 0.035);
    }
  }
  const m = secs[0].length;
  for (let j = 0; j < m; j += j < 30 ? 5 : 1) {
    P.reset();
    for (let k = 0; k <= ns; k++) P.p(secs[k][j][0], secs[k][j][1], zs[k]);
    const brink = j >= 40 && j <= 42;
    b.poly(P, brink ? LOOK.bright : LOOK.line, brink ? 1.3 : 0.85, { alpha: brink ? 0.95 : 0.6 });
  }
}

/** a mesh that hides what is behind the headland (drawn first, depth only) */
export function headlandOccluder(h: Headland, o: HeadlandOpts): THREE.Mesh {
  const ns = 70;
  const rows: L3[][] = [];
  for (let k = 0; k <= ns; k++) {
    const z = o.zNear - (k / ns) * (o.zNear - o.zFar);
    rows.push(headlandSection(h, z, o.inland).map(([x, y]) => [x - 8, y - 8, z] as L3));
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
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
  mesh.renderOrder = -1;
  return mesh;
}

/** a pebble beach at the headland's foot, from z0 to z1: the waterline, a berm, scattered stones */
export function beach(c: Ctx, h: Headland, z0: number, z1: number): void {
  const line: L3[] = [], berm: L3[] = [];
  for (let i = 0; i <= 40; i++) {
    const z = lerp(z0, z1, i / 40);
    const x = shoreX(h, z);
    line.push([x + 260 + 30 * Math.sin(z * 0.004 + c.t * 0.7), 4, z]);
    berm.push([x + 40, 40, z]);
  }
  P.reset();
  for (const p of line) P.p(...p);
  c.b.poly(P, LOOK.glint, 1.3, { alpha: 0.7 });
  P.reset();
  for (const p of berm) P.p(...p);
  c.b.poly(P, LOOK.line, 1.05, { alpha: 0.7 });
  c.f.strip(berm, line, LOOK.fill, 0.08);
  for (let i = 0; i < 70; i++) {
    const z = lerp(z0, z1, hash(i * 3 + 1));
    const d = 220 * hash(i * 5 + 2);
    const x = shoreX(h, z) + 40 + d;
    const r = 5 + 9 * hash(i * 7 + 3);
    P.reset();
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * TAU;
      P.p(x + r * Math.cos(a), 6 + 34 * (1 - d / 260) + r * 0.4 * Math.sin(a), z + r * 0.8 * Math.sin(a));
    }
    c.b.poly(P, LOOK.dim, 0.85, { alpha: 0.7 });
  }
}

/** far hills along the horizon: ridges as stacked contours, shaded */
export function hills(c: Ctx, o: { x0: number; x1: number; z: number; h: number }): L3[][] {
  const ridges: L3[][] = [];
  for (let r = 0; r < 4; r++) {
    const z = o.z - r * 2500;
    const pts: L3[] = [];
    for (let i = 0; i <= 80; i++) {
      const u = i / 80;
      const x = lerp(o.x0, o.x1, u);
      const env = Math.pow(Math.sin(u * Math.PI), 0.8);
      const y = o.h * env * (0.55 + 0.25 * Math.sin(u * 7 + r) + 0.2 * Math.sin(u * 17 + r * 2)) * (1 - 0.18 * r);
      pts.push([x, Math.max(0, y), z]);
    }
    ridges.push(pts);
    P.reset();
    for (const p of pts) P.p(...p);
    c.b.poly(P, r === 0 ? LOOK.line : LOOK.dim, r === 0 ? 1.3 : 0.85, { alpha: 0.85 - 0.15 * r });
    c.f.fan([...pts, [o.x1, 0, z], [o.x0, 0, z]], LOOK.fill, 0.06);
  }
  const near = ridges[0];
  for (let i = 4; i < near.length - 4; i += 3) {
    const p = near[i];
    if (p[1] < 300) continue;
    c.b.seg(p[0], p[1], p[2], p[0] + 240, p[1] * 0.4, p[2] + 400, LOOK.dim, 0.85, 0.35);
  }
  return ridges;
}

/** a river of light running down a ridge from near its top to the sea, then (optionally) on
 *  across the water to `toward`, drawn on to `progress` */
export function river(c: Ctx, ridge: L3[], at: number, progress: number, toward?: L3): void {
  if (progress <= 0) return;
  const top = ridge[at];
  const pts: L3[] = [];
  for (let i = 0; i <= 30; i++) {
    const u = i / 30;
    pts.push([top[0] + 900 * u + 160 * Math.sin(u * 9 + at), top[1] * 0.92 * (1 - u), top[2] + 2500 * u]);
  }
  if (toward)
    for (let i = 1; i <= 30; i++) {
      const u = i / 30;
      const e = pts[30];
      pts.push([lerp(e[0], toward[0], u), 4, lerp(e[2], toward[2], u)]);
    }
  const n = Math.max(2, Math.floor(clamp01(progress) * pts.length));
  P.reset();
  for (let i = 0; i < n; i++) P.p(...pts[i]);
  c.b.poly(P, V.white, 1.6, { alpha: 0.9, hot: true });
  const tip = pts[n - 1];
  c.f.glow(tip[0], tip[1], tip[2], 700, V.white, 0.45);
}

// ------------------------------------------------------------------ lights and creatures

/** a lantern: a hexagonal cage, cap and bail; an amber flame and its glow while lit */
export function lantern(c: Ctx, x: number, y: number, z: number, s: number, lit: number, spin = 0, seed = 0): void {
  const { b, f, t } = c;
  const h = 15 * s, r = 6 * s;
  const cage = mix(LOOK.line, AMBER, 0.55 * lit);
  const ring = (yy: number, rr: number) => {
    P.reset();
    for (let i = 0; i <= 6; i++) {
      const a = spin + (i / 6) * TAU;
      P.p(x + rr * Math.cos(a), yy, z + rr * Math.sin(a));
    }
    b.poly(P, cage, 1.05, { alpha: 0.9 });
  };
  ring(y, r);
  ring(y + h, r * 0.9);
  ring(y + h + 2.5 * s, r * 0.45);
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
  const fl = 1 + 0.12 * Math.sin(t * 13 + seed) + 0.07 * Math.sin(t * 29 + 1 + seed);
  P.reset();
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * TAU;
    const rr = 2.2 * s * (1 - 0.5 * Math.max(0, Math.sin(a)));
    P.p(x + rr * Math.cos(a), y + 5 * s + (Math.sin(a) > 0 ? 6 * s * fl * Math.sin(a) : 2.4 * s * Math.sin(a)), z);
  }
  b.poly(P, AMBER, 2.1, { alpha: lit, hot: true, close: true });
  f.glow(x, y + 7 * s, z, r * 2.2 * fl, AMBER, 0.55 * lit);
  f.glow(x, y + 7 * s, z, r * 7 * fl, AMBER, 0.22 * lit);
  for (const [k, al] of [[1.6, 0.4], [2.6, 0.2]]) {
    P.reset();
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * TAU;
      P.p(x + k * r * fl * Math.cos(a), y + 7 * s + k * r * fl * Math.sin(a), z);
    }
    b.poly(P, AMBER, 1.05, { alpha: al * lit });
  }
}

/** sky lanterns lifting off the sea: each rises from its own place and time, drifts, and dims
 *  into a star as it climbs; before it rises it floats on the water */
export function skyLanterns(c: Ctx, o: { t0: number; n: number; x0: number; x1: number; zNear: number; zFar: number; rise: number; seed?: number; scale?: number; spread?: number; fade?: number }): void {
  const seed = o.seed ?? 1;
  for (let i = 0; i < o.n; i++) {
    const h1 = hash(i * 7 + seed), h2 = hash(i * 13 + seed * 3), h3 = hash(i * 19 + seed * 5);
    const start = o.t0 + h3 * (o.spread ?? 6);
    const age = c.t - start;
    const x = lerp(o.x0, o.x1, h1) + (age > 0 ? 60 * Math.sin(age * 0.3 + h2 * 6) : 0);
    const z = lerp(o.zNear, o.zFar, Math.pow(h2, 0.8));
    const rise = age > 0 ? (o.rise * (0.6 + 0.8 * hash(i * 23 + seed)) * age * age * 0.5) / (1 + age * 0.25) : 0;
    const y = wave(x, z, c.t) + 20 + rise;
    const s = (o.scale ?? 1) * (1.3 + 1.2 * hash(i * 29 + seed));
    const lit = (o.fade ?? 1) * Math.min(1, 0.55 + Math.max(0, age) * 1.5);
    lantern(c, x, y, z, s, lit, h1 * TAU, i);
  }
}

/** gulls wheeling round a centre (or flying a course): a body and two flapping wings */
export function gulls(c: Ctx, o: { x: number; y: number; z: number; n: number; r: number; seed?: number; scale?: number; alpha?: number; course?: [number, number, number]; t0?: number }): void {
  const seed = o.seed ?? 3;
  const sc = o.scale ?? 1;
  const t = c.t;
  for (let i = 0; i < o.n; i++) {
    const h1 = hash(i * 31 + seed), h2 = hash(i * 37 + seed), h3 = hash(i * 41 + seed);
    let x: number, y: number, z: number, yaw: number;
    if (o.course) {
      const [dx, dy, dz] = o.course;
      const tt = t - (o.t0 ?? 0);
      x = o.x + dx * tt + (h1 - 0.5) * o.r;
      y = o.y + dy * tt + (h2 - 0.5) * o.r * 0.3 + 30 * Math.sin(t + i);
      z = o.z + dz * tt + (h3 - 0.5) * o.r;
      yaw = Math.atan2(-dz, dx);
    } else {
      const dirn = h3 < 0.5 ? 1 : -1;
      const a = h1 * TAU + dirn * t * (0.25 + 0.15 * h2);
      const rr = o.r * (0.5 + 0.6 * h2);
      x = o.x + rr * Math.cos(a);
      z = o.z + rr * Math.sin(a) * 0.6;
      y = o.y + 250 * (h3 - 0.5) + 60 * Math.sin(t * 0.5 + i);
      yaw = -a - (dirn * Math.PI) / 2;
    }
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const W = (f: number, u: number, s: number): L3 => [x + f * cs + s * sn, y + u, z - f * sn + s * cs];
    const glide = Math.sin(t * 0.4 + h1 * 9) > 0.3;
    const ph = glide ? 0.15 : Math.sin(t * (6 + 2 * h2) + h1 * TAU);
    const span = 70 * sc * (0.85 + 0.3 * h2);
    const al = o.alpha ?? 0.85;
    for (const s of [-1, 1]) {
      const wrist = W(-4 * sc, 0.35 * span * (0.2 + ph * 0.6), s * 0.45 * span);
      const tip = W(-18 * sc, 0.35 * span * (0.05 + ph * 0.9) - 0.1 * span, s * span);
      const root = W(2 * sc, 0, s * 4 * sc);
      P.reset().p(...root).p(...wrist).p(...tip);
      c.b.poly(P, LOOK.glint, 1.05, { alpha: al });
      c.f.tri(root, wrist, W(-8 * sc, 0, s * 6 * sc), LOOK.glint, 0.08 * al);
    }
    P.reset().p(...W(14 * sc, sc, 0)).p(...W(-16 * sc, 0, 0)).p(...W(-24 * sc, 2 * sc, 0));
    c.b.poly(P, LOOK.glint, 1.05, { alpha: 0.8 * al });
  }
}

/** a thread of light between two points, sagging a little, with a bright bead travelling it */
export function thread(c: Ctx, a: L3, d: L3, alpha = 1): void {
  P.reset();
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const sag = -Math.sin(u * Math.PI) * 0.06 * Math.hypot(d[0] - a[0], d[2] - a[2]);
    P.p(lerp(a[0], d[0], u), lerp(a[1], d[1], u) + sag + 4 * Math.sin(u * 9 + c.t * 2), lerp(a[2], d[2], u));
  }
  c.b.poly(P, AMBER, 1.6, { alpha, hot: true });
  const u = (c.t * 0.35) % 1;
  const i = Math.floor(u * n) * 3;
  const pa = P.a;
  c.b.seg(pa[i] - 6, pa[i + 1], pa[i + 2], pa[i] + 6, pa[i + 1], pa[i + 2], V.white, 2.1, alpha);
  c.f.glow(pa[i], pa[i + 1], pa[i + 2], 30, AMBER, 0.6 * alpha);
}

/** the triskele: three spiral arms drawn on to `progress`, turned by `rot`, facing the camera */
export function triskele(c: Ctx, p: THREE.Vector3, r: number, rot: number, progress: number, alpha = 1): void {
  if (progress <= 0 || alpha <= 0.01) return;
  const [R, U] = camAxes(c.cam);
  for (let arm = 0; arm < 3; arm++) {
    P.reset();
    const n = 80;
    const m = Math.floor(clamp01(progress) * n);
    const base = rot + (arm * TAU) / 3;
    for (let i = 0; i <= m; i++) {
      const u = i / n;
      const a = base + u * 2.6 * Math.PI;
      const rr = r * (0.08 + 0.92 * u) * (1 - 0.2 * u);
      const ox = Math.cos(a) * rr * 0.5 + Math.cos(base) * r * 0.42;
      const oy = Math.sin(a) * rr * 0.5 + Math.sin(base) * r * 0.42;
      P.p(p.x + ox * R.x + oy * U.x, p.y + ox * R.y + oy * U.y, p.z + ox * R.z + oy * U.z);
    }
    c.b.poly(P, V.white, 1.6, { alpha: 0.85 * alpha, hot: true });
  }
  facingRing(c, p, r * 1.15, LOOK.line, 0.85, 0.35 * alpha * clamp01(progress));
  c.f.glow(p.x, p.y, p.z, r * 2.2, V.white, 0.12 * alpha * clamp01(progress));
}
