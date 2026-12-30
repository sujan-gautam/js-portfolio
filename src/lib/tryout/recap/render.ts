import { CropTracker, cropPlacement, resolveCrop } from "../crop";
import { initialSettings } from "../model";
import { recapSceneAt, recapSceneElapsed, recapVisualProgress, isRecapContentScene } from "../../../../shared/tryout/recap.js";
import type { RecapMoment, RecapPlan } from "./model";

export type RecapVisual = { node: CanvasImageSource; width: number; height: number };
type Frame = { x: number; y: number; w: number; h: number; angle?: number; border?: number; instant?: boolean; delay?: number };
const patterns = new WeakMap<HTMLCanvasElement, CanvasPattern>();
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const arrive = (v: number) => 1 - (1 - clamp(v)) ** 3;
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

function grain(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
  let pattern = patterns.get(canvas);
  if (!pattern) {
    const tile = document.createElement("canvas"); tile.width = tile.height = 96;
    const paint = tile.getContext("2d")!, pixels = paint.createImageData(96, 96);
    let seed = 1701;
    for (let i = 0; i < pixels.data.length; i += 4) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const value = seed >>> 24; pixels.data.set([value, value, value, 255], i); }
    paint.putImageData(pixels, 0, 0); pattern = ctx.createPattern(tile, "repeat")!; patterns.set(canvas, pattern);
  }
  ctx.save(); ctx.globalAlpha *= .035; ctx.fillStyle = pattern; ctx.fillRect(0, 0, 1080, 1920); ctx.restore();
}

export function renderRecapFrame(canvas: HTMLCanvasElement, plan: RecapPlan, moments: Map<string, RecapMoment>, visuals: Map<string, RecapVisual>, time: number, motion = true, selection?: string) {
  const ctx = canvas.getContext("2d")!, scale = canvas.width / 1080;
  const dark = plan.style === "nocturne", paper = plan.style === "postcards";
  const background = dark ? "#0c1013" : paper ? "#d9d0bf" : "#eae7e0", ink = dark ? "#eae6dc" : "#232720";
  ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = background; ctx.fillRect(0, 0, 1080, 1920);

  const draw = (sceneIndex: number) => {
    const scene = plan.scenes[sceneIndex], progress = recapVisualProgress(plan, sceneIndex, time), elapsed = recapSceneElapsed(plan, sceneIndex, time);
    const tracker = new CropTracker(canvas, { ...initialSettings, autoFrame: true });
    const ids = scene.assetIds, drift = motion ? (progress - .5) * 34 : 0;
    ctx.fillStyle = background; ctx.fillRect(0, 0, 1080, 1920);
    const first = moments.get(ids[0]), color = first?.descriptor.color || [90, 96, 84];
    const wash = ctx.createRadialGradient(800, 600, 0, 540, 960, 1350);
    wash.addColorStop(0, `rgba(${color.map(Math.round).join(",")},${dark ? .34 : .17})`); wash.addColorStop(1, "#00000000"); ctx.fillStyle = wash; ctx.fillRect(0, 0, 1080, 1920);

    const photo = (id: string, frame: Frame, record = true, animate = true) => {
      const moment = moments.get(id); if (!moment) return;
      const poster = moment.item.kind === "video" && !isRecapContentScene(scene);
      const visual = !poster && visuals.get(id) || { node: moment.thumbnail, width: moment.descriptor.width, height: moment.descriptor.height };
      const entry = motion && animate ? arrive((elapsed - (frame.delay || 0)) / .72) : 1;
      const border = frame.border || 0, bottom = frame.instant ? 100 : 0;
      ctx.save(); ctx.globalAlpha *= clamp(entry * 1.6);
      ctx.translate(frame.x + frame.w / 2, frame.y + frame.h / 2 + (1 - entry) * 110);
      ctx.rotate((frame.angle || 0) + (motion ? (1 - entry) * .07 + drift * .00022 : 0)); ctx.translate(-frame.w / 2, -frame.h / 2);
      if (border) {
        ctx.shadowColor = "#00000040"; ctx.shadowBlur = paper ? 30 : 19; ctx.shadowOffsetY = paper ? 18 : 9;
        ctx.fillStyle = paper ? "#fcfaf2" : dark ? "#c5c6ba" : "#fffdf7"; ctx.fillRect(0, 0, frame.w, frame.h); ctx.shadowColor = "transparent";
      }
      const width = frame.w - border * 2, height = frame.h - border * 2 - bottom;
      const geometry = { focusX: moment.descriptor.focusX ?? .5, focusY: moment.descriptor.focusY ?? .5 };
      const source = { item: moment.item, width: visual.width, height: visual.height, geometry };
      const prepared = record ? tracker.next(source) : null;
      const base = prepared?.crop || resolveCrop(moment.item, "clean:0", "photo", true, geometry);
      const crop = { ...base, zoom: base.zoom * (motion ? 1.02 + progress * .055 : 1) };
      const placement = cropPlacement(visual.width, visual.height, width, height, crop);
      ctx.save(); ctx.beginPath(); ctx.rect(border, border, width, height); ctx.clip();
      ctx.drawImage(visual.node, border + placement.x, border + placement.y, placement.width, placement.height);
      if (prepared) tracker.add(ctx, prepared, visual.width, visual.height, border, border, width, height);
      ctx.restore();
      if (frame.instant) { ctx.fillStyle = "#383b30"; words(ctx, moment.caption || momentDate(moment), border + 12, frame.h - 43, frame.w - border * 2 - 25, 39, "Caveat, cursive", 1); }
      ctx.restore();
    };
    const shade = (strength = .7) => { const gradient = ctx.createLinearGradient(0, 500, 0, 1920); gradient.addColorStop(0, "#090d1100"); gradient.addColorStop(.58, "#090d1120"); gradient.addColorStop(1, `rgba(6,10,13,${strength})`); ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1080, 1920); };
    const label = (text: string, x: number, y: number, size = 26, fill = ink, font = "Inter, Arial, sans-serif") => { ctx.fillStyle = fill; ctx.textAlign = "left"; ctx.font = `${size}px ${font}`; ctx.fillText(text, x, y); };
    const year = (x: number, y: number, size = 250, fill = ink) => label(String(plan.year), x, y, size, fill, "Georgia, serif");
    const filmEdge = (y: number, h: number) => { ctx.fillStyle = "#c6c3b534"; for (let top = y + 17; top < y + h - 17; top += 60) { ctx.fillRect(32, top, 15, 28); ctx.fillRect(1033, top, 15, 28); } };
    const foot = (light = false) => {
      const fill = light ? "#eeeae0" : ink;
      const dates = ids.map(id => moments.get(id)).filter(Boolean).map(moment => momentDate(moment!)).filter(Boolean);
      label(dates.length > 1 && dates[0] !== dates.at(-1) ? `${dates[0]} — ${dates.at(-1)}` : dates[0] || String(plan.year), 52, 1840, 25, fill);
      ctx.textAlign = "right"; ctx.fillStyle = fill; ctx.font = "23px Inter, Arial, sans-serif";
      ctx.fillText(`${String(sceneIndex).padStart(2, "0")} / ${String(plan.scenes.length - 2).padStart(2, "0")}`, 1028, 1840);
    };

    if (scene.kind === "opening" || scene.kind === "closing") {
      const opening = scene.kind === "opening";
      if (!paper && opening) {
        photo(ids[0], { x: 0, y: 0, w: 1080, h: 1920 }, false, false); shade(.84);
        ids.slice(1, 4).forEach((id, i) => photo(id, { x: 52 + i * 330, y: 1040 + (i % 2 ? 110 : -15) - drift * (i % 2 ? 1 : -1), w: 315, h: 480, border: dark ? 3 : 8, angle: (i - 1) * .035, delay: .12 + i * .1 }));
        ctx.save(); ctx.translate(0, motion ? 35 * (1 - arrive(elapsed / .9)) : 0);
        year(48, 480, 306, "#f4f0e7"); label(`${plan.assetIds.length} MOMENTS`, 65, 555, 26, "#f0ede3"); ctx.restore();
        if (plan.title) { ctx.fillStyle = "#f4f0e7"; words(ctx, plan.title, 62, 1730, 940, 47, "Georgia, serif", 2); }
        label(String(plan.year), 64, 1865, 23, "#d5d3c9");
      } else {
        year(55, opening ? 340 : 1660, 280);
        const count = Math.min(6, ids.length), columns = count < 3 ? count : 3, width = (974 - (columns - 1) * 17) / Math.max(1, columns);
        const height = count < 3 ? 950 : 535, top = opening ? 490 : 170;
        ids.forEach((id, i) => photo(id, { x: 53 + i % columns * (width + 17), y: top + Math.floor(i / columns) * (height + 24) + (i % 2 ? 38 : -10) + drift * (i % 2 ? -1 : 1), w: width, h: height, border: paper ? 13 : 3, angle: paper ? (i % 2 ? .045 : -.04) : (i % 2 ? .012 : -.012), delay: i * .065 }));
        if (opening && plan.title) { ctx.fillStyle = ink; words(ctx, plan.title, 62, 1780, 940, 40, "Caveat, cursive", 2); }
        label(`${plan.assetIds.length} MOMENTS`, 62, 1850, 24, dark ? "#adada1" : "#5a6054");
        if (!opening && plan.title) { ctx.fillStyle = ink; words(ctx, plan.title, 62, 1740, 940, 35, "Georgia, serif", 2); }
      }
    } else if (scene.layout === "mosaic") {
      if (paper) {
        const frames: Frame[] = [{ x: 48, y: 130, w: 650, h: 920, angle: -.045 }, { x: 686, y: 280, w: 356, h: 640, angle: .04 }, { x: 48, y: 1090, w: 460, h: 670, angle: .035 }, { x: 536, y: 940, w: 500, h: 780, angle: -.035 }];
        frames.forEach((frame, i) => photo(ids[i], { ...frame, y: frame.y + drift * (i % 2 ? -1 : 1), border: 14, instant: true, delay: i * .1 }));
      } else {
        const gap = dark ? 30 : 18, left = dark ? 62 : 32, width = 1080 - left * 2;
        const frames: Frame[] = [{ x: left, y: 145, w: width * .64, h: 1130 }, { x: left + width * .64 + gap, y: 145, w: width * .36 - gap, h: 510 }, { x: left + width * .64 + gap, y: 655 + gap, w: width * .36 - gap, h: 620 - gap }, { x: left, y: 1275 + gap, w: width, h: 455 }];
        frames.forEach((frame, i) => photo(ids[i], { ...frame, y: frame.y + drift * (i % 2 ? -1 : 1), delay: i * .1, border: dark ? 2 : 0 }));
      }
      foot();
    } else if (scene.layout === "stack" || paper && ids.length === 3) {
      year(60, 290, 245, dark ? "#797f7255" : "#8f958266");
      const frames: Frame[] = [{ x: 55, y: 230, w: 750, h: 1030, angle: -.065 }, { x: 390, y: 690, w: 640, h: 950, angle: .065 }, { x: 70, y: 1170, w: 710, h: 565, angle: -.03 }];
      frames.forEach((frame, i) => photo(ids[i], { ...frame, y: frame.y + drift * (i % 2 ? -1 : 1), border: paper ? 22 : 6, instant: paper, delay: i * .16 })); foot();
    } else if (scene.layout === "triptych") {
      if (dark) {
        ids.forEach((id, i) => { const y = 100 + i * 560 + drift * (i % 2 ? -1 : 1); photo(id, { x: 65, y, w: 950, h: 530, border: 2, delay: i * .12 }); filmEdge(y, 530); });
      } else {
        photo(ids[0], { x: 32, y: 105 + drift, w: 1016, h: 885, delay: 0 });
        photo(ids[1], { x: 32, y: 1010 - drift, w: 492, h: 720, delay: .13 });
        photo(ids[2], { x: 544, y: 1120 + drift, w: 504, h: 610, delay: .26 });
      }
      foot();
    } else if (ids.length === 2) {
      if (paper) {
        photo(ids[0], { x: 42, y: 180 + drift, w: 820, h: 1120, angle: -.06, border: 24, instant: true });
        photo(ids[1], { x: 230, y: 880 - drift, w: 800, h: 880, angle: .055, border: 24, instant: true, delay: .2 });
      } else if (scene.layout === "split") {
        photo(ids[0], { x: dark ? 62 : 0, y: 105 + drift, w: dark ? 466 : 528, h: 1500, border: dark ? 2 : 0 });
        photo(ids[1], { x: 552, y: 285 - drift, w: dark ? 466 : 528, h: 1500, border: dark ? 2 : 0, delay: .16 });
      } else if (dark) {
        photo(ids[0], { x: 65, y: 190 + drift, w: 950, h: 790, border: 3 }); filmEdge(190 + drift, 790);
        photo(ids[1], { x: 200, y: 1010 - drift, w: 815, h: 730, border: 3, delay: .18 });
      } else {
        photo(ids[0], { x: 30, y: 135 + drift, w: 720, h: 1135, border: 5, angle: -.025 });
        photo(ids[1], { x: 375, y: 825 - drift, w: 675, h: 930, border: 5, angle: .025, delay: .17 });
      }
      foot();
    } else if (paper) {
      year(70, 280, 230, "#999c8c80");
      photo(ids[0], { x: 76, y: 215 + drift, w: 928, h: 1460, angle: -.035, border: 27, instant: true }); foot();
    } else if (scene.layout === "panorama") {
      photo(ids[0], { x: 0, y: 0, w: 1080, h: 1920 }, false, false); shade(.84);
      photo(ids[0], { x: 50, y: 480 + drift, w: 980, h: 880, border: dark ? 3 : 10 });
      label(momentDate(first!) || String(plan.year), 58, 335, 94, "#f3f0e5", "Georgia, serif");
      if (first?.caption) { ctx.fillStyle = "#f3f0e5"; words(ctx, first.caption, 58, 1525, 950, 40, "Georgia, serif", 3); } foot(true);
    } else if (dark) {
      label(momentDate(first!) || String(plan.year), 66, 175, 31, "#c8cbbb");
      photo(ids[0], { x: 65, y: 235 + drift, w: 950, h: 1345, border: 3 }); filmEdge(235 + drift, 1345);
      if (first?.caption) { ctx.fillStyle = ink; words(ctx, first.caption, 67, 1690, 930, 41, "Georgia, serif", 2); } foot();
    } else {
      photo(ids[0], { x: 0, y: 0, w: 1080, h: 1920 }, true, false); shade(.77);
      const date = first?.descriptor.capturedAt && new Date(first.descriptor.capturedAt);
      label(date ? months[date.getUTCMonth()] : String(plan.year), 53, 1560, 146, "#f5f0e7", "Georgia, serif");
      if (first?.caption) { ctx.fillStyle = "#f5f0e7"; words(ctx, first.caption, 58, 1645, 950, 43, "Georgia, serif", 3); } foot(true);
    }
    grain(ctx, canvas);
    return tracker;
  };

  const { scene, index } = recapSceneAt(plan, time), next = plan.scenes[index + 1];
  const span = scene.transitionDuration ?? scene.duration * .1;
  const transition = next && span > 0 ? ease((time - (scene.start + scene.duration - span)) / span) : 0;
  ctx.save();
  if (transition && motion && scene.transition === "push") ctx.translate(-80 * transition, 0);
  let tracker = draw(index); ctx.restore();
  if (transition && next) {
    ctx.save();
    const type = scene.transition || "dissolve";
    if (type === "push") ctx.translate(1080 * (1 - transition), 0);
    else if (type === "reveal") { ctx.beginPath(); ctx.rect(0, 1920 * (1 - transition), 1080, 1920 * transition); ctx.clip(); }
    else if (type === "zoom") {
      ctx.globalAlpha = transition; const zoom = 1.075 - transition * .075;
      ctx.translate(540, 960); ctx.scale(zoom, zoom); ctx.translate(-540, -960);
    } else ctx.globalAlpha = transition;
    const incoming = draw(index + 1); if (transition >= .5) tracker = incoming;
    ctx.restore();
  }
  tracker.finish(ctx, selection); ctx.resetTransform(); ctx.globalAlpha = 1;
}

export function releaseRecapRenderer(canvas: HTMLCanvasElement) { patterns.delete(canvas); }
