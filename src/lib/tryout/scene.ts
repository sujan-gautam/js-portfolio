import { estimateGeometry, type Geometry } from "./depth";
import type { Source } from "./renderer";
import type { Settings } from "./model";
import { gradePixels, gradeVideoPixels } from "./color";

export type SceneSource = { geometry?: Geometry; depthFrames?: { time: number; geometry: Geometry }[]; storyFrames?: HTMLCanvasElement[]; sceneCache?: { key: string; canvas: HTMLCanvasElement } };
const cache = new WeakMap<File, Map<number, Geometry>>();
const momentCache = new WeakMap<HTMLCanvasElement, { key: string; canvas: HTMLCanvasElement }>();

async function analyze(source: Source, time: number, signal: AbortSignal) {
  const frames = cache.get(source.item.file) || new Map<number, Geometry>();
  cache.set(source.item.file, frames);
  const key = Math.round(time * 1000);
  if (!frames.has(key)) frames.set(key, await estimateGeometry(source.node, signal));
  signal.throwIfAborted();
  if (source.disposed) throw new DOMException("Cancelled", "AbortError");
  return frames.get(key)!;
}

export function seekVideoFrame(node: HTMLVideoElement, time: number, signal: AbortSignal) {
  if (Math.abs(node.currentTime - time) < 0.02 && node.readyState >= 2) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); node.removeEventListener("seeked", done); signal.removeEventListener("abort", abort); };
    const done = () => { cleanup(); resolve(); };
    const abort = () => { cleanup(); reject(new DOMException("Cancelled", "AbortError")); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("Couldn’t read a video keyframe. Try a shorter MP4 clip.")); }, 10000);
    node.addEventListener("seeked", done, { once: true }); signal.addEventListener("abort", abort, { once: true });
    node.currentTime = time;
  });
}

/** A single clip can contribute different frozen moments to a collage while
 * its main frame remains live video. No missing footage is synthesized. */
export async function prepareVideoMoments(sources: Source[], signal: AbortSignal) {
  for (const source of sources) {
    if (!(source.node instanceof HTMLVideoElement) || source.storyFrames) continue;
    const video = source.node, time = video.currentTime, wasPlaying = !video.paused;
    if (!Number.isFinite(video.duration) || !video.duration) continue;
    const frames: HTMLCanvasElement[] = [];
    video.pause();
    try {
      for (const fraction of [0.25, 0.55, 0.85]) {
        signal.throwIfAborted();
        await seekVideoFrame(video, video.duration * fraction, signal);
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 960 / Math.max(source.width, source.height));
        const width = Math.max(1, Math.round(source.width * scale)), height = Math.max(1, Math.round(source.height * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
        canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
        frames.push(canvas);
      }
      await seekVideoFrame(video, time, signal);
      if (source.disposed) throw new DOMException("Cancelled", "AbortError");
      source.storyFrames = frames;
    } catch (error) { frames.forEach(canvas => { canvas.width = canvas.height = 0; }); throw error; }
    finally { if (wasPlaying && !signal.aborted && !source.disposed) void video.play().catch(() => undefined); }
  }
}

export async function prepareScenes(sources: Source[], signal: AbortSignal, progress?: (done: number, total: number) => void, videoDuration = 0) {
  for (let index = 0; index < sources.length; index++) {
    const source = sources[index];
    signal.throwIfAborted();
    if (!source.geometry) source.geometry = await analyze(source, source.node instanceof HTMLVideoElement ? source.node.currentTime : -1, signal);
    if (videoDuration && source.node instanceof HTMLVideoElement && !source.depthFrames) {
      const video = source.node;
      const time = video.currentTime;
      video.pause();
      const length = Math.min(Number.isFinite(video.duration) ? video.duration : videoDuration, videoDuration);
      const frames = [{ time: 0, geometry: source.geometry }];
      try {
        for (const fraction of [0.33, 0.66, 0.96]) {
          const stamp = Math.max(0, length * fraction);
          await seekVideoFrame(video, stamp, signal);
          frames.push({ time: stamp, geometry: await analyze(source, stamp, signal) });
        }
        source.depthFrames = frames;
        await seekVideoFrame(video, time, signal);
      } finally { video.pause(); }
    }
    progress?.(index + 1, sources.length);
  }
}

function geometryAt(source: Source): Geometry | undefined {
  if (!(source.node instanceof HTMLVideoElement) || !source.depthFrames?.length) return source.geometry;
  const frames = source.depthFrames;
  const time = source.node.currentTime;
  const upper = frames.findIndex(frame => frame.time > time);
  if (upper < 1) return upper === 0 ? frames[0].geometry : frames[frames.length - 1].geometry;
  const a = frames[upper - 1], b = frames[upper];
  const blend = (time - a.time) / (b.time - a.time);
  const values = new Float32Array(a.geometry.values.length);
  for (let i = 0; i < values.length; i++) values[i] = a.geometry.values[i] + (b.geometry.values[i] - a.geometry.values[i]) * blend;
  return { ...a.geometry, values };
}

export function sceneTreatment(source: Source, settings: Settings, input: CanvasImageSource = source.node, resolution = 1600, moment?: HTMLCanvasElement): CanvasImageSource {
  if ((settings.light === "off" || !source.geometry) && !settings.enhance && (settings.look === "original" || !settings.intensity)) return input;
  const video = source.node instanceof HTMLVideoElement;
  const dynamic = video && !moment;
  const key = `${settings.light}:${settings.lightStrength}:${settings.enhance}:${settings.scene}:${settings.sceneStrength}:${settings.lightPosition}:${resolution}:${settings.look}:${settings.intensity}:${Boolean(source.geometry)}:${Boolean(source.matte?.found)}`;
  const stored = moment ? momentCache.get(moment) : source.sceneCache;
  if (!dynamic && stored?.key === key) return stored.canvas;
  const scale = Math.min(1, (video ? Math.min(resolution, 960) : resolution) / Math.max(source.width, source.height));
  const canvas = stored?.canvas || document.createElement("canvas");
  const width = Math.max(1, Math.round(source.width * scale)), height = Math.max(1, Math.round(source.height * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(input, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height), pixels = image.data;
  const geometry = moment ? source.geometry : geometryAt(source);
  const strength = settings.lightStrength / 100;
  const tint = settings.light === "dawn" ? [24, 10, -8] : settings.light === "mist" ? [-4, 12, 16] : settings.light === "nocturne" ? [6, -8, 22] : [1, 1, 1];
  const exposure = geometry ? Math.max(0.88, Math.min(1.22, 0.52 / Math.max(0.15, geometry.luminance))) : 1;
  if (geometry && settings.light !== "off") {
    const field = new Float32Array(geometry.width * geometry.height * 4);
    for (let gy = 1; gy < geometry.height - 1; gy++) for (let gx = 1; gx < geometry.width - 1; gx++) {
      const j = gy * geometry.width + gx, distance = 1 - geometry.values[j];
      const nx = (geometry.values[j - 1] - geometry.values[j + 1]) * 2;
      const ny = (geometry.values[j - geometry.width] - geometry.values[j + geometry.width]) * 2;
      const light = Math.max(-0.3, Math.min(0.4, nx * -0.7 + ny * -0.6));
      const shaft = Math.max(0, 1 - Math.abs(gx / geometry.width - 0.15 - gy / geometry.height * 0.55) * 3);
      const brightness = settings.light === "nocturne" ? 0.72 + (1 - distance) * 0.22 + light : exposure + light + (settings.light === "dawn" ? shaft * distance * 0.22 : 0);
      const fog = settings.light === "mist" ? distance * distance * 0.24 : settings.light === "dawn" ? shaft * distance * 0.1 : 0;
      const p = j * 4;
      field[p] = 1 + (brightness * (1 - fog) - 1) * strength;
      for (let c = 0; c < 3; c++) field[p + 1 + c] = (tint[c] * (0.2 + distance * 0.8) * (1 - fog) + [221, 234, 226][c] * fog) * strength;
    }
    const xs = Int32Array.from({ length: canvas.width }, (_, x) => Math.min(geometry.width - 2, Math.max(1, Math.round(x / canvas.width * (geometry.width - 1)))) * 4);
    for (let y = 0; y < canvas.height; y++) {
      const row = Math.min(geometry.height - 2, Math.max(1, Math.round(y / canvas.height * (geometry.height - 1)))) * geometry.width * 4;
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4, p = row + xs[x];
        pixels[i] = pixels[i] * field[p] + field[p + 1];
        pixels[i + 1] = pixels[i + 1] * field[p] + field[p + 2];
        pixels[i + 2] = pixels[i + 2] * field[p] + field[p + 3];
      }
    }
  }

  if (settings.enhance) {
    const copy = pixels.slice(), amount = settings.enhance / 100 * 0.55;
    for (let y = 1; y < canvas.height - 1; y++) for (let x = 1; x < canvas.width - 1; x++) {
      const i = (y * canvas.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const average = (copy[i - 4 + c] + copy[i + 4 + c] + copy[i - canvas.width * 4 + c] + copy[i + canvas.width * 4 + c]) / 4;
        const edge = copy[i + c] - average;
        if (Math.abs(edge) > 2 && Math.abs(edge) < 45) pixels[i + c] += edge * amount;
      }
    }
  }
  if (dynamic) gradeVideoPixels(pixels, settings.look, settings.intensity);
  else gradePixels(pixels, settings.look, settings.intensity);
  ctx.putImageData(image, 0, 0);
  if (moment) momentCache.set(moment, { key, canvas });
  else source.sceneCache = { key, canvas };
  return canvas;
}
