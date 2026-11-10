/**
 * The film page (`?film=<id>`): Silver Tide's chimera shots (src/film/silverTide.ts), full frame,
 * timed to the show's mix. The world is drawn with the 3D beam kit; each singer's head is the
 * face screen's 3D head replaying that voice's recorded telemetry, drawn on the body at true
 * size by giving the head's renderer the world camera seen from the head's own frame.
 *
 * It reads the duet show's folder (`public/shows/<id>/`: show.json, the mix, the voices' .tele)
 * and `lyrics.json` (the Weft video's lines and syllable times, so the words light as there).
 * The transport bar is there for tools/capture-show.ts, and shows only under the pointer.
 */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Anatomy3D } from "../render/anatomy3d.ts";
import { Beams } from "../render/beams3d.ts";
import { Glow, hfont, label, labelWidth } from "../render/vector.ts";
import { TransportBar } from "./TransportBar.tsx";
import { TeleTrack } from "../../show/tele.ts";
import { Transport } from "../../show/transport.ts";
import { getModel } from "../useModel.ts";
import { VoiceModel } from "../analysis.ts";
import { V } from "../colors.ts";
import type { ViewFlags } from "../render/anatomy.ts";
import { blackAt, shotsAt, type Shot, type Voice } from "../../film/silverTide.ts";
import { Fills } from "../../film/fills.ts";
import * as W from "../../film/world.ts";

interface Lyrics {
  lines: { text: string; start: number; end: number; syllables: { text: string; start: number; end: number }[] }[];
}

const VOICE_FILE: Record<Voice, string> = { keeper: "lead-01.tele", traveller: "lowlead-01.tele" };
const VIEW: ViewFlags = { pressure: true, particles: true, grid: false, calipers: false };

interface Loaded {
  tracks: Record<Voice, TeleTrack>;
  lyrics: Lyrics;
}

async function fetchOk(url: string): Promise<Response> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${r.statusText}`);
  return r;
}

export function FilmPage(props: { id: string }) {
  const base = `${import.meta.env.BASE_URL}shows/${props.id}/`;
  const [transport, setTransport] = useState<Transport | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = new Transport();
    setTransport(t);
    return () => t.dispose();
  }, []);

  useEffect(() => {
    if (!transport) return;
    let live = true;
    (async () => {
      const show = (await (await fetchOk(base + "show.json")).json()) as { audio: string };
      const [audio, lyrics, keeper, traveller] = await Promise.all([
        fetchOk(base + show.audio).then((r) => r.arrayBuffer()),
        fetchOk(base + "lyrics.json").then((r) => r.json() as Promise<Lyrics>),
        fetchOk(base + VOICE_FILE.keeper).then((r) => r.arrayBuffer()),
        fetchOk(base + VOICE_FILE.traveller).then((r) => r.arrayBuffer()),
      ]);
      await document.fonts.load(hfont(40)).catch(() => {});
      await transport.load(audio);
      if (live) setLoaded({ tracks: { keeper: new TeleTrack(keeper), traveller: new TeleTrack(traveller) }, lyrics });
    })().catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [base, transport]);

  if (error) return <p className="duet-msg error">This film could not load: {error}</p>;
  return (
    <div className="film">
      {loaded && transport ? <FilmCanvas loaded={loaded} transport={transport} /> : <p className="duet-msg">Loading…</p>}
      <TransportBar transport={transport} ready={!!loaded} />
    </div>
  );
}

function FilmCanvas(props: { loaded: Loaded; transport: Transport }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const { loaded, transport } = props;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const glCanvas = document.createElement("canvas");
    const gl = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    gl.setClearColor(0x000000, 1);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x000000, 1000, 90000);
    const beams = new Beams();
    // the world's lines pass the depth test, so the headland and the sea hide what is behind them
    beams.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) m.depthTest = true;
    });
    scene.add(beams.group);
    const fills = new Fills();
    scene.add(fills.group);
    // each shot's depth-only occluders, made once and shown only while that shot renders
    const occ = new Map<Shot, THREE.Object3D[]>();
    const occluders = (shot: Shot) => {
      let o = occ.get(shot);
      if (!o) {
        o = shot.occluders?.() ?? [];
        for (const x of o) {
          x.visible = false;
          scene.add(x);
        }
        occ.set(shot, o);
      }
      return o;
    };
    const camera = new THREE.PerspectiveCamera(36, 16 / 9, 5, 400000);
    const glow = new Glow(2.2, 0.85);
    const heads = {} as Record<Voice, { r: Anatomy3D; model: VoiceModel; track: TeleTrack }>;
    for (const v of ["keeper", "traveller"] as Voice[]) {
      const r = new Anatomy3D();
      r.centred = true;
      r.facing = 1;
      const track = loaded.tracks[v];
      heads[v] = { r, model: getModel(track.body, track.sampleRate), track };
    }
    let w = 0, h = 0, dpr = 1;
    const fit = () => {
      const b = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = b.width;
      h = b.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      gl.setPixelRatio(dpr);
      gl.setSize(Math.max(1, w), Math.max(1, h), false);
      beams.setResolution(Math.max(1, w), Math.max(1, h));
      camera.aspect = w / Math.max(1, h);
      for (const v of Object.values(heads)) v.r.resize(Math.max(1, w), Math.max(1, h));
    };
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    fit();
    const inv = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    let epoch = -1;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = transport.time();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (transport.epoch !== epoch) {
        epoch = transport.epoch;
        for (const v of Object.values(heads)) v.r.resetMotion();
      }
      const active = shotsAt(t);
      if (active.length && w > 0 && h > 0) {
        const advanced = new Set<Voice>();
        for (const { shot, alpha } of active) {
          if (alpha <= 0.002) continue;
          const c = shot.camera(t);
          camera.position.set(...c.pos);
          camera.lookAt(...c.at);
          camera.fov = c.fov;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld();
          (scene.fog as THREE.Fog).near = shot.fog[0];
          (scene.fog as THREE.Fog).far = shot.fog[1];
          for (const o of occ.values()) for (const x of o) x.visible = false;
          for (const x of occluders(shot)) x.visible = true;
          W.setLook(0, 1);
          beams.begin();
          fills.begin(camera);
          const draws = shot.draw({ b: beams, f: fills, cam: camera, t });
          beams.end();
          fills.end();
          gl.autoClear = true;
          gl.render(scene, camera);
          gl.autoClear = false;
          for (const d of draws) {
            const { r, model, track } = heads[d.voice];
            // the world camera, seen from the head's frame (its glottis, turned by its yaw)
            inv.makeRotationY(d.place.yaw).setPosition(d.place.x, d.place.y, d.place.z).invert();
            r.camera.position.copy(camera.position).applyMatrix4(inv);
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -d.place.yaw);
            r.camera.quaternion.copy(q).multiply(camera.quaternion);
            r.camera.fov = camera.fov;
            r.camera.aspect = camera.aspect;
            r.camera.near = camera.near;
            r.camera.far = camera.far;
            r.camera.updateProjectionMatrix();
            r.camera.updateMatrixWorld();
            const msg = track.message(track.indexAt(t), -1);
            const a = VoiceModel.articFromArray(msg.t.artic);
            const tele = transport.isPlaying ? msg : null;
            // a voice drawn in both shots of a dissolve moves once per frame
            const step = advanced.has(d.voice) ? 0 : dt;
            advanced.add(d.voice);
            r.face.update(tele, step);
            r.update(model, model.frame(a), a, tele, VIEW, step);
            gl.clearDepth();
            gl.render(r.scene, r.camera);
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = alpha;
          ctx.drawImage(glCanvas, 0, 0, canvas.width, canvas.height);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          shot.overlay?.(ctx, t, w, h, alpha);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        words(ctx, loaded.lyrics, t, w, h);
        glow.apply(canvas, ctx, dpr);
        const k = blackAt(t);
        if (k > 0) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = `rgba(0,0,0,${Math.min(1, k)})`;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const v of Object.values(heads)) v.r.dispose();
      beams.dispose();
      fills.dispose();
      gl.dispose();
      gl.forceContextLoss();
    };
  }, [props]);
  return <canvas ref={canvasRef} className="film-canvas" aria-label="Silver Tide, the wireframe film" />;
}

/** the sung line along the bottom: the words sung so far bright, the rest dim (as the Weft video) */
function words(ctx: CanvasRenderingContext2D, lyrics: Lyrics, t: number, w: number, h: number): void {
  const line = lyrics.lines.find((l) => t >= l.start - 0.35 && t < l.end + 0.35);
  if (!line) return;
  const fade = Math.min(1, (t - (line.start - 0.35)) / 0.35, (line.end + 0.35 - t) / 0.35);
  const size = Math.round(h * 0.036);
  const o = { size, ls: 0.06 };
  // the end of the line's text sung so far: each started syllable found in order
  const lower = line.text.toLowerCase();
  let at = 0, sung = 0;
  for (const s of line.syllables) {
    const i = lower.indexOf(s.text.toLowerCase(), at);
    if (i < 0) continue;
    at = i + s.text.length;
    if (t >= s.start) sung = t >= s.end ? at : i + Math.max(1, Math.round(s.text.length * Math.min(1, (t - s.start) / Math.max(0.05, s.end - s.start))));
  }
  const width = labelWidth(ctx, line.text, o);
  const x = (w - width) / 2, y = h * 0.9;
  label(ctx, line.text, x, y, { ...o, color: V.blueMid, alpha: 0.75 * fade });
  if (sung > 0) label(ctx, line.text.slice(0, sung), x, y, { ...o, color: V.white, alpha: fade });
}
