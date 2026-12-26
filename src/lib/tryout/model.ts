import { compositionCapacity } from "../../../shared/tryout/presets.js";
import { createFilter } from "../../../shared/tryout/filters.js";
import type { FilterConfig } from "./filters";
export { usesSubjectCutout } from "../../../shared/tryout/presets.js";
export type Format = "post" | "story" | "square";
export type Layout = "grid" | "feature" | "stack" | "solo";
export type Look = "original" | "porcelain" | "umber" | "juniper" | "bluehour" | "rose" | "carbon";
export type Scene = "none" | "window" | "halo" | "prism" | "spotlight" | "paper";
export type Composition = "clean" | "journal" | "botanical" | "postcards" | "orbit" | "panorama" | "rosereel" | "cutframe" | "linen" | "midnight" | "vellum" | "gallery" | "papertrail" | "petals" | "heart" | "citysnaps" | "autumncamera" | "silvercamera" | "windows" | "desk" | "editorial" | "cafenotes" | "aurora" | "booth";
export type SceneLight = "off" | "softbox" | "dawn" | "mist" | "nocturne";
export type MediaCrop = { fit: "cover" | "contain"; zoom: number; x: number; y: number };
export type MediaItem = {
  id: string;
  file: File;
  url: string;
  kind: "image" | "video";
  fit: "cover" | "contain";
  zoom: number;
  x: number;
  y: number;
  manualCrop?: boolean;
  frameCrops?: Record<string, MediaCrop>;
};
export type Settings = {
  filters: FilterConfig;
  format: Format;
  layout: Layout;
  look: Look;
  intensity: number;
  background: string;
  spacing: number;
  grain: boolean;
  vignette: boolean;
  text: string;
  textPosition: "top" | "center" | "bottom";
  textBackdrop: boolean;
  subtitle: string;
  textFont: "modern" | "serif" | "hand";
  textStyle: "plain" | "mixed" | "arc" | "note";
  textSize: number;
  textColor: string;
  textAlign: "left" | "center" | "right";
  gradient: "none" | "amber" | "peach" | "aurora" | "blue";
  glowStrength: number;
  duration: number;
  audio: boolean;
  scene: Scene;
  sceneStrength: number;
  lightPosition: number;
  composition: Composition;
  light: SceneLight;
  lightStrength: number;
  enhance: number;
  autoFrame: boolean;
  resolution: "standard" | "large";
};
export const initialSettings: Settings = {
  filters: createFilter(),
  format: "post", layout: "grid", look: "original", intensity: 75,
  background: "#f2eee7", spacing: 22, grain: false, vignette: false,
  textBackdrop: true, subtitle: "", textFont: "modern", textStyle: "plain", textSize: 56, textColor: "#fff9ee", textAlign: "center", gradient: "none", glowStrength: 0,
  text: "", textPosition: "bottom", duration: 6, audio: false,
  scene: "none", sceneStrength: 100, lightPosition: 35,
  composition: "clean", light: "off", lightStrength: 70, enhance: 0, autoFrame: false, resolution: "standard",
};
export function outputSize(settings: Settings) {
  const format = formats[settings.format];
  const scale = settings.resolution === "large" ? 3840 / Math.max(format.width, format.height) : 1;
  return { width: Math.round(format.width * scale / 2) * 2, height: Math.round(format.height * scale / 2) * 2 };
}
export const formats = {
  post: { label: "Post", width: 1080, height: 1350, ratio: "4:5" },
  story: { label: "Story", width: 1080, height: 1920, ratio: "9:16" },
  square: { label: "Square", width: 1080, height: 1080, ratio: "1:1" },
};
export const layouts: { id: Layout; label: string }[] = [
  { id: "grid", label: "Grid" }, { id: "feature", label: "Focus" },
  { id: "stack", label: "Prints" }, { id: "solo", label: "Solo" },
];
export const looks: { id: Look; label: string; description: string }[] = [
  { id: "original", label: "Original", description: "Your colors, unchanged." },
  { id: "porcelain", label: "Porcelain", description: "Ivory highlights, quiet blues, soft skin tones." },
  { id: "umber", label: "Umber", description: "Tobacco shadows, amber light, muted greens." },
  { id: "juniper", label: "Juniper", description: "Deep evergreen shadows with warm, clear highlights." },
  { id: "bluehour", label: "Blue Hour", description: "Ink-blue shadows and a restrained peach glow." },
  { id: "rose", label: "Rosé", description: "Dusty rose midtones with olive-toned shadows." },
  { id: "carbon", label: "Carbon", description: "Silver highlights, charcoal blacks, a warm paper finish." },
];
export const scenes: { id: Scene; label: string; description: string; colors: string }[] = [
  { id: "none", label: "Natural", description: "Keep the original scene.", colors: "#777a75,#343a39" },
  { id: "window", label: "Window", description: "Warm directional light, soft background and long window shadows.", colors: "#edc58b,#57432e" },
  { id: "halo", label: "Halo", description: "A luminous amber disc behind the person, with a soft warm key light.", colors: "#ffbc68,#341b20" },
  { id: "prism", label: "Prism", description: "Cyan and copper light split around the subject, with a curved light trail behind.", colors: "#b46a47,#155c68" },
  { id: "spotlight", label: "Spotlight", description: "A silver portrait against a charcoal backdrop and a single pool of light.", colors: "#b6b5b0,#141416" },
  { id: "paper", label: "Paper", description: "A full-color subject cutout, offset shadow and a warm paper background.", colors: "#e4dccb,#a99d89" },
];
export function pageSize(layout: Layout, composition: Composition = "clean") { return composition !== "clean" ? compositionCapacity(composition) : layout === "solo" ? 1 : 4; }
export function makePages<T>(items: T[], layout: Layout, composition: Composition = "clean"): T[][] {
  const size = pageSize(layout, composition);
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}
export type Cell = { x: number; y: number; width: number; height: number; rotation: number; paper: boolean };
export function layoutCells(count: number, width: number, height: number, layout: Layout, spacing: number): Cell[] {
  if (!count) return [];
  const pad = spacing;
  const gap = spacing;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const cell = (x: number, y: number, cw: number, ch: number, rotation = 0, paper = false): Cell => ({ x, y, width: cw, height: ch, rotation, paper });
  if (layout === "stack") {
    const cols = count === 1 ? 1 : 2;
    const rows = Math.ceil(count / cols);
    const cw = w * (cols === 1 ? 0.82 : 0.43);
    const ch = (h / rows) * 0.8;
    return Array.from({ length: count }, (_, i) => cell(
      pad + (i % cols) * (w / cols) + (w / cols - cw) / 2,
      pad + Math.floor(i / cols) * (h / rows) + (h / rows - ch) / 2,
      cw, ch, [-0.065, 0.055, 0.04, -0.05][i], true,
    ));
  }
  if (count === 1) return [cell(pad, pad, w, h)];
  if (layout === "feature" || count === 3) {
    const hero = h * 0.62;
    const small = count - 1;
    const cw = (w - gap * (small - 1)) / small;
    return [cell(pad, pad, w, hero - gap / 2), ...Array.from({ length: small }, (_, i) =>
      cell(pad + i * (cw + gap), pad + hero + gap / 2, cw, h - hero - gap / 2))];
  }
  const rows = count === 2 ? 1 : 2;
  const cw = (w - gap) / 2;
  const ch = (h - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => cell(pad + (i % 2) * (cw + gap), pad + Math.floor(i / 2) * (ch + gap), cw, ch));
}
export function fileKind(file: File): MediaItem["kind"] | null {
  if (file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name)) return "video";
  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp)$/i.test(file.name)) return "image";
  return null;
}
