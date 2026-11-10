/**
 * Silver Tide in the face screen's wireframe: the whole Weft video, section by section, redrawn
 * as glowing lines over translucent shading, with the singers' 3D heads replaying their voices.
 * Times are seconds into the mix (the Weft video's clock: both start at the mix's sample 0).
 *
 * The film is a list of shots in order. Each starts at `from` and dissolves in over `fadeIn`
 * (the shot before fades out over the same window, as the Weft video's lap dissolves do: two
 * beats before a section's downbeat, four into the final chorus and the outro). A shot gives
 * its camera for a time, then draws the world and says which 3D heads to draw where (the
 * keeper sings the lead's recording, the traveller the low lead's).
 */
import * as THREE from "three";
import { V } from "../ui/colors.ts";
import { label, labelWidth } from "../ui/render/vector.ts";
import * as W from "./world.ts";
import { boat, keeper, traveller, Frame, type HeadPlace } from "./figures.ts";

export type Voice = "keeper" | "traveller";
export interface HeadDraw {
  voice: Voice;
  place: HeadPlace;
}
export interface Cam {
  pos: [number, number, number];
  at: [number, number, number];
  fov: number;
}
export interface Shot {
  name: string;
  from: number;
  fadeIn: number;
  fog: [number, number];
  /** depth-only meshes that hide the world's lines behind them, made once */
  occluders?(): THREE.Object3D[];
  camera(t: number): Cam;
  draw(c: W.Ctx): HeadDraw[];
  /** words on the frame (titles), drawn over the picture */
  overlay?(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, alpha: number): void;
}

/** the song's end (s): the Weft video's 7288 frames at 30 fps */
export const END = 7288 / 30;
const BAR = (4 * 60) / 72;
/** bar k (1-based) of the song */
const bar = (k: number) => 0.6 + (k - 1) * BAR;

/** camera keys eased one to the next (each key: its time) */
function path(keys: (Cam & { t: number })[]): (t: number) => Cam {
  return (t) => {
    if (t <= keys[0].t) return keys[0];
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i].t) {
        const a = keys[i - 1], c = keys[i];
        const u = W.smooth((t - a.t) / (c.t - a.t));
        const l3 = (p: number[], q: number[]) => [0, 1, 2].map((k) => W.lerp(p[k], q[k], u)) as [number, number, number];
        return { pos: l3(a.pos, c.pos), at: l3(a.at, c.at), fov: W.lerp(a.fov, c.fov, u) };
      }
    }
    return keys[keys.length - 1];
  };
}

type V3 = [number, number, number];
const add = (p: V3, d: V3): V3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
const ramp = (t: number, a: number, d: number) => W.smooth((t - a) / d);

// ------------------------------------------------------------------ the world's places

const H = W.HEADLAND;
// the keeper's place on the brink at z = 0, facing out to sea (+x)
const KZ = 0;
const KX = H.edge(KZ) - 380;
const KY = H.top(KX, KZ);
const KEEPER = new Frame(KX, KY, KZ, 0);
const HEADK: V3 = [KX + 3, KY + 158, KZ];
const shore = (z: number) => W.shoreX(H, z);
const MOON = new THREE.Vector3(24000, 8500, -70000);
/** the keeper's close shots look back along the coast, so their moon hangs over the brink */
const MOON_K = new THREE.Vector3(-14000, 9500, -70000);
const MOON_HI = new THREE.Vector3(14000, 26000, -60000);
/** the setting moon of verse 2 and chorus 2, half in the sea */
const MOON_SET = new THREE.Vector3(15000, 0, -70000);
/** where the boat is at sea, out from the headland */
const SEA: V3 = [5200, 0, -2600];
const SUN_X = 9000;

const night = (c: W.Ctx, o: { stars?: number; band?: number; moon?: THREE.Vector3 | null; clouds?: number } = {}) => {
  W.stars(c, { fade: o.stars ?? 1, band: o.band ?? 0.4 });
  if (o.moon !== null) W.moon(c, o.moon ?? MOON, 3200);
  if ((o.clouds ?? 1) > 0) W.clouds(c, { z: -60000, n: 5, x0: -40000, x1: 60000, y0: 3500, y1: 13000, alpha: o.clouds ?? 1 });
};
const land = (c: W.Ctx, zNear = 7000) => W.headland(c, H, { zNear, zFar: -40000 });
const landOcc = (zNear = 7000) => [W.headlandOccluder(H, { zNear, zFar: -40000 }), W.seaOccluder()];

// ------------------------------------------------------------------ 1. intro (0:00–0:27)

const intro: Shot = {
  name: "intro",
  from: 0,
  fadeIn: 0,
  fog: [800, 120000],
  occluders: () => landOcc(),
  // the camera looks high along the Milky Way, then tilts down: moon, horizon, sea, headland
  camera: path([
    { t: 0, pos: [3600, 520, 7200], at: [5200, 30000, -50000], fov: 40 },
    { t: 2.5, pos: [3600, 520, 7200], at: [5200, 30000, -50000], fov: 40 },
    { t: 15.5, pos: [3500, 480, 7000], at: [2200, 900, -3200], fov: 38 },
    { t: 27.3, pos: [3300, 470, 6600], at: [2000, 1000, -3000], fov: 37 },
  ]),
  draw(c) {
    const t = c.t;
    night(c, { stars: ramp(t, 0, 3.3), band: 1, clouds: ramp(t, 4, 4) });
    W.sea(c, { x0: -6000, x1: 80000, zNear: 9000, zFar: -90000, light: MOON, shore, glitter: ramp(t, bar(5), 4), wake: ramp(t, 5, 8) });
    land(c);
    keeper(c, KEEPER, { raise: 0, lit: 0, head: "skull" });
    W.ribbon(c, { start: bar(7), dur: 7, x0: -9000, x1: 30000, y: 5200, z: -14000, len: 9000, amp: 700, alpha: 0.5 });
    return [];
  },
  overlay(ctx, t, w, h, alpha) {
    const a = alpha * ramp(t, bar(5), 1.5) * (1 - ramp(t, bar(7) + 1, 2));
    if (a > 0.01) title(ctx, w, h, a, "SILVER TIDE", "A SONG FOR 100 VOICES");
  },
};

// ------------------------------------------------------------------ 2. verse 1 (0:25.6–0:53.9)

const verse1: Shot = {
  name: "verse1",
  from: 25.6,
  fadeIn: 1.667,
  fog: [800, 120000],
  occluders: () => landOcc(),
  camera: path([
    { t: 25.6, pos: [3300, 470, 6600], at: [2000, 1000, -3000], fov: 37 },
    { t: 41, pos: [2100, 760, 3600], at: [-300, 2200, -1200], fov: 34 },
  ]),
  draw(c) {
    const t = c.t;
    night(c, { band: 0.6 });
    W.sea(c, { x0: -6000, x1: 80000, zNear: 9000, zFar: -90000, light: MOON, shore });
    land(c);
    keeper(c, KEEPER, { raise: 0, lit: 0, head: "skull", wind: 1 });
    // "Wind on the water": ribbons sweep low over the sea
    W.ribbon(c, { start: 27.3, dur: 4.5, x0: -2000, x1: 16000, y: 260, z: -1200, len: 4000, amp: 90, alpha: 0.7 });
    W.ribbon(c, { start: 28.4, dur: 5, x0: -1000, x1: 18000, y: 420, z: -3200, len: 5000, amp: 140, alpha: 0.5 });
    // "grey gulls are turning for home": they circle the bay, then stream to the headland
    if (t > 33.5 && t < 41) {
      const leave = ramp(t, 37.5, 3);
      W.gulls(c, { x: W.lerp(2600, 400, leave), y: W.lerp(1400, 2700, leave), z: W.lerp(-2400, -800, leave), n: 6, r: W.lerp(1200, 400, leave), scale: 1.3, alpha: 0.9 * ramp(t, 33.5, 1) * (1 - ramp(t, 39.6, 1.2)) });
    }
    return [];
  },
};

/** "light a lantern above the waves, / I will not wander alone": she raises the lantern and
 *  lights it; the camera comes in to her singing */
const lanternShot: Shot = {
  name: "lantern",
  from: 40.1,
  fadeIn: 0.5,
  fog: [800, 90000],
  occluders: () => landOcc(),
  camera: path([
    { t: 40.1, pos: [KX + 2600, KY + 700, 3600], at: [KX - 200, KY - 300, -800], fov: 34 },
    { t: 46.2, pos: [KX + 1500, KY + 420, 2000], at: [KX - 80, KY + 20, -300], fov: 32 },
    { t: 48.6, pos: add(HEADK, [26, 8, 86]), at: add(HEADK, [6, 2, 0]), fov: 30 },
    { t: 53.933, pos: add(HEADK, [12, 4, 74]), at: add(HEADK, [6, 1, 0]), fov: 30 },
  ]),
  draw(c) {
    const t = c.t;
    W.stars(c, { band: 0.4 });
    W.moon(c, MOON_K, 3200);
    W.clouds(c, { z: -60000, n: 5, x0: -50000, x1: 30000, y0: 3500, y1: 13000 });
    W.sea(c, { x0: -6000, x1: 60000, zNear: 4000, zFar: -80000, light: MOON_K, shore });
    land(c);
    W.gulls(c, { x: KX + 1200, y: KY + 450, z: -1800, n: 4, r: 1100 });
    const k = keeper(c, KEEPER, { raise: ramp(t, 40.4, 2.2), lit: ramp(t, 41.3, 0.5), wind: 0.8 });
    return [{ voice: "keeper", place: k.head }];
  },
};

// ------------------------------------------------------------------ 3. chorus 1 (0:52.3–1:20.6)

/** the hero shot of the silver tide: low over the water, the moon high, its road blazing, and
 *  on it the boat sailing right; a slow track with it */
const chorus1: Shot = {
  name: "chorus1",
  from: 52.267,
  fadeIn: 1.667,
  fog: [400, 120000],
  occluders: () => landOcc(),
  camera: (t) => {
    const u = W.smooth((t - 52.267) / 28.33);
    const bx = SEA[0] - 600 + 1200 * u;
    return { pos: [bx - 380, 150 + 30 * u, SEA[2] + 760], at: [bx + 420, 330, SEA[2] - 2200], fov: 36 };
  },
  draw(c) {
    const t = c.t;
    const u = W.smooth((t - 52.267) / 28.33);
    const swell = 1 + 0.6 * Math.exp(-Math.pow((t - 54.8) / 1.2, 2));
    night(c, { moon: MOON_HI, band: 0.3 });
    W.sea(c, { x0: -6000, x1: 80000, zNear: 3000, zFar: -90000, light: MOON_HI, shore, glitter: 1.2 * swell });
    land(c);
    keeper(c, KEEPER, { raise: 0.72, lit: 1, head: "skull" });
    W.ribbon(c, { start: 58, dur: 9, x0: -2000, x1: 26000, y: 6500, z: -20000, len: 9000, amp: 600, alpha: 0.45 });
    W.ribbon(c, { start: 63, dur: 9, x0: 0, x1: 30000, y: 8800, z: -26000, len: 11000, amp: 800, alpha: 0.35 });
    const bt = boat(c, new Frame(SEA[0] - 600 + 1200 * u, 0, SEA[2], 0.05), { stroke: t * 1.2, lit: 1 });
    return [{ voice: "traveller", place: bt.head }];
  },
};

// ------------------------------------------------------------------ 4. interlude (1:18.9–1:33.9)

/** the wordless "ah": the camera turns round the traveller rowing on the wire sea */
const interlude: Shot = {
  name: "interlude",
  from: 78.933,
  fadeIn: 1.667,
  fog: [600, 90000],
  occluders: () => landOcc(),
  camera: (t) => {
    const u = W.smooth((t - 78.933) / 15);
    const a = W.lerp(-2.35, -0.95, u);
    const r = W.lerp(840, 640, u);
    return { pos: [SEA[0] + r * Math.cos(a), W.lerp(270, 190, u), SEA[2] - r * Math.sin(a)], at: [SEA[0] + 20, 95, SEA[2]], fov: 34 };
  },
  draw(c) {
    const t = c.t;
    night(c);
    W.sea(c, { x0: -6000, x1: 80000, zNear: 9000, zFar: -90000, light: MOON, shore, rows: 90 });
    land(c);
    keeper(c, KEEPER, { raise: 0.72, lit: 1, head: "skull" });
    const bt = boat(c, new Frame(SEA[0], 0, SEA[2], 0.2), { stroke: t * 1.25, lit: 1, sail: false });
    W.gulls(c, { x: SEA[0] + 900, y: 900, z: SEA[2] - 2400, n: 4, r: 1200, seed: 11 });
    return [{ voice: "traveller", place: bt.head }];
  },
};

// ------------------------------------------------------------------ 5. verse 2 (1:32.3–2:00.6)

const CONSTELLATIONS: [number, number][][] = [
  [[-0.55, 0.62], [-0.45, 0.7], [-0.33, 0.66], [-0.24, 0.74], [-0.12, 0.69]],
  [[0.05, 0.42], [0.12, 0.5], [0.22, 0.47], [0.27, 0.56], [0.2, 0.6], [0.12, 0.5]],
  [[0.38, 0.72], [0.47, 0.64], [0.55, 0.69], [0.6, 0.6], [0.7, 0.63]],
];
const HILLS = { x0: 16000, x1: 52000, z: -46000, h: 4200 };

/** "Stars in the darkness…": constellations draw on; "moon on the edge of the sea": it sets onto
 *  the horizon; "all of the rivers…": rivers of light run down the far hills; "all of the
 *  waters to me": their light runs on across the water to the headland's foot */
const verse2: Shot = {
  name: "verse2",
  from: 92.267,
  fadeIn: 1.667,
  fog: [800, 140000],
  occluders: () => landOcc(),
  camera: path([
    { t: 92.267, pos: [5200, 520, 9000], at: [9000, 2600, -30000], fov: 44 },
    { t: 120.6, pos: [4600, 460, 7400], at: [8200, 1800, -30000], fov: 42 },
  ]),
  draw(c) {
    const t = c.t;
    const set = ramp(t, 95, 6);
    const moonP = new THREE.Vector3().lerpVectors(MOON, MOON_SET, set);
    W.stars(c, { band: 0.4 + 0.6 * ramp(t, 93.9, 3) });
    W.moon(c, moonP, 3200 + 900 * set);
    W.clouds(c, { z: -60000, n: 4, x0: -40000, x1: 60000, y0: 6000, y1: 14000, alpha: 0.7 });
    CONSTELLATIONS.forEach((pts, i) => W.constellation(c, pts, ramp(t, 94.2 + i * 1.6, 2.6)));
    W.sea(c, { x0: -6000, x1: 90000, zNear: 9000, zFar: -90000, light: moonP, shore });
    land(c);
    keeper(c, KEEPER, { raise: 0.72, lit: 1, head: "skull" });
    const ridges = W.hills(c, HILLS);
    const foot: W.L3 = [shore(-3000) + 300, 0, -3000];
    [22, 40, 58].forEach((at, i) => W.river(c, ridges[0], at, ramp(t, 107.3 + i * 1.8, 3) * 0.5 + ramp(t, 113.9 + i * 0.6, 4) * 0.5, foot));
    return [];
  },
};

// ------------------------------------------------------------------ 6. chorus 2 (1:58.9–2:27.3)

/** the boat, near, crosses the setting moon's road; a shooting star every bar */
const chorus2: Shot = {
  name: "chorus2",
  from: 118.933,
  fadeIn: 1.667,
  fog: [300, 140000],
  occluders: () => landOcc(),
  camera: (t) => {
    const u = W.smooth((t - 118.933) / 15);
    const bx = SEA[0] - 900 + 1500 * u;
    return { pos: [bx - 120, 190, SEA[2] + 680], at: [bx + 900, 420, SEA[2] - 3000], fov: 38 };
  },
  draw(c) {
    const t = c.t;
    const u = W.smooth((t - 118.933) / 15);
    W.stars(c, { band: 1 });
    W.moon(c, MOON_SET, 4100);
    W.sea(c, { x0: -6000, x1: 90000, zNear: 9000, zFar: -90000, light: MOON_SET, shore, glitter: 1.3 });
    land(c);
    W.hills(c, HILLS);
    keeper(c, KEEPER, { raise: 0.72, lit: 1, head: "skull" });
    for (let k = 0; k < 6; k++) W.shootingStar(c, bar(38 + k) + 0.4, -0.2 + 0.25 * k, 0.55 + 0.08 * (k % 3));
    const bt = boat(c, new Frame(SEA[0] - 900 + 1500 * u, 0, SEA[2], 0.08), { stroke: t * 1.2, lit: 1 });
    return [{ voice: "traveller", place: bt.head }];
  },
};

/** "far away the shore is calling, / ever on, ever on": the two sing face to face, standing on
 *  the water, a thread of light between their lanterns; on "ever on" the camera rises away */
const KEEP_D = new Frame(-46, 0, 0, 0);
const TRAV_D = new Frame(46, 0, 0, Math.PI);
const duet: Shot = {
  name: "duet",
  from: 133.533,
  fadeIn: 0.4,
  fog: [60, 90000],
  occluders: () => [W.seaOccluder()],
  camera: path([
    { t: 133.533, pos: [0, 150, 215], at: [0, 136, 0], fov: 34 },
    { t: 140.0, pos: [0, 152, 196], at: [0, 140, 0], fov: 34 },
    { t: 147.267, pos: [0, 620, 1500], at: [0, 90, -300], fov: 36 },
  ]),
  draw(c) {
    const t = c.t;
    const m = new THREE.Vector3(0, 1800, -70000);
    W.stars(c, { band: 1 });
    W.moon(c, m, 4100);
    W.sea(c, { x0: -20000, x1: 20000, zNear: 1600, zFar: -80000, light: m, rows: 80 });
    const k = keeper(c, KEEP_D, { raise: 0.6, lit: 1 });
    const tr = traveller(c, TRAV_D, { armR: [0.95, 0.15, -0.5], armL: [0.1, 0.06, 0.2] });
    // his lantern, in his right hand, held towards her
    const hand = tr.hands[1];
    const tl: W.L3 = [hand[0], hand[1] - 24, hand[2]];
    W.lantern(c, tl[0], tl[1], tl[2], 1, 1, 0.4, 3);
    c.b.seg(hand[0], hand[1] - 3, hand[2], tl[0], tl[1] + 15, tl[2], W.AMBER, 0.85, 0.7);
    const grow = ramp(t, 134.6, 2.4);
    if (grow > 0) {
      const a = k.lantern, d = tl;
      W.thread(c, [a[0], a[1] + 8, a[2]], [W.lerp(a[0], d[0], grow), W.lerp(a[1], d[1], grow) + 8, W.lerp(a[2], d[2], grow)], 0.9);
    }
    return [
      { voice: "keeper", place: k.head },
      { voice: "traveller", place: tr.head },
    ];
  },
};

// ------------------------------------------------------------------ 7. bridge (2:25.6–2:53.9)

const BRIDGE_SWELL = 0.3;
const TRISKELE = (c: W.Ctx) => W.skyPoint(c, 0.12, 0.42, 60000);
const risers = (c: W.Ctx, fade = 1) => {
  W.skyLanterns(c, { t0: 147.4, n: 40, x0: SEA[0] - 1500, x1: SEA[0] + 3000, zNear: SEA[2] + 800, zFar: SEA[2] - 6000, rise: 200, scale: 2.2, fade });
  W.skyLanterns(c, { t0: 154.5, n: 34, x0: SEA[0] - 800, x1: SEA[0] + 3500, zNear: SEA[2] + 200, zFar: SEA[2] - 8000, rise: 240, seed: 9, scale: 2.2, fade });
};

/** "Lumen maris, lumen stellae, / hold me, the dawn is near": stillness; the moon gone, the sea
 *  glassy and dotted with lanterns, which lift off and climb into the stars; a triskele draws
 *  itself in the sky; a rose glow begins on the horizon */
const lumen: Shot = {
  name: "lumen",
  from: 145.6,
  fadeIn: 1.667,
  fog: [1500, 140000],
  occluders: () => landOcc(),
  camera: path([
    { t: 145.6, pos: add(SEA, [-1700, 330, 2500]), at: add(SEA, [100, 160, -100]), fov: 40 },
    { t: 152.0, pos: add(SEA, [-1750, 360, 2550]), at: add(SEA, [100, 700, -300]), fov: 42 },
    { t: 160.6, pos: add(SEA, [-1900, 300, 2700]), at: add(SEA, [300, 3600, -2000]), fov: 48 },
  ]),
  draw(c) {
    const t = c.t;
    W.setLook(0.25 * ramp(t, 153.9, 8), BRIDGE_SWELL);
    W.stars(c, { band: 1 });
    W.horizonGlow(c, SUN_X, -60000, 70000, "#ff8a8a", 0.35 * ramp(t, 153.9, 6));
    W.sea(c, { x0: -6000, x1: 90000, zNear: 9000, zFar: -90000, shore });
    land(c);
    keeper(c, KEEPER, { raise: 0.72, lit: 1, head: "skull" });
    boat(c, new Frame(SEA[0] + 400, 0, SEA[2] - 600, 0.5), { stroke: 0, lit: 1, sail: false, head: "skull" });
    risers(c);
    W.triskele(c, TRISKELE(c), 7000, 0, ramp(t, 147.6, 4));
    return [];
  },
  overlay: (ctx, t, w, h, a) => gloss(ctx, t, w, h, a),
};

/** "Lumen maris, lumen stellae, / ah…": the camera looks up into the sky where the lanterns
 *  have become stars; the triskele turns once, opens out and fades; the dawn warms */
const lumen2: Shot = {
  name: "lumen2",
  from: 160.1,
  fadeIn: 1.0,
  fog: [1500, 140000],
  occluders: () => landOcc(),
  camera: path([
    { t: 160.1, pos: add(SEA, [-1900, 300, 2700]), at: add(SEA, [3000, 9000, -30000]), fov: 50 },
    { t: 173.9, pos: add(SEA, [-1800, 260, 2600]), at: add(SEA, [3500, 2000, -30000]), fov: 46 },
  ]),
  draw(c) {
    const t = c.t;
    W.setLook(0.25 + 0.2 * ramp(t, 160, 13), BRIDGE_SWELL);
    W.stars(c, { band: 1, fade: 1 - 0.5 * ramp(t, 166, 8) });
    W.horizonGlow(c, SUN_X, -60000, 80000, "#ff8a8a", 0.35 + 0.3 * ramp(t, 160, 13));
    W.sea(c, { x0: -6000, x1: 90000, zNear: 9000, zFar: -90000, shore });
    land(c);
    risers(c);
    const open = ramp(t, 167.3, 4);
    W.triskele(c, TRISKELE(c), 7000 * (1 + 0.6 * open), (Math.PI * 2 * (t - 160.6)) / 6.67, 1, 1 - open);
    return [];
  },
  overlay: (ctx, t, w, h, a) => gloss(ctx, t, w, h, a),
};

// ------------------------------------------------------------------ 8. final chorus (2:50.6–3:20.6)

const sunAt = (t: number) => new THREE.Vector3(SUN_X, W.lerp(-2600, 7000, ramp(t, 172, 14)), -70000);

/** DAWN: the sun breaks the horizon on the swell's "ah" and clears the sea; its road turns
 *  gold; the boat sails in along the light */
const final1: Shot = {
  name: "final1",
  from: 170.6,
  fadeIn: 3.333,
  fog: [400, 140000],
  occluders: () => landOcc(),
  camera: (t) => {
    const u = W.smooth((t - 170.6) / 17);
    const bx = SEA[0] + 1600 - 900 * u;
    return { pos: [bx + 520, 170, SEA[2] + 760], at: [bx - 600, 600, SEA[2] - 4000], fov: 38 };
  },
  draw(c) {
    const t = c.t;
    W.setLook(0.45 + 0.45 * ramp(t, 170.6, 16));
    const sun = sunAt(t);
    W.stars(c, { fade: 0.4 * (1 - ramp(t, 172, 8)) });
    W.horizonGlow(c, SUN_X, -60000, 90000, "#ff9a7a", 0.7);
    W.sun(c, sun, 3600, ramp(t, 180.6, 3));
    W.clouds(c, { z: -60000, n: 5, x0: -40000, x1: 60000, y0: 4000, y1: 12000, alpha: 0.9 });
    W.sea(c, { x0: -6000, x1: 90000, zNear: 9000, zFar: -90000, light: sun, shore, glitter: 1.3, glitterColor: "#ffd590" });
    land(c);
    keeper(c, KEEPER, { raise: 0.72, lit: 1, head: "skull" });
    risers(c, 1 - ramp(t, 172, 8));
    const u = W.smooth((t - 170.6) / 17);
    const bt = boat(c, new Frame(SEA[0] + 1600 - 900 * u, 0, SEA[2], Math.PI - 0.1), { stroke: t * 1.2, lit: 1 });
    W.gulls(c, { x: SEA[0], y: 1600, z: SEA[2] - 3000, n: 5, r: 1500, seed: 21, alpha: 0.7 });
    return [{ voice: "traveller", place: bt.head }];
  },
};

/** "far away the shore is calling, / ever on, ever on": the keeper on the brink, the sun behind
 *  her, her lantern raised, singing */
const final2: Shot = {
  name: "final2",
  from: 186.77,
  fadeIn: 0.5,
  fog: [120, 140000],
  occluders: () => landOcc(),
  camera: path([
    { t: 186.77, pos: add(HEADK, [-30, -8, 330]), at: add(HEADK, [40, -40, -400]), fov: 34 },
    { t: 200.6, pos: add(HEADK, [-10, 0, 190]), at: add(HEADK, [30, -10, -400]), fov: 32 },
  ]),
  draw(c) {
    const t = c.t;
    W.setLook(0.9);
    const sun = new THREE.Vector3(KX + 9000, 2600 + 2000 * ramp(t, 186, 14), -70000);
    W.horizonGlow(c, KX + 9000, -60000, 90000, "#ff9a7a", 0.6);
    W.sun(c, sun, 3600, 1);
    W.clouds(c, { z: -60000, n: 5, x0: -40000, x1: 60000, y0: 4000, y1: 12000, alpha: 0.8 });
    W.sea(c, { x0: -6000, x1: 90000, zNear: 9000, zFar: -90000, light: sun, shore, glitterColor: "#ffd590" });
    land(c);
    const k = keeper(c, KEEPER, { raise: 0.72, lit: 1, wind: 0.9 });
    W.gulls(c, { x: KX + 1600, y: KY + 600, z: -2600, n: 4, r: 1000, seed: 5 });
    return [{ voice: "keeper", place: k.head }];
  },
};

// ------------------------------------------------------------------ 9. tag (3:18.9–3:33.9)

const BZ = -400;
const BX = shore(BZ) + 140;
const KEEP_B = new Frame(BX - 48, 34, BZ, 0);
const TRAV_B = new Frame(BX + 48, 30, BZ, Math.PI);
const LOWER = 207.27;

/** golden morning on the beach at the headland's foot: the two face to face, the boat in the
 *  shallows; on "carry me home." she lowers the lantern (the elbow folding it in first) and it
 *  goes out, and the boat's with it */
const tag: Shot = {
  name: "tag",
  from: 198.933,
  fadeIn: 1.667,
  fog: [100, 140000],
  occluders: () => landOcc(),
  camera: path([
    { t: 198.933, pos: [BX + 40, 190, BZ + 470], at: [BX + 10, 120, BZ - 200], fov: 36 },
    { t: 213.9, pos: [BX + 20, 175, BZ + 380], at: [BX, 125, BZ - 200], fov: 34 },
  ]),
  draw(c) {
    const t = c.t;
    W.setLook(1);
    const sun = new THREE.Vector3(BX + 6000, 4200, -70000);
    W.horizonGlow(c, BX + 6000, -60000, 90000, "#ffb08a", 0.6);
    W.sun(c, sun, 3600, 0.8);
    W.clouds(c, { z: -60000, n: 4, x0: -40000, x1: 60000, y0: 5000, y1: 12000, alpha: 0.7 });
    W.sea(c, { x0: -6000, x1: 90000, zNear: 9000, zFar: -90000, light: sun, shore: (z) => shore(z) + 260, glitterColor: "#ffd590" });
    land(c);
    W.beach(c, H, 2000, -3500);
    W.gulls(c, { x: BX + 2500, y: 1400, z: BZ - 2500, n: 6, r: 600, course: [-260, 40, 30], t0: 200.6, alpha: 0.85 * (1 - ramp(t, 210, 2)) });
    const u = ramp(t, LOWER, 3.3);
    const out = ramp(t, LOWER + 2.2, 2.2);
    boat(c, new Frame(BX + 560, 0, BZ - 520, 2.5), { stroke: 0, lit: 1 - out, beached: true, sail: false, head: "skull" });
    // the arm folds in at the elbow, then lowers to her side
    const k = keeper(c, KEEP_B, { raise: 0.72 * (1 - u), elbow: -0.9 * Math.sin(Math.PI * u), lit: 1 - out, wind: 0.5 });
    const tr = traveller(c, TRAV_B, { armL: [0.35, 0.1, 0.5], armR: [0.12, 0.08, 0.2] });
    return [
      { voice: "keeper", place: k.head },
      { voice: "traveller", place: tr.head },
    ];
  },
};

// ------------------------------------------------------------------ 10. outro (3:30.6–4:02.9)

/** morning: the tide silver again in daylight; the two stand small on the headland, the lantern
 *  dark; mist lifts and the camera rises into the sky while the end titles pass; then black */
const outro: Shot = {
  name: "outro",
  from: 210.6,
  fadeIn: 3.333,
  fog: [800, 160000],
  occluders: () => landOcc(),
  camera: path([
    { t: 210.6, pos: [3600, 700, 6200], at: [600, 2300, -1500], fov: 38 },
    { t: 236, pos: [3900, 5200, 7600], at: [4000, 9000, -40000], fov: 44 },
  ]),
  draw(c) {
    const t = c.t;
    W.setLook(0.6);
    const sun = new THREE.Vector3(SUN_X, 16000, -70000);
    W.horizonGlow(c, SUN_X, -60000, 100000, "#ffe0c0", 0.4);
    W.sun(c, sun, 3200, 0.6);
    W.clouds(c, { z: -60000, n: 6, x0: -40000, x1: 60000, y0: 5000, y1: 16000, alpha: 0.8 });
    W.sea(c, { x0: -6000, x1: 90000, zNear: 9000, zFar: -90000, light: sun, shore });
    land(c);
    keeper(c, KEEPER, { raise: 0, lit: 0, head: "skull", wind: 0.4 });
    traveller(c, new Frame(KX - 30, KY, KZ - 80, -0.4), { head: "skull", wind: 0.4 });
    W.mist(c, { x0: -2000, x1: 40000, z0: -800, z1: -9000, lift: ramp(t, 214, 20), alpha: 1 - ramp(t, 228, 10) });
    W.gulls(c, { x: 9000, y: 3000, z: -9000, n: 3, r: 2500, seed: 31, alpha: 0.6 });
    return [];
  },
  overlay(ctx, t, w, h, alpha) {
    const fade = (a: number, b: number) => alpha * ramp(t, a, 0.8) * (1 - ramp(t, b - 0.8, 0.8));
    const s = fade(216.1, 224.6);
    if (s > 0.01) title(ctx, w, h, s, "SILVER TIDE", "");
    const credits: [number, number, string][] = [
      [225.1, 230.1, "AN ORIGINAL SONG FOR 100 CHIMERA VOICES"],
      [230.4, 235.4, "SUNG ENTIRELY BY THE CHIMERA PHYSICAL-MODEL VOICE SYNTHESIZER"],
      [235.8, 240.4, "DRAWN IN CHIMERA'S FACE SCREEN · AFTER THE WEFT VIDEO"],
    ];
    for (const [a, b, text] of credits) {
      const k = fade(a, b);
      if (k > 0.01) centred(ctx, text, w / 2, h * 0.52, Math.round(h * 0.022), 0.22, V.white, k);
    }
  },
};

export const SHOTS: Shot[] = [intro, verse1, lanternShot, chorus1, interlude, verse2, chorus2, duet, lumen, lumen2, final1, final2, tag, outro];

/** the shots on screen at t, each with its weight (two during a dissolve) */
export function shotsAt(t: number): { shot: Shot; alpha: number }[] {
  const out: { shot: Shot; alpha: number }[] = [];
  for (let i = 0; i < SHOTS.length; i++) {
    const s = SHOTS[i], next = SHOTS[i + 1];
    const end = next ? next.from + next.fadeIn : END + 1;
    if (t < s.from || t >= end) continue;
    const a = s.fadeIn > 0 ? W.clamp01((t - s.from) / s.fadeIn) : 1;
    const b = next ? 1 - W.clamp01((t - next.from) / Math.max(1e-6, next.fadeIn)) : 1;
    out.push({ shot: s, alpha: Math.min(a, b) });
  }
  return out;
}

/** the film's only fade to black, at the very end */
export const blackAt = (t: number) => ramp(t, END - 2.6, 2.4);

// ------------------------------------------------------------------ words on the frame

function centred(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, ls: number, color: string, alpha: number): void {
  const o = { size, ls, color, alpha };
  label(ctx, text, x - labelWidth(ctx, text, o) / 2, y, o);
}

function title(ctx: CanvasRenderingContext2D, w: number, h: number, a: number, main: string, sub: string): void {
  centred(ctx, main, w / 2, h * 0.47, Math.round(h * 0.075), 0.42, V.white, a);
  if (sub) centred(ctx, sub, w / 2, h * 0.47 + h * 0.06, Math.round(h * 0.02), 0.32, V.blue, 0.85 * a);
}

/** the bridge's gloss under the invented Latin */
function gloss(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, alpha: number): void {
  for (const [a, b] of [[147.267, 153.517], [160.6, 166.85]]) {
    const k = alpha * W.clamp01((t - a + 0.35) / 0.35) * W.clamp01((b + 0.35 - t) / 0.35);
    if (k > 0.01) centred(ctx, "light of the sea, light of the stars", w / 2, h * 0.9 + h * 0.042, Math.round(h * 0.02), 0.2, V.blue, 0.8 * k);
  }
}
