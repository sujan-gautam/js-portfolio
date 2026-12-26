import type { MediaCrop, MediaItem, Settings } from "./model";

export type Point = { x: number; y: number };
type Shape = "rect" | "circle" | "rounded" | "heart";
type Matrix = [number, number, number, number, number, number];
export type MediaFrame = {
  id: string; itemId: string; key: string; kind: "photo" | "cutout"; shape: Shape;
  x: number; y: number; width: number; height: number; sourceWidth: number; sourceHeight: number;
  matrix: Matrix; crop: MediaCrop;
};
type Asset = { item: MediaItem; width: number; height: number; geometry?: { focusX: number; focusY: number } };
const frames = new WeakMap<HTMLCanvasElement, MediaFrame[]>();
const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));

export function normalizeCrop(crop: MediaCrop): MediaCrop {
  return { fit: crop.fit === "contain" ? "contain" : "cover", zoom: clamp(Number.isFinite(crop.zoom) ? crop.zoom : 1, 1, 5), x: clamp(Number.isFinite(crop.x) ? crop.x : 50), y: clamp(Number.isFinite(crop.y) ? crop.y : 50) };
}

export function setMediaCrop(item: MediaItem, key: string, crop: MediaCrop, repeated: boolean): MediaItem {
  const value = normalizeCrop(crop);
  if (repeated) return { ...item, frameCrops: { ...item.frameCrops, [key]: value } };
  const remaining = { ...item.frameCrops }; delete remaining[key];
  return { ...item, ...value, manualCrop: true, frameCrops: Object.keys(remaining).length ? remaining : undefined };
}

export function resolveCrop(item: MediaItem, key: string, kind: MediaFrame["kind"], autoFrame: boolean, geometry?: { focusX: number; focusY: number }): MediaCrop {
  if (item.frameCrops?.[key]) return normalizeCrop(item.frameCrops[key]);
  const manual = item.manualCrop || item.zoom !== 1 || item.x !== 50 || item.y !== 50 || item.fit !== "cover";
  if (kind === "cutout" && !manual) return { fit: "contain", zoom: 1, x: 50, y: 100 };
  return normalizeCrop({ fit: item.fit, zoom: item.zoom, x: autoFrame && geometry && !manual ? geometry.focusX * 100 : item.x, y: autoFrame && geometry && !manual ? geometry.focusY * 100 : item.y });
}

export function cropPlacement(sw: number, sh: number, width: number, height: number, crop: MediaCrop) {
  const scale = (crop.fit === "cover" ? Math.max(width / sw, height / sh) : Math.min(width / sw, height / sh)) * crop.zoom;
  const drawnWidth = sw * scale, drawnHeight = sh * scale;
  return { x: (width - drawnWidth) * crop.x / 100, y: (height - drawnHeight) * crop.y / 100, width: drawnWidth, height: drawnHeight };
}

export function panCrop(crop: MediaCrop, frame: Pick<MediaFrame, "width" | "height" | "sourceWidth" | "sourceHeight">, delta: Point): MediaCrop {
  const drawn = cropPlacement(frame.sourceWidth, frame.sourceHeight, frame.width, frame.height, crop);
  const dx = frame.width - drawn.width, dy = frame.height - drawn.height;
  return normalizeCrop({ ...crop, x: Math.abs(dx) > 0.01 ? crop.x + delta.x / dx * 100 : crop.x, y: Math.abs(dy) > 0.01 ? crop.y + delta.y / dy * 100 : crop.y });
}

export function zoomCrop(crop: MediaCrop, frame: Pick<MediaFrame, "width" | "height" | "sourceWidth" | "sourceHeight">, zoom: number, anchor: Point): MediaCrop {
  const old = cropPlacement(frame.sourceWidth, frame.sourceHeight, frame.width, frame.height, crop);
  const next = normalizeCrop({ ...crop, zoom }), drawn = cropPlacement(frame.sourceWidth, frame.sourceHeight, frame.width, frame.height, next);
  const x = anchor.x - (anchor.x - old.x) / old.width * drawn.width, y = anchor.y - (anchor.y - old.y) / old.height * drawn.height;
  return normalizeCrop({ ...next, x: Math.abs(frame.width - drawn.width) > 0.01 ? x / (frame.width - drawn.width) * 100 : crop.x, y: Math.abs(frame.height - drawn.height) > 0.01 ? y / (frame.height - drawn.height) * 100 : crop.y });
}

export function framePoint(frame: MediaFrame, point: Point): Point {
  const [a, b, c, d, e, f] = frame.matrix, determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-9) return { x: Infinity, y: Infinity };
  const x = point.x - e, y = point.y - f;
  return { x: (d * x - c * y) / determinant - frame.x, y: (-b * x + a * y) / determinant - frame.y };
}

function inside(frame: MediaFrame, point: Point) {
  const { x, y } = point, w = frame.width, h = frame.height;
  if (x < 0 || y < 0 || x > w || y > h) return false;
  if (frame.shape === "circle") return ((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2 <= 1;
  if (frame.shape === "rounded") {
    const radius = Math.min(16, w / 2, h / 2), cx = clamp(x, radius, w - radius), cy = clamp(y, radius, h - radius);
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
  }
  if (frame.shape === "heart") {
    // Polygon sampled from the same two Bézier curves used by the renderer.
    const polygon: Point[] = [], curves = [[[.5,.22],[.1,-.1],[-.15,.35],[.5,1]],[[.5,1],[1.15,.35],[.9,-.1],[.5,.22]]];
    for (const curve of curves) for (let i = 0; i <= 24; i++) {
      const t = i / 24, u = 1 - t;
      polygon.push({ x: (u ** 3 * curve[0][0] + 3 * u * u * t * curve[1][0] + 3 * u * t * t * curve[2][0] + t ** 3 * curve[3][0]) * w, y: (u ** 3 * curve[0][1] + 3 * u * u * t * curve[1][1] + 3 * u * t * t * curve[2][1] + t ** 3 * curve[3][1]) * h });
    }
    let hit = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i], b = polygon[j];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) hit = !hit;
    }
    return hit;
  }
  return true;
}

export function mediaFrames(canvas: HTMLCanvasElement) { return frames.get(canvas) || []; }
export function hitMediaFrame(canvas: HTMLCanvasElement, point: Point) {
  const list = mediaFrames(canvas);
  for (let i = list.length - 1; i >= 0; i--) if (inside(list[i], framePoint(list[i], point))) return list[i];
  return undefined;
}

export class CropTracker {
  readonly list: MediaFrame[] = [];
  private count = new Map<string, number>();
  constructor(private canvas: HTMLCanvasElement, private settings: Settings) {}
  next(source: Asset, kind: MediaFrame["kind"] = "photo") {
    const occurrence = this.count.get(source.item.id) || 0;
    this.count.set(source.item.id, occurrence + 1);
    const key = `${this.settings.composition}:${occurrence}`;
    return { id: `${source.item.id}:${key}`, itemId: source.item.id, key, kind, crop: resolveCrop(source.item, key, kind, this.settings.autoFrame, source.geometry) };
  }
  add(ctx: CanvasRenderingContext2D, prepared: ReturnType<CropTracker["next"]>, sourceWidth: number, sourceHeight: number, x: number, y: number, width: number, height: number, shape: Shape = "rect") {
    const m = ctx.getTransform();
    this.list.push({ ...prepared, sourceWidth, sourceHeight, x, y, width, height, shape, matrix: [m.a, m.b, m.c, m.d, m.e, m.f] });
  }
  finish(ctx: CanvasRenderingContext2D, selection?: string) {
    frames.set(this.canvas, this.list);
    const frame = selection && this.list.find(frame => frame.id === selection || frame.itemId === selection);
    if (!frame) return;
    ctx.save(); ctx.setTransform(...frame.matrix); ctx.strokeStyle = "#f7f7fa"; ctx.lineWidth = 3; ctx.setLineDash([10, 6]);
    if (frame.shape === "circle") { ctx.beginPath(); ctx.ellipse(frame.x + frame.width / 2, frame.y + frame.height / 2, frame.width / 2, frame.height / 2, 0, 0, Math.PI * 2); ctx.stroke(); }
    else ctx.strokeRect(frame.x + 1, frame.y + 1, frame.width - 2, frame.height - 2);
    ctx.restore();
  }
}
