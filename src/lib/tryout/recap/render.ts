import { CropTracker, cropPlacement } from "../crop";
import { initialSettings } from "../model";
import { recapSceneAt } from "../../../../shared/tryout/recap.js";
import type { RecapMoment, RecapPlan } from "./model";

export type RecapVisual = { node: CanvasImageSource; width: number; height: number };
const layers = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
const ease = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export function momentDate(moment: RecapMoment) { const date = moment.descriptor.capturedAt && new Date(moment.descriptor.capturedAt); return date && Number.isFinite(date.getTime()) ? `${months[date.getUTCMonth()]} ${date.getUTCDate()}` : ""; }
export function recapRequiredIds(plan: RecapPlan, time: number) {
  const { scene, index } = recapSceneAt(plan, time);
  return [...new Set([...scene.assetIds, ...(plan.scenes[index + 1]?.assetIds || [])])];
}

function words(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, size: number, font = "Inter, Arial, sans-serif", maxLines = 2) {
  ctx.font = `${size}px ${font}`; ctx.textAlign = "left";
  const tokens = text.trim().split(/\s+/), lines: string[] = []; let line = "";
  for (const token of tokens) {
    const next = line ? `${line} ${token}` : token;
    if (ctx.measureText(next).width > width && line) { lines.push(line); line = token; } else line = next;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((line, i) => { while (ctx.measureText(line).width > width && line.length) line = line.slice(0, -1); ctx.fillText(line, x, y + i * size * 1.25); });
}

export function renderRecapFrame(canvas: HTMLCanvasElement, plan: RecapPlan, moments: Map<string, RecapMoment>, visuals: Map<string, RecapVisual>, time: number, motion = true, selection?: string) {
  const ctx = canvas.getContext("2d")!, scale = canvas.width / 1080;
  const tracker = new CropTracker(canvas, { ...initialSettings, autoFrame: true });
  const dark = plan.style === "nocturne", paper = plan.style === "postcards";
  const background = dark ? "#111315" : paper ? "#d9d1c1" : "#f0ede7", ink = dark ? "#f0eadf" : "#202320";
  const draw = (paint: CanvasRenderingContext2D, scene: RecapPlan["scenes"][number], progress: number) => {
    paint.setTransform(scale, 0, 0, scale, 0, 0); paint.globalAlpha = 1;
    paint.fillStyle = background; paint.fillRect(0, 0, 1080, 1920);
    const photo = (id: string, x: number, y: number, width: number, height: number, rotation = 0, border = 0, instant = false) => {
      const moment = moments.get(id); if (!moment) return;
      const contactSheet = moment.item.kind === "video" && ["opening", "closing"].includes(scene.kind);
      const visual = !contactSheet && visuals.get(id) || { node: moment.thumbnail, width: moment.descriptor.width, height: moment.descriptor.height };
      paint.save(); paint.translate(x + width / 2, y + height / 2); paint.rotate(rotation); paint.translate(-width / 2, -height / 2);
      if (border) { paint.shadowColor = "#00000035"; paint.shadowBlur = paper ? 24 : 12; paint.shadowOffsetY = paper ? 15 : 5; paint.fillStyle = "#fcfaf4"; paint.fillRect(0, 0, width, height); paint.shadowColor = "transparent"; }
      const iw = width - border * 2, ih = height - border * 2 - (instant ? 110 : 0);
      paint.beginPath(); paint.rect(border, border, iw, ih); paint.clip();
      const prepared = tracker.next({ item: moment.item, width: visual.width, height: visual.height, geometry: { focusX: moment.descriptor.focusX ?? .5, focusY: moment.descriptor.focusY ?? .5 } });
      const crop = { ...prepared.crop, zoom: prepared.crop.zoom * (motion ? 1.015 + progress * .025 : 1) };
      const placement = cropPlacement(visual.width, visual.height, iw, ih, crop);
      paint.drawImage(visual.node, border + placement.x, border + placement.y, placement.width, placement.height);
      tracker.add(paint, prepared, visual.width, visual.height, border, border, iw, ih);
      paint.restore();
      if (instant) {
        paint.save(); paint.translate(x + width / 2, y + height / 2); paint.rotate(rotation); paint.translate(-width / 2, -height / 2);
        paint.fillStyle = "#37372e"; words(paint, moment.caption || momentDate(moment), border + 14, height - 49, width - border * 2 - 30, 48, "Caveat, cursive", 1); paint.restore();
      }
    };
    const index = Math.max(0, plan.scenes.indexOf(scene) - 1), shift = motion ? (ease(progress) - .5) * 18 : 0;
    if (scene.kind === "opening" || scene.kind === "closing") {
      const opening = scene.kind === "opening", ids = scene.assetIds;
      paint.fillStyle = ink; paint.textAlign = "left";
      paint.font = `${paper ? "italic " : ""}300px Georgia, serif`;
      paint.fillText(String(plan.year), 52, opening ? 365 : 1640);
      if (opening && plan.title) { paint.fillStyle = dark ? "#c6c4b9" : "#5c6158"; words(paint, plan.title, 66, 435, 940, 38, "Inter, Arial, sans-serif", 2); }
      const top = opening ? 580 : 190, count = Math.min(ids.length, 6), columns = count < 3 ? count : 3, rows = Math.ceil(count / Math.max(1, columns));
      const width = (960 - (columns - 1) * 16) / Math.max(1, columns), height = Math.min(600, (980 - (rows - 1) * 16) / rows);
      ids.forEach((id, i) => photo(id, 60 + (i % columns) * (width + 16), top + Math.floor(i / columns) * (height + 16) + shift * (i % 2 ? -1 : 1), width, height, paper ? (i % 2 ? .025 : -.025) : 0, paper ? 10 : 0));
      paint.fillStyle = dark ? "#a9aaa3" : "#6d7368"; paint.font = "24px Inter, Arial, sans-serif"; paint.textAlign = "left";
      paint.fillText(`${plan.assetIds.length} MOMENT${plan.assetIds.length === 1 ? "" : "S"}`, 64, opening ? 1730 : 1745);
      paint.textAlign = "right"; paint.fillText(String(plan.year), 1016, opening ? 1730 : 1745);
    } else if (scene.kind === "pair") {
      if (paper) { photo(scene.assetIds[0], 40, 140 + shift, 855, 1120, -.055, 24, true); photo(scene.assetIds[1], 195, 770 - shift, 835, 1060, .045, 24, true); }
      else if (dark) { photo(scene.assetIds[0], 65, 190 + shift, 825, 1130, -.025, 8); photo(scene.assetIds[1], 255, 800 - shift, 770, 940, .03, 8); }
      else { photo(scene.assetIds[0], 36, 110 + shift, 1008, 780); photo(scene.assetIds[1], 36, 920 - shift, 1008, 780); }
      paint.fillStyle = ink; paint.textAlign = "left"; paint.font = "27px Inter, Arial, sans-serif"; paint.fillText(scene.month ? months[Number(scene.month.slice(-2)) - 1] : String(plan.year), 60, 1820);
      paint.textAlign = "right"; paint.fillText(`${String(index + 1).padStart(2, "0")} / ${String(plan.scenes.length - 2).padStart(2, "0")}`, 1020, 1820);
    } else {
      const moment = moments.get(scene.assetIds[0]);
      if (paper) {
        paint.save(); paint.translate(1050, 120); paint.rotate(Math.PI / 2); paint.fillStyle = "#b7ad98"; paint.font = "150px Georgia, serif"; paint.fillText(String(plan.year), 0, 0); paint.restore();
        photo(scene.assetIds[0], 75, 210 + shift, 930, 1450, -.025, 27, true);
      } else if (dark) {
        const color = moment?.descriptor.color || [80, 70, 50], wash = paint.createRadialGradient(540, 800, 20, 540, 800, 1300);
        wash.addColorStop(0, `rgba(${color.map(Math.round).join(",")},.22)`); wash.addColorStop(1, "#11131500"); paint.fillStyle = wash; paint.fillRect(0, 0, 1080, 1920);
        photo(scene.assetIds[0], 78, 290 + shift, 924, 1220, 0, 4);
        paint.fillStyle = ink; paint.font = "28px Inter, Arial, sans-serif"; paint.textAlign = "left"; paint.fillText(moment ? momentDate(moment) || String(plan.year) : String(plan.year), 80, 205);
        paint.strokeStyle = "#777b7040"; paint.lineWidth = 1; paint.beginPath(); paint.moveTo(80, 1580); paint.lineTo(1000, 1580); paint.stroke();
        if (moment?.caption) { paint.fillStyle = "#e6e2d6"; words(paint, moment.caption, 82, 1655, 900, 40, "Georgia, serif", 3); }
      } else {
        photo(scene.assetIds[0], 0, 0, 1080, 1580 + shift);
        paint.fillStyle = ink; paint.textAlign = "left"; paint.font = "78px Georgia, serif"; paint.fillText(moment ? momentDate(moment) || String(plan.year) : String(plan.year), 56, 1700);
        if (moment?.caption) words(paint, moment.caption, 58, 1770, 920, 34, "Inter, Arial, sans-serif", 2);
      }
      paint.fillStyle = dark ? "#c2c3b8" : "#5d6358"; paint.font = "23px Inter, Arial, sans-serif"; paint.textAlign = "right"; paint.fillText(`${String(index + 1).padStart(2, "0")} / ${String(plan.scenes.length - 2).padStart(2, "0")}`, 1020, 1860);
    }
    paint.textAlign = "left";
  };
  const { scene, index, progress } = recapSceneAt(plan, time);
  draw(ctx, scene, progress);
  const next = plan.scenes[index + 1];
  if (next && progress > .9) {
    let layer = layers.get(canvas); if (!layer) { layer = document.createElement("canvas"); layers.set(canvas, layer); }
    if (layer.width !== canvas.width || layer.height !== canvas.height) { layer.width = canvas.width; layer.height = canvas.height; }
    draw(layer.getContext("2d")!, next, 0);
    ctx.resetTransform(); ctx.globalAlpha = ease((progress - .9) / .1); ctx.drawImage(layer, 0, 0); ctx.globalAlpha = 1;
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0); tracker.finish(ctx, selection); ctx.resetTransform();
}

export function releaseRecapRenderer(canvas: HTMLCanvasElement) { const layer = layers.get(canvas); if (layer) { layer.width = layer.height = 0; layers.delete(canvas); } }
