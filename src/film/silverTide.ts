/**
 * Silver Tide's chimera shots: moments of the Weft video's story redrawn in the face screen's
 * wireframe, to be cut into that video. Times are seconds into the mix (the Weft video's own
 * clock: both start at the mix's sample 0), and every shot starts and ends on a bar line
 * (bars from 0.6 s, 3.333 s each).
 *
 * A shot gives its camera for a time, then draws the world into the Beams kit and says which
 * 3D heads to draw where (the keeper sings the lead's recording, the traveller the tenor's).
 */
import * as THREE from "three";
import type { Beams } from "../ui/render/beams3d.ts";
import * as W from "./world.ts";

export type Voice = "keeper" | "traveller";
export interface HeadDraw {
  voice: Voice;
  place: W.HeadPlace;
}
export interface Cam {
  pos: [number, number, number];
  at: [number, number, number];
  fov: number;
}
export interface Shot {
  name: string;
  from: number;
  to: number;
  fog: [number, number];
  /** depth-only meshes that hide the world's lines behind them, made once when the shot starts */
  occluders?(): THREE.Object3D[];
  camera(t: number): Cam;
  draw(b: Beams, t: number, cam: THREE.PerspectiveCamera): HeadDraw[];
}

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

const add = (p: [number, number, number], d: [number, number, number]): [number, number, number] => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];

// the keeper's place on the headland, on the brink at z = 0, facing out to sea (+x)
const KZ = 0;
const KX = W.HEADLAND.edge(KZ) - 380;
const KY = W.HEADLAND.top(KX, KZ);
const KEEPER = new W.Frame(KX, KY, KZ, 0);
const MOON = new THREE.Vector3(24000, 8500, -70000);
/** the keeper's shot looks back along the coast, so its moon hangs over the brink */
const MOON_K = new THREE.Vector3(-14000, 9500, -70000);
const shore = (z: number) => W.HEADLAND.edge(z) + 0.06 * W.HEADLAND.top(W.HEADLAND.edge(z) - 300, z) + 160;

function nightSky(b: Beams, t: number, cam: THREE.PerspectiveCamera, starFade = 1): void {
  W.stars(b, cam, cam.position, 90000, t, 340, 0.03, starFade);
  W.moon(b, cam, MOON, 3200, t);
  W.clouds(b, t, { z: -60000, n: 5, x0: -30000, x1: 60000, y0: 3500, y1: 13000 });
}

/** verse 1, "light a lantern above the waves, / I will not wander alone": she raises the lantern
 *  on the brink, and the camera comes in to her singing */
const keeperShot: Shot = {
  name: "keeper",
  from: 40.6,
  to: 53.933,
  fog: [800, 90000],
  occluders: () => [W.headlandOccluder(W.HEADLAND, { zNear: 7000, zFar: -40000 }), W.seaOccluder()],
  camera: (() => {
    const head: [number, number, number] = [KX + 3, KY + 158, KZ];
    return path([
      { t: 40.6, pos: [KX + 2600, KY + 700, 3600], at: [KX - 200, KY - 300, -800], fov: 34 },
      { t: 46.2, pos: [KX + 1500, KY + 420, 2000], at: [KX - 80, KY + 20, -300], fov: 32 },
      { t: 48.6, pos: add(head, [26, 8, 86]), at: add(head, [6, 2, 0]), fov: 30 },
      { t: 53.933, pos: add(head, [12, 4, 74]), at: add(head, [6, 1, 0]), fov: 30 },
    ]);
  })(),
  draw(b, t, cam) {
    W.stars(b, cam, cam.position, 90000, t, 340, 0.03);
    W.moon(b, cam, MOON_K, 3200, t);
    W.clouds(b, t, { z: -60000, n: 5, x0: -50000, x1: 30000, y0: 3500, y1: 13000 });
    W.sea(b, t, { x0: -6000, x1: 60000, zNear: 4000, zFar: -80000, cam: cam.position, moon: MOON_K, shore });
    W.headland(b, W.HEADLAND, { camZ: cam.position.z, zNear: 7000, zFar: -40000, sections: 70 });
    W.gulls(b, t, { x: KX + 1200, y: KY + 450, z: -1800, n: 5, r: 1100 });
    const raise = W.smooth((t - 41.2) / 3.4);
    const k = W.keeper(b, KEEPER, { raise, t, lit: 1 });
    return [{ voice: "keeper", place: k.head }];
  },
};

// the boat at sea, bow towards +x
const BOAT = new W.Frame(0, 0, 0, 0.2);

/** the interlude's "ah": the camera turns round the traveller rowing on the wire sea */
const boatShot: Shot = {
  name: "boat",
  occluders: () => [W.seaOccluder()],
  from: 80.6,
  to: 93.933,
  fog: [600, 90000],
  camera: (t) => {
    const u = W.smooth((t - 80.6) / 13.333);
    const a = W.lerp(-2.25, -0.95, u);
    const r = W.lerp(820, 640, u);
    return { pos: [r * Math.cos(a), W.lerp(260, 190, u), -r * Math.sin(a) + 0], at: [20, 95, 0], fov: 34 };
  },
  draw(b, t, cam) {
    nightSky(b, t, cam);
    W.sea(b, t, { x0: -40000, x1: 60000, zNear: 3000, zFar: -80000, cam: cam.position, moon: MOON, rows: 80, cols: 40 });
    const bt = W.boat(b, BOAT, { t, stroke: t * 1.25, lit: 1 });
    W.gulls(b, t, { x: 900, y: 900, z: -2400, n: 4, r: 1200, seed: 11 });
    return [{ voice: "traveller", place: bt.head }];
  },
};

// the two singers, face to face over the sea (the "two lights" of chorus 2), standing on the water
const KEEP_D = new W.Frame(-44, 0, 0, 0);
const TRAV_D = new W.Frame(44, 0, 0, Math.PI);

/** chorus 2, "far away the shore is calling, / ever on, ever on": the two sing to each other, a
 *  thread of light between their lanterns; on "ever on" the camera rises away */
const duetShot: Shot = {
  name: "duet",
  occluders: () => [W.seaOccluder()],
  from: 133.933,
  to: 147.267,
  fog: [60, 90000],
  camera: path([
    { t: 133.933, pos: [0, 150, 205], at: [0, 138, 0], fov: 34 },
    { t: 140.0, pos: [0, 152, 188], at: [0, 140, 0], fov: 34 },
    { t: 147.267, pos: [0, 620, 1500], at: [0, 90, -300], fov: 36 },
  ]),
  draw(b, t, cam) {
    nightSky(b, t, cam);
    W.sea(b, t, { x0: -20000, x1: 20000, zNear: 1600, zFar: -80000, cam: cam.position, moon: MOON, rows: 80, cols: 40 });
    const k = W.keeper(b, KEEP_D, { raise: 0.62, t, lit: 1 });
    const tr = W.keeper(b, TRAV_D, { raise: 0.55, t: t + 2, lit: 1, hood: false });
    const grow = W.smooth((t - 134.6) / 2.4);
    if (grow > 0) {
      const a = k.lantern, c = tr.lantern;
      const end: [number, number, number] = [W.lerp(a[0], c[0], grow), W.lerp(a[1], c[1], grow) + 8, W.lerp(a[2], c[2], grow)];
      W.thread(b, [a[0], a[1] + 8, a[2]], end, t, 0.9);
    }
    return [
      { voice: "keeper", place: k.head },
      { voice: "traveller", place: tr.head },
    ];
  },
};

/** the bridge, "Lumen maris, lumen stellae, / hold me, the dawn is near": lanterns lift off the
 *  sea round the boat and climb into the stars; the camera tilts up after them */
const lumenShot: Shot = {
  name: "lumen",
  occluders: () => [W.seaOccluder()],
  from: 147.267,
  to: 160.6,
  fog: [1500, 120000],
  camera: path([
    { t: 147.267, pos: [-1300, 330, 1900], at: [500, 160, -700], fov: 40 },
    { t: 152.0, pos: [-1350, 360, 1950], at: [500, 700, -900], fov: 42 },
    { t: 160.6, pos: [-1500, 300, 2100], at: [700, 3600, -2600], fov: 48 },
  ]),
  draw(b, t, cam) {
    nightSky(b, t, cam, 0.6 + 0.4 * W.smooth((t - 150) / 8));
    W.sea(b, t, { x0: -30000, x1: 60000, zNear: 5000, zFar: -90000, cam: cam.position, moon: MOON, rows: 80, cols: 40 });
    const bt = W.boat(b, new W.Frame(400, 0, -600, 0.5), { t, stroke: t * 1.25, lit: 1 });
    W.skull(b, bt.head);
    W.skyLanterns(b, t, { t0: 147.4, n: 40, x0: -1500, x1: 3000, zNear: 800, zFar: -6000, rise: 200, scale: 2.2 });
    W.skyLanterns(b, t, { t0: 150.5, n: 30, x0: -800, x1: 3500, zNear: 200, zFar: -8000, rise: 240, seed: 9, scale: 2.2 });
    return [];
  },
};

export const SHOTS: Shot[] = [keeperShot, boatShot, duetShot, lumenShot];

export function shotAt(t: number): Shot | null {
  // a shot runs a little either side of its span (a capture warms up before its first frame)
  return SHOTS.find((s) => t >= s.from && t < s.to) ?? SHOTS.find((s) => t >= s.from - 1.2 && t < s.to + 0.6) ?? null;
}
