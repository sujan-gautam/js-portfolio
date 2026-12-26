import { drawUserText, drawLightWash } from "./typography";
import { gradePixels } from "./color";
import { detectSubject } from "./subject";
import { portraitTreatment, type PortraitSource } from "./lighting";
import { sceneTreatment, type SceneSource } from "./scene";
import { drawComposition } from "./composition";
import { filterTreatment, releaseFilter } from "./filters";
import { formats, layoutCells, type MediaItem, type Settings } from "./model";
import { CropTracker, cropPlacement } from "./crop";

export type Source = PortraitSource & SceneSource & { item: MediaItem; maskTime?: number; proxyUrl?: string };
export async function prepareSubjects(sources: Source[], signal: AbortSignal, forceVideoFrame = false) {
  for (const source of sources) {
    signal.throwIfAborted();
    if (source.disposed) throw new DOMException("Cancelled", "AbortError");
    const time = source.node instanceof HTMLVideoElement ? source.node.currentTime : -1;
    if (source.matte && (time === -1 || (!forceVideoFrame && Math.abs(time - source.maskTime) < 0.1))) continue;
    const matte = await detectSubject(source.node, signal);
    if (source.disposed) { matte.canvas.width = 0; throw new DOMException("Cancelled", "AbortError"); }
    source.matte = matte;
    source.maskTime = time;
  }
}
export function releaseSources(sources: Source[]) {
  for (const source of sources) {
    source.disposed = true;
    releaseFilter(source);
    const { node } = source;
    if (source.proxyUrl) URL.revokeObjectURL(source.proxyUrl);
    if (source.matte) source.matte.canvas.width = source.matte.canvas.height = 0;
    if (source.treatment) source.treatment.canvas.width = source.treatment.canvas.height = 0;
    if (source.sceneCache) source.sceneCache.canvas.width = source.sceneCache.canvas.height = 0;
    source.storyFrames?.forEach(canvas => { canvas.width = canvas.height = 0; });
    if (node instanceof HTMLVideoElement) { node.pause(); node.removeAttribute("src"); node.load(); }
    else node.src = "";
  }
}
export async function loadSources(items: MediaItem[], externalSignal: AbortSignal): Promise<Source[]> {
  const controller = new AbortController();
  const signal = controller.signal;
  const abortPage = () => controller.abort();
  externalSignal.addEventListener("abort", abortPage, { once: true });
  if (externalSignal.aborted) controller.abort();
  const ready: Source[] = [];
  const densePage = items.length > 4;
  try {
    const load = (item: MediaItem) => new Promise<Source>((resolve, reject) => {
      const node = item.kind === "video" ? document.createElement("video") : new Image();
      let settled = false;
      let proxyUrl: string | undefined;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        node.onerror = null;
        if (error) {
          if (proxyUrl) URL.revokeObjectURL(proxyUrl);
          if (node instanceof HTMLVideoElement) { node.pause(); node.removeAttribute("src"); node.load(); }
          else node.src = "";
          reject(error);
          return;
        }
        const width = node instanceof HTMLVideoElement ? node.videoWidth : node.naturalWidth;
        const height = node instanceof HTMLVideoElement ? node.videoHeight : node.naturalHeight;
        const source = { item, node, width, height, proxyUrl };
        ready.push(source);
        resolve(source);
      };
      const abort = () => finish(new DOMException("Cancelled", "AbortError"));
      const timer = window.setTimeout(() => finish(new Error(`Couldn’t open ${item.file.name}. Try a JPEG, PNG, MP4, or WebM file.`)), 20000);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) { abort(); return; }
      node.onerror = () => finish(new Error(`This browser can’t read ${item.file.name}. Try converting it to JPEG or MP4.`));
      if (node instanceof HTMLVideoElement) {
        node.muted = true;
        node.loop = true;
        node.playsInline = true;
        node.preload = "auto";
        node.addEventListener("loadeddata", () => finish(), { once: true });
      } else node.onload = async () => {
        if (!densePage || proxyUrl || Math.max(node.naturalWidth, node.naturalHeight) <= 1600) { finish(); return; }
        try {
          const canvas = document.createElement("canvas"), scale = 1600 / Math.max(node.naturalWidth, node.naturalHeight);
          canvas.width = Math.round(node.naturalWidth * scale); canvas.height = Math.round(node.naturalHeight * scale);
          canvas.getContext("2d")!.drawImage(node, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise<Blob>((done, fail) => canvas.toBlob(value => value ? done(value) : fail(new Error("Couldn’t prepare this photo.")), "image/png"));
          if (settled || signal.aborted) return;
          proxyUrl = URL.createObjectURL(blob); node.src = proxyUrl;
        } catch (error) { finish(error instanceof Error ? error : new Error("Couldn’t prepare this photo.")); }
      };
      node.src = item.url;
    });
    // Larger mosaics decode one photo at a time and retain tile-sized proxies.
    if (densePage) { for (const item of items) { signal.throwIfAborted(); await load(item); } return ready; }
    return await Promise.all(items.map(load));
  } catch (error) {
    controller.abort();
    releaseSources(ready);
    throw error;
  } finally {
    externalSignal.removeEventListener("abort", abortPage);
  }
}

export function applyLook(ctx: CanvasRenderingContext2D, settings: Pick<Settings, "look" | "intensity">) {
  if (settings.look === "original" || !settings.intensity) return;
  const pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  gradePixels(pixels.data, settings.look, settings.intensity);
  ctx.putImageData(pixels, 0, 0);
}

const grain = document.createElement("canvas");
grain.width = grain.height = 80;
const grainCtx = grain.getContext("2d")!;
const grainPixels = grainCtx.createImageData(80, 80);
for (let i = 0; i < grainPixels.data.length; i += 4) {
  const value = (i * 73 + (i >> 4) * 19) % 256;
  grainPixels.data.set([value, value, value, 32], i);
}
grainCtx.putImageData(grainPixels, 0, 0);

export function drawPage(canvas: HTMLCanvasElement, sources: Source[], settings: Settings, selectedId?: string) {
  if (sources.some(source => source.disposed)) return;
  const ctx = canvas.getContext("2d")!;
  const format = formats[settings.format];
  const scale = canvas.width / format.width;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = settings.background;
  ctx.fillRect(0, 0, format.width, format.height);
  const cells = layoutCells(sources.length, format.width, format.height, settings.layout, settings.spacing);
  const resolution = canvas.width < 1080 ? canvas.width * 2 : settings.resolution === "large" ? 3840 : 1600;
  const frameVisuals = new Map<Source, Map<HTMLCanvasElement | undefined, CanvasImageSource>>();
  const crops = new CropTracker(canvas, settings);
  const visual = (source: Source, moment?: HTMLCanvasElement) => {
    let visuals = frameVisuals.get(source);
    if (!visuals) { visuals = new Map(); frameVisuals.set(source, visuals); }
    if (!visuals.has(moment)) {
      const scene = sceneTreatment(source, settings, moment || portraitTreatment(source, settings.scene, settings.sceneStrength, settings.lightPosition, resolution), resolution, moment);
      const filterResolution = canvas.width >= 1080 ? Math.max(canvas.width, canvas.height) : source.node instanceof HTMLVideoElement ? Math.min(resolution, 640) : resolution;
      visuals.set(moment, filterTreatment(source, scene, settings, filterResolution, moment));
    }
    return visuals.get(moment)!;
  };
  if (settings.composition !== "clean") drawComposition(ctx, sources, settings, visual, crops);
  else sources.forEach((source, i) => {
    const cell = cells[i];
    const border = cell.paper ? 18 : 0;
    ctx.save();
    ctx.translate(cell.x + cell.width / 2, cell.y + cell.height / 2);
    ctx.rotate(cell.rotation);
    ctx.translate(-cell.width / 2, -cell.height / 2);
    if (cell.paper) {
      ctx.shadowColor = "#00000035"; ctx.shadowBlur = 28; ctx.shadowOffsetY = 10;
      ctx.fillStyle = "#fffdf6"; ctx.fillRect(0, 0, cell.width, cell.height);
      ctx.shadowColor = "transparent";
    }
    const w = cell.width - border * 2;
    const h = cell.height - border * (cell.paper ? 3.5 : 2);
    ctx.beginPath(); ctx.rect(border, border, w, h); ctx.clip();
    const frame = crops.next(source), placement = cropPlacement(source.width, source.height, w, h, frame.crop);
    ctx.drawImage(visual(source), border + placement.x, border + placement.y, placement.width, placement.height);
    crops.add(ctx, frame, source.width, source.height, border, border, w, h);
    ctx.restore();
  });
  ctx.resetTransform();
  if (settings.grain) { ctx.fillStyle = ctx.createPattern(grain, "repeat")!; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  if (settings.vignette) {
    const gradient = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.width * 0.2, canvas.width / 2, canvas.height / 2, canvas.height * 0.75);
    gradient.addColorStop(0, "transparent"); gradient.addColorStop(1, "#00000085");
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawLightWash(ctx, settings, format.width, format.height);
  drawUserText(ctx, settings, format.width, format.height);
  crops.finish(ctx, selectedId);
  ctx.resetTransform();
}
