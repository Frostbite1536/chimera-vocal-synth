/**
 * Translucent shading under the beams: an immediate-mode triangle batch (cloth, rock, water,
 * the sky's glow) and camera-facing soft glows (flames, the moon, the sun). Both add light, as
 * the beams do, so a fill only ever tints the black behind the lines; they pass the depth test
 * (the headland hides what is behind it) and fade into the fog.
 */
import * as THREE from "three";

type L3 = readonly [number, number, number];

const rgbCache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let c = rgbCache.get(hex);
  if (!c) {
    const v = parseInt(hex.slice(1), 16);
    c = [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
    rgbCache.set(hex, c);
  }
  return c;
}

class TriBatch {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  pos = new Float32Array(0);
  col = new Float32Array(0);
  uv: Float32Array | null;
  n = 0;
  private cap = 0;
  constructor(
    readonly material: THREE.Material,
    withUv: boolean,
  ) {
    this.uv = withUv ? new Float32Array(0) : null;
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.grow(6000);
  }
  private grow(cap: number): void {
    const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 3);
    pos.set(this.pos.subarray(0, this.n * 3));
    col.set(this.col.subarray(0, this.n * 3));
    this.pos = pos;
    this.col = col;
    if (this.uv) {
      const uv = new Float32Array(cap * 2);
      uv.set(this.uv.subarray(0, this.n * 2));
      this.uv = uv;
    }
    this.cap = cap;
    this.geo.dispose();
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    if (this.uv) this.geo.setAttribute("uv", new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    this.mesh.geometry = this.geo;
  }
  v(x: number, y: number, z: number, r: number, g: number, b: number, u = 0, w = 0): void {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    const i = this.n++;
    this.pos[3 * i] = x;
    this.pos[3 * i + 1] = y;
    this.pos[3 * i + 2] = z;
    this.col[3 * i] = r;
    this.col[3 * i + 1] = g;
    this.col[3 * i + 2] = b;
    if (this.uv) {
      this.uv[2 * i] = u;
      this.uv[2 * i + 1] = w;
    }
  }
  commit(): void {
    this.geo.setDrawRange(0, this.n);
    this.mesh.visible = this.n > 0;
    for (const name of ["position", "color", "uv"]) {
      const a = this.geo.getAttribute(name) as THREE.BufferAttribute | undefined;
      if (!a) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
  }
}

/** a soft round spot: white in the middle falling to nothing at the edge */
function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.18, "rgba(255,255,255,0.55)");
  r.addColorStop(0.45, "rgba(255,255,255,0.16)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export class Fills {
  readonly group = new THREE.Group();
  private readonly tris: TriBatch;
  private readonly glows: TriBatch;
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const common = { vertexColors: true, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: true, toneMapped: false } as const;
    this.tris = new TriBatch(new THREE.MeshBasicMaterial({ ...common, blending: THREE.AdditiveBlending }), false);
    this.glows = new TriBatch(new THREE.MeshBasicMaterial({ ...common, blending: THREE.AdditiveBlending, map: glowTexture() }), true);
    this.tris.mesh.renderOrder = 0;
    this.glows.mesh.renderOrder = 1;
    this.group.add(this.tris.mesh, this.glows.mesh);
  }

  begin(cam: THREE.Camera): void {
    this.tris.n = 0;
    this.glows.n = 0;
    this.right.setFromMatrixColumn(cam.matrixWorld, 0);
    this.up.setFromMatrixColumn(cam.matrixWorld, 1);
  }

  end(): void {
    this.tris.commit();
    this.glows.commit();
  }

  tri(a: L3, b: L3, c: L3, color: string, alpha: number): void {
    if (alpha <= 0.001) return;
    const [r, g, bl] = rgb(color);
    for (const p of [a, b, c]) this.tris.v(p[0], p[1], p[2], r * alpha, g * alpha, bl * alpha);
  }

  /** the band between two rows of points (same length), as a surface */
  strip(rowA: readonly L3[], rowB: readonly L3[], color: string, alpha: number): void {
    const n = Math.min(rowA.length, rowB.length);
    for (let i = 0; i < n - 1; i++) {
      this.tri(rowA[i], rowA[i + 1], rowB[i], color, alpha);
      this.tri(rowA[i + 1], rowB[i + 1], rowB[i], color, alpha);
    }
  }

  /** a closed outline filled as a fan from its centroid */
  fan(pts: readonly L3[], color: string, alpha: number): void {
    if (pts.length < 3) return;
    const c: [number, number, number] = [0, 0, 0];
    for (const p of pts) {
      c[0] += p[0] / pts.length;
      c[1] += p[1] / pts.length;
      c[2] += p[2] / pts.length;
    }
    for (let i = 0; i < pts.length; i++) this.tri(c, pts[i], pts[(i + 1) % pts.length], color, alpha);
  }

  /** a soft glow of radius r (world units) at a point, facing the camera */
  glow(x: number, y: number, z: number, r: number, color: string, alpha: number): void {
    if (alpha <= 0.001) return;
    const [cr, cg, cb] = rgb(color);
    const R = this.right, U = this.up;
    const corner = (sx: number, sy: number) => [x + r * (sx * R.x + sy * U.x), y + r * (sx * R.y + sy * U.y), z + r * (sx * R.z + sy * U.z)] as const;
    const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) this.glows.v(q[k][0], q[k][1], q[k][2], cr * alpha, cg * alpha, cb * alpha, uv[k][0], uv[k][1]);
  }

  dispose(): void {
    this.tris.dispose();
    this.glows.dispose();
  }
}
