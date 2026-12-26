import { gradePixels, gradeVideoPixels } from "./color";
import type { Look, Settings } from "./model";
import type { Source } from "./renderer";

export type FilterEffect = { id: string; type: string; enabled: boolean; params: Record<string, number | string> };
export type FilterConfig = { schema: string; engine: string; presetId: string; strength: number; effects: FilterEffect[] };
type Params = FilterEffect["params"];
type Plane = { data: Float32Array; width: number; height: number; channels: number };
type FilterCache = { key: string; canvas: HTMLCanvasElement };
const stills = new WeakMap<Source, FilterCache>();
const moments = new WeakMap<HTMLCanvasElement, FilterCache>();
const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const rgb = (hex: string) => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
const n = (params: Params, name: string) => Number(params[name]);
const s = (params: Params, name: string) => String(params[name]);
const luma = (r: number, g: number, b: number) => r * 0.2126 + g * 0.7152 + b * 0.0722;

export function hasFilter(config?: FilterConfig) {
  return Boolean(config && config.strength > 0 && config.effects.some(effect => effect.enabled));
}

function smallPlane(pixels: Uint8ClampedArray, width: number, height: number, channels: number, value: (r: number, g: number, b: number, alpha: number, channel: number) => number, maxEdge = 320): Plane {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  const data = new Float32Array(w * h * channels);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (Math.min(height - 1, Math.floor((y + 0.5) * height / h)) * width + Math.min(width - 1, Math.floor((x + 0.5) * width / w))) * 4;
    for (let c = 0; c < channels; c++) data[(y * w + x) * channels + c] = value(pixels[p] / 255, pixels[p + 1] / 255, pixels[p + 2] / 255, pixels[p + 3] / 255, c);
  }
  return { data, width: w, height: h, channels };
}

/** Separable box passes approximate a Gaussian without Canvas.filter, which
 * is unavailable in some Safari versions. Work stays bounded at 320px. */
function blur(plane: Plane, radius: number): Plane {
  if (radius < 0.5) return plane;
  const { width: w, height: h, channels: ch } = plane;
  const r = Math.max(1, Math.round(radius / 2));
  let input = plane.data.slice();
  const scratch = new Float32Array(input.length), output = new Float32Array(input.length), divisor = r * 2 + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) for (let c = 0; c < ch; c++) {
      const row = y * w * ch; let sum = 0;
      for (let x = -r; x <= r; x++) sum += input[row + clamp(x, 0, w - 1) * ch + c];
      for (let x = 0; x < w; x++) { scratch[row + x * ch + c] = sum / divisor; sum += input[row + clamp(x + r + 1, 0, w - 1) * ch + c] - input[row + clamp(x - r, 0, w - 1) * ch + c]; }
    }
    for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += scratch[(clamp(y, 0, h - 1) * w + x) * ch + c];
      for (let y = 0; y < h; y++) { output[(y * w + x) * ch + c] = sum / divisor; sum += scratch[(clamp(y + r + 1, 0, h - 1) * w + x) * ch + c] - scratch[(clamp(y - r, 0, h - 1) * w + x) * ch + c]; }
    }
    input = output.slice();
  }
  return { ...plane, data: input };
}

function sample(plane: Plane, x: number, y: number, channel = 0) {
  const { width: w, height: h, channels: ch, data } = plane;
  const px = clamp(x, 0, w - 1), py = clamp(y, 0, h - 1);
  const x0 = Math.floor(px), y0 = Math.floor(py), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = px - x0, fy = py - y0;
  const a = data[(y0 * w + x0) * ch + channel] * (1 - fx) + data[(y0 * w + x1) * ch + channel] * fx;
  const b = data[(y1 * w + x0) * ch + channel] * (1 - fx) + data[(y1 * w + x1) * ch + channel] * fx;
  return a * (1 - fy) + b * fy;
}

function composite(pixels: Uint8ClampedArray, width: number, height: number, plane: Plane, color: number[], amount: number, mode: "screen" | "multiply", sourceColor = false) {
  const xs = Float32Array.from({ length: width }, (_, x) => (x + 0.5) / width * plane.width - 0.5);
  for (let y = 0; y < height; y++) {
    const sy = (y + 0.5) / height * plane.height - 0.5;
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      if (!pixels[p + 3]) continue;
      for (let c = 0; c < 3; c++) {
        const field = sample(plane, xs[x], sy, sourceColor ? c : 0);
        const emission = clamp(field * (sourceColor ? 1 : color[c]) * amount);
        pixels[p + c] = mode === "screen" ? 255 - (255 - pixels[p + c]) * (1 - emission) : pixels[p + c] * (1 - emission);
      }
    }
  }
}

function tone(pixels: Uint8ClampedArray, params: Params) {
  const exposure = 2 ** n(params, "exposure"), contrast = 1 + n(params, "contrast") / 100;
  const shadows = n(params, "shadows") / 100, highlights = n(params, "highlights") / 100;
  const warmth = n(params, "warmth") / 100, tint = n(params, "tint") / 100;
  const saturation = 1 + n(params, "saturation") / 100, fade = n(params, "fade") / 100;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const lum = luma(pixels[i], pixels[i + 1], pixels[i + 2]) / 255;
    const lift = shadows * 0.45 * (1 - lum) ** 2 + highlights * 0.5 * lum ** 3;
    for (let c = 0; c < 3; c++) {
      const tintValue = c === 0 ? warmth * 0.2 + tint * 0.1 : c === 1 ? -tint * 0.14 : -warmth * 0.2 + tint * 0.08;
      let value = ((pixels[i + c] / 255 * exposure - 0.5) * contrast + 0.5 + lift + tintValue);
      value = lum + (value - lum) * saturation;
      pixels[i + c] = 255 * (value * (1 - fade * 0.75) + fade * 0.2);
    }
  }
}

function glow(pixels: Uint8ClampedArray, width: number, height: number, params: Params, type: string) {
  const threshold = n(params, "threshold") / 100, tint = rgb(s(params, "color"));
  const colored = type === "bloom", dark = type === "darkbloom";
  const field = smallPlane(pixels, width, height, colored ? 3 : 1, (r, g, b, alpha, channel) => {
    const lum = luma(r, g, b), weight = dark ? clamp((threshold - lum) / Math.max(0.05, threshold)) : clamp((lum - threshold) / (1 - threshold));
    const soft = weight * weight * (3 - 2 * weight) * alpha;
    return colored ? soft * ([r, g, b][channel] * (1 - n(params, "tint") / 100) + tint[channel] * n(params, "tint") / 100) : soft;
  });
  const radius = n(params, "radius") / 1080 * Math.max(field.width, field.height);
  const spread = blur(field, radius);
  if (type === "halation") {
    const near = blur(field, radius * 0.2);
    for (let i = 0; i < spread.data.length; i++) spread.data[i] = Math.max(0, spread.data[i] - near.data[i]) * 4.5;
  }
  const color = dark ? tint.map(value => 1 - value) : tint;
  composite(pixels, width, height, spread, color, n(params, "amount") / 100 * (dark ? 1.6 : type === "halation" ? 2 : 1.8), dark ? "multiply" : "screen", colored);
}

function softLight(base: number, blend: number) {
  if (blend <= 0.5) return base - (1 - 2 * blend) * base * (1 - base);
  const d = base <= 0.25 ? ((16 * base - 12) * base + 4) * base : Math.sqrt(base);
  return base + (2 * blend - 1) * (d - base);
}

function diffusion(pixels: Uint8ClampedArray, width: number, height: number, params: Params) {
  const field = smallPlane(pixels, width, height, 4, (r, g, b, alpha, channel) => channel === 3 ? alpha : [r, g, b][channel] * alpha);
  const spread = blur(field, n(params, "radius") / 1080 * Math.max(field.width, field.height));
  const amount = n(params, "amount") / 100;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    if (!pixels[p + 3]) continue;
    const sx = (x + 0.5) / width * spread.width - 0.5, sy = (y + 0.5) / height * spread.height - 0.5;
    const alpha = sample(spread, sx, sy, 3);
    for (let c = 0; c < 3; c++) {
      const base = pixels[p + c] / 255, blurred = alpha > 0.001 ? sample(spread, sx, sy, c) / alpha : base;
      const mixed = (1 - (1 - base) * (1 - blurred)) * 0.55 + softLight(base, blurred) * 0.45;
      pixels[p + c] += (mixed * 255 - pixels[p + c]) * amount;
    }
  }
}

function streak(pixels: Uint8ClampedArray, width: number, height: number, params: Params) {
  const threshold = n(params, "threshold") / 100;
  const mask = smallPlane(pixels, width, height, 1, (r, g, b, alpha) => clamp((luma(r, g, b) - threshold) / (1 - threshold)) ** 2 * alpha, 256);
  // A sky or bright wall is not a point light. Remove the broad luminance
  // field before stretching highlights so it cannot veil the entire image.
  const broad = blur(mask, Math.max(mask.width, mask.height) / 28);
  for (let i = 0; i < mask.data.length; i++) mask.data[i] = Math.max(0, mask.data[i] - broad.data[i] - 0.025);
  const data = new Float32Array(mask.data.length);
  const angle = n(params, "angle") * Math.PI / 180, distance = n(params, "length") / 100 * Math.max(mask.width, mask.height) * 0.4;
  const taps = Array.from({ length: 31 }, (_, index) => {
    const offset = (index - 15) / 15;
    return { x: Math.cos(angle) * distance * offset, y: Math.sin(angle) * distance * offset, weight: Math.exp(-Math.abs(offset) * 3) };
  });
  for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
    let sum = 0, weights = 0;
    for (const tap of taps) {
      const sx = x + tap.x, sy = y + tap.y;
      if (sx >= 0 && sy >= 0 && sx < mask.width && sy < mask.height) sum += sample(mask, sx, sy) * tap.weight;
      weights += tap.weight;
    }
    data[y * mask.width + x] = sum / weights;
  }
  composite(pixels, width, height, blur({ ...mask, data }, 1), rgb(s(params, "color")), n(params, "amount") / 100 * 4, "screen");
}

function chromatic(pixels: Uint8ClampedArray, width: number, height: number, params: Params) {
  const source = pixels.slice(), amount = n(params, "amount") / 100;
  const distance = n(params, "spread") / 1080 * Math.max(width, height) * amount;
  const angle = n(params, "angle") * Math.PI / 180, radial = n(params, "radial") / 100;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    if (!source[p + 3]) continue;
    const edge = clamp(Math.hypot(x / width - 0.5, y / height - 0.5) * 1.5), offset = distance * (1 - radial + radial * edge);
    for (const c of [0, 2]) {
      const direction = c ? -1 : 1;
      const sx = clamp(Math.round(x + Math.cos(angle) * offset * direction), 0, width - 1), sy = clamp(Math.round(y + Math.sin(angle) * offset * direction), 0, height - 1);
      const q = (sy * width + sx) * 4;
      // Keep transparent PNG borders clean; never pull invisible RGB into a cutout.
      pixels[p + c] = source[q + 3] ? source[q + c] : source[p + c];
    }
  }
}

function gradientMap(pixels: Uint8ClampedArray, params: Params) {
  const colors = ["shadows", "midtones", "highlights"].map(key => rgb(s(params, key))), amount = n(params, "amount") / 100;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const lum = luma(pixels[i], pixels[i + 1], pixels[i + 2]) / 255, part = lum < 0.5 ? 0 : 1, t = (lum - part * 0.5) * 2;
    for (let c = 0; c < 3; c++) pixels[i + c] += ((colors[part][c] * (1 - t) + colors[part + 1][c] * t) * 255 - pixels[i + c]) * amount;
  }
}

function colorField(pixels: Uint8ClampedArray, width: number, height: number, params: Params) {
  const colors = ["topLeft", "topRight", "bottomLeft", "bottomRight"].map(key => rgb(s(params, key))), amount = n(params, "amount") / 100;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4, fx = x / Math.max(1, width - 1), fy = y / Math.max(1, height - 1);
    if (!pixels[p + 3]) continue;
    for (let c = 0; c < 3; c++) {
      const color = (colors[0][c] * (1 - fx) + colors[1][c] * fx) * (1 - fy) + (colors[2][c] * (1 - fx) + colors[3][c] * fx) * fy;
      const base = pixels[p + c] / 255, mode = s(params, "mode");
      const result = mode === "screen" ? 1 - (1 - base) * (1 - color) : mode === "overlay" ? base < 0.5 ? 2 * base * color : 1 - 2 * (1 - base) * (1 - color) : softLight(base, color);
      pixels[p + c] += (result * 255 - pixels[p + c]) * amount;
    }
  }
}

function grain(pixels: Uint8ClampedArray, width: number, height: number, params: Params, time: number) {
  const step = Math.max(width, height) / 1080 * n(params, "size"), amplitude = n(params, "amount") * 0.8 * Math.sqrt(Math.min(1, step));
  const stamp = Math.floor(time * 24) * 104729;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    if (!pixels[p + 3]) continue;
    let seed = (Math.floor(x / Math.max(1, step)) * 374761393 + Math.floor(y / Math.max(1, step)) * 668265263 + stamp) | 0;
    seed = Math.imul(seed ^ (seed >>> 13), 1274126177); seed ^= seed >>> 16;
    const lum = luma(pixels[p], pixels[p + 1], pixels[p + 2]) / 255;
    const noise = ((seed >>> 0) / 4294967295 - 0.5) * amplitude * (0.4 + Math.sin(lum * Math.PI) * 0.6);
    for (let c = 0; c < 3; c++) pixels[p + c] += noise;
  }
}

function vignette(pixels: Uint8ClampedArray, width: number, height: number, params: Params) {
  const amount = n(params, "amount") / 100, roundness = n(params, "roundness") / 100;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    if (!pixels[p + 3]) continue;
    const dx = (x / width - 0.5) * 2, dy = (y / height - 0.5) * 2;
    const distance = Math.sqrt(dx * dx + dy * dy * (0.55 + roundness * 0.8));
    const weight = clamp((distance - 0.35) / 1.05) ** 2 * amount;
    for (let c = 0; c < 3; c++) pixels[p + c] *= 1 - weight;
  }
}

function glints(pixels: Uint8ClampedArray, width: number, height: number, params: Params) {
  const mask = smallPlane(pixels, width, height, 1, (r, g, b, a) => luma(r, g, b) * a, 240);
  const threshold = n(params, "threshold") / 100, candidates: { x: number; y: number; value: number }[] = [];
  for (let y = 2; y < mask.height - 2; y++) for (let x = 2; x < mask.width - 2; x++) {
    const p = y * mask.width + x, value = mask.data[p];
    const neighbor = (mask.data[p - 2] + mask.data[p + 2] + mask.data[p - mask.width * 2] + mask.data[p + mask.width * 2]) / 4;
    if (value >= threshold && value - neighbor > 0.045) candidates.push({ x, y, value: value - neighbor });
  }
  candidates.sort((a, b) => b.value - a.value);
  const points: typeof candidates = [], separation = Math.max(mask.width, mask.height) / 13;
  for (const point of candidates) {
    if (points.every(p => Math.hypot(p.x - point.x, p.y - point.y) > separation)) points.push(point);
    if (points.length >= n(params, "count")) break;
  }
  const radius = n(params, "size") / 1080 * Math.max(width, height), angle = n(params, "angle") * Math.PI / 180, amount = n(params, "amount") / 100;
  for (const point of points) {
    const cx = (point.x + 0.5) / mask.width * width, cy = (point.y + 0.5) / mask.height * height;
    for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(height, cy + radius); y++) for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(width, cx + radius); x++) {
      const p = (y * width + x) * 4;
      if (!pixels[p + 3]) continue;
      const dx = x - cx, dy = y - cy, rx = dx * Math.cos(angle) + dy * Math.sin(angle), ry = -dx * Math.sin(angle) + dy * Math.cos(angle);
      const ray = Math.exp(-Math.abs(ry) / Math.max(0.7, radius * 0.025)) * clamp(1 - Math.abs(rx) / radius) ** 2 + Math.exp(-Math.abs(rx) / Math.max(0.7, radius * 0.025)) * clamp(1 - Math.abs(ry) / radius) ** 2;
      const opacity = clamp(ray * amount * (0.4 + point.value * 2));
      for (let c = 0; c < 3; c++) pixels[p + c] = 255 - (255 - pixels[p + c]) * (1 - opacity);
    }
  }
}

function channels(pixels: Uint8ClampedArray, params: Params) {
  const keys = { red: 0, green: 1, blue: 2 }, amount = n(params, "amount") / 100;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const source = [pixels[i], pixels[i + 1], pixels[i + 2]], lum = luma(...source as [number, number, number]);
    for (const [channel, key] of ["red", "green", "blue"].entries()) {
      const from = s(params, key), value = from === "luma" ? lum : source[keys[from]];
      pixels[i + channel] += (value - pixels[i + channel]) * amount;
    }
  }
}

/** Ordered, destructive pixel pipeline. It preserves the original alpha and
 * has an exact bypass; optical passes never paint outside a media layer. */
export function applyFilterPixels(pixels: Uint8ClampedArray, width: number, height: number, config: FilterConfig, time = 0, video = false) {
  if (!hasFilter(config)) return;
  const original = pixels.slice();
  for (const effect of config.effects) {
    if (!effect.enabled) continue;
    const p = effect.params;
    switch (effect.type) {
      case "tone": tone(pixels, p); break;
      case "grade": (video ? gradeVideoPixels : gradePixels)(pixels, s(p, "look") as Look, n(p, "amount")); break;
      case "bloom": case "halation": case "darkbloom": glow(pixels, width, height, p, effect.type); break;
      case "diffusion": diffusion(pixels, width, height, p); break;
      case "streak": streak(pixels, width, height, p); break;
      case "chromatic": chromatic(pixels, width, height, p); break;
      case "gradientmap": gradientMap(pixels, p); break;
      case "colorfield": colorField(pixels, width, height, p); break;
      case "grain": grain(pixels, width, height, p, time); break;
      case "vignette": vignette(pixels, width, height, p); break;
      case "glints": glints(pixels, width, height, p); break;
      case "channels": channels(pixels, p); break;
    }
  }
  const strength = clamp(config.strength / 100);
  for (let i = 0; i < pixels.length; i += 4) {
    for (let c = 0; c < 3; c++) pixels[i + c] = original[i + 3] ? original[i + c] + (pixels[i + c] - original[i + c]) * strength : original[i + c];
    pixels[i + 3] = original[i + 3];
  }
}

export function filterTreatment(source: Source, input: CanvasImageSource, settings: Settings, resolution: number, moment?: HTMLCanvasElement): CanvasImageSource {
  if (!hasFilter(settings.filters)) return input;
  const dynamic = source.node instanceof HTMLVideoElement && !moment;
  const key = JSON.stringify([settings.filters, resolution, settings.look, settings.intensity, settings.light, settings.lightStrength, settings.enhance, settings.scene, settings.sceneStrength, settings.lightPosition, Boolean(source.geometry), Boolean(source.matte?.found)]);
  const stored = moment ? moments.get(moment) : stills.get(source);
  if (!dynamic && stored?.key === key) return stored.canvas;
  const canvas = stored?.canvas || document.createElement("canvas"), scale = Math.min(1, resolution / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale)), height = Math.max(1, Math.round(source.height * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.clearRect(0, 0, width, height); ctx.drawImage(input, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  applyFilterPixels(image.data, width, height, settings.filters, dynamic ? (source.node as HTMLVideoElement).currentTime : 0, dynamic);
  ctx.putImageData(image, 0, 0);
  if (moment) moments.set(moment, { key, canvas }); else stills.set(source, { key, canvas });
  return canvas;
}

export function releaseFilter(source: Source) {
  const cached = stills.get(source); if (cached) cached.canvas.width = cached.canvas.height = 0;
  stills.delete(source);
  for (const moment of source.storyFrames || []) { const cache = moments.get(moment); if (cache) cache.canvas.width = cache.canvas.height = 0; moments.delete(moment); }
}
