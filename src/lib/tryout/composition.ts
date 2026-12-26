import { drawEditorial, roundPath, heartPath, type FrameStyle, type FrameShape } from "./editorial";
import type { Source } from "./renderer";
import { formats, type Settings } from "./model";
import { CropTracker, cropPlacement } from "./crop";

type Visual = (source: Source, moment?: HTMLCanvasElement) => CanvasImageSource;
const alphaMasks = new WeakMap<Source, HTMLCanvasElement | null>();
const cutoutBounds = new WeakMap<Source, { x: number; y: number; width: number; height: number }>();
function flower(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.25);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    const petal = ctx.createLinearGradient(0, 0, 0, -radius);
    petal.addColorStop(0, "#dc7e9a"); petal.addColorStop(0.45, "#f6d9dd"); petal.addColorStop(1, "#fff8ee");
    ctx.fillStyle = petal; ctx.beginPath(); ctx.ellipse(0, -radius * 0.55, radius * 0.22, radius * 0.53, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#c6a34d"; ctx.beginPath(); ctx.arc(0, 0, radius * 0.17, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
function torn(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  ctx.beginPath();
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const px = x + width * i / steps, py = y + Math.sin(i * 7.13) * 5 + Math.sin(i * 2.7) * 4;
    if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.lineTo(x + width, y + height);
  for (let i = steps; i >= 0; i--) ctx.lineTo(x + width * i / steps, y + height + Math.sin(i * 5.93) * 7);
  ctx.closePath();
}

function tape(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, rotation: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rotation);
  ctx.fillStyle = "#cbbd969f"; torn(ctx, -width / 2, -15, width, 30); ctx.fill();
  ctx.strokeStyle = "#fffdf22b"; ctx.lineWidth = 1;
  for (let i = -width / 2; i < width / 2; i += 7) { ctx.beginPath(); ctx.moveTo(i, -11); ctx.lineTo(i, 11); ctx.stroke(); }
  ctx.restore();
}

function paperTexture(ctx: CanvasRenderingContext2D, width: number, height: number, color: string) {
  ctx.fillStyle = color; ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#695c4010"; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x < width; x += 9) { ctx.moveTo(x, 0); ctx.lineTo(x + 2, height); }
  for (let y = 0; y < height; y += 11) { ctx.moveTo(0, y); ctx.lineTo(width, y + 1); }
  ctx.stroke();
}

function lily(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, rotation = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rotation);
  for (let i = 0; i < 6; i++) {
    ctx.save(); ctx.rotate(i * Math.PI / 3);
    const fill = ctx.createLinearGradient(0, 0, 0, -radius);
    fill.addColorStop(0, "#b25370"); fill.addColorStop(0.35, "#e7afbf"); fill.addColorStop(0.85, "#fff5e7"); fill.addColorStop(1, "#fefcf2");
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.moveTo(0, 6); ctx.bezierCurveTo(-radius * 0.55, -radius * 0.3, -radius * 0.2, -radius * 0.85, radius * 0.12, -radius); ctx.bezierCurveTo(radius * 0.55, -radius * 0.6, radius * 0.38, -radius * 0.15, 0, 6); ctx.fill();
    ctx.strokeStyle = "#bc718070"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(radius * 0.12, -radius * 0.55, radius * 0.12, -radius * 0.9); ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = "#7c7e47"; ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const angle = -2.8 + i * 0.5, px = Math.cos(angle) * radius * 0.45, py = Math.sin(angle) * radius * 0.45;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(px * 0.4, py * 0.7, px, py); ctx.stroke();
    ctx.fillStyle = "#8e5c3c"; ctx.beginPath(); ctx.ellipse(px, py, 3, 6, angle, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function headphones(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(0.16);
  ctx.shadowColor = "#00000066"; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8;
  ctx.strokeStyle = "#e6e0d5"; ctx.lineWidth = size * 0.1; ctx.lineCap = "round";
  ctx.beginPath(); ctx.ellipse(0, 0, size * 0.41, size * 0.48, 0, Math.PI, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "#fffaf0"; ctx.lineWidth = size * 0.025;
  ctx.beginPath(); ctx.ellipse(0, -size * 0.02, size * 0.42, size * 0.48, 0, Math.PI, Math.PI * 2); ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(side * size * 0.37, size * 0.04); ctx.rotate(side * -0.22);
    const fill = ctx.createLinearGradient(-size * 0.1, 0, size * 0.1, 0); fill.addColorStop(0, "#b7b0a5"); fill.addColorStop(0.45, "#fffdf1"); fill.addColorStop(1, "#ccc5b9");
    ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(0, 0, size * 0.12, size * 0.24, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.restore();
}

export function drawComposition(ctx: CanvasRenderingContext2D, sources: Source[], settings: Settings, visual: Visual, crops: CropTracker) {
  if (!sources.length) return;
  const { width: w, height: h } = formats[settings.format];
  const source = (index: number) => sources[index % sources.length];
  const cutout = (index: number, x: number, y: number, width: number, height: number) => {
    const item = source(index);
    let mask = item.matte?.found ? item.matte.canvas : alphaMasks.get(item);
    if (!mask && !alphaMasks.has(item) && item.item.kind === "image") {
      const sample = document.createElement("canvas"); sample.width = sample.height = 256;
      const ink = sample.getContext("2d", { willReadFrequently: true })!; ink.drawImage(item.node, 0, 0, 256, 256);
      const pixels = ink.getImageData(0, 0, 256, 256); let transparent = 0, opaque = 0;
      for (let i = 0; i < pixels.data.length; i += 4) { if (pixels.data[i + 3] < 64) transparent++; if (pixels.data[i + 3] > 128) opaque++; pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255; }
      if (transparent > 655 && opaque > 655) { ink.putImageData(pixels, 0, 0); mask = sample; }
      alphaMasks.set(item, mask || null);
    }
    if (!mask) return false;
    let bounds = cutoutBounds.get(item);
    if (!bounds) {
      const pixels = mask.getContext("2d")!.getImageData(0, 0, mask.width, mask.height).data;
      let left = mask.width, right = 0, top = mask.height, bottom = 0;
      for (let my = 0; my < mask.height; my++) for (let mx = 0; mx < mask.width; mx++) if (pixels[(my * mask.width + mx) * 4 + 3] > 128) {
        left = Math.min(left, mx); right = Math.max(right, mx); top = Math.min(top, my); bottom = Math.max(bottom, my);
      }
      if (right <= left || bottom <= top) return false;
      // Retain a margin for moving subjects. Video keeps a stable crop rather
      // than zooming in and out with small mask changes on every frame.
      const padX = (right - left) * 0.12, padY = (bottom - top) * 0.06;
      left = Math.max(0, left - padX); top = Math.max(0, top - padY);
      right = Math.min(mask.width, right + padX); bottom = Math.min(mask.height, bottom + padY);
      bounds = { x: left / mask.width, y: top / mask.height, width: (right - left) / mask.width, height: (bottom - top) / mask.height };
      cutoutBounds.set(item, bounds);
    }
    const layer = document.createElement("canvas"); layer.width = Math.round(width); layer.height = Math.round(height);
    const paint = layer.getContext("2d")!;
    const sw = item.width * bounds.width, sh = item.height * bounds.height;
    const frame = crops.next(item, "cutout"), placement = cropPlacement(sw, sh, width, height, frame.crop);
    const image = visual(item);
    const imageWidth = (image as HTMLVideoElement).videoWidth || (image as HTMLImageElement).naturalWidth || (image as HTMLCanvasElement).width;
    const imageHeight = (image as HTMLVideoElement).videoHeight || (image as HTMLImageElement).naturalHeight || (image as HTMLCanvasElement).height;
    paint.drawImage(image, bounds.x * imageWidth, bounds.y * imageHeight, bounds.width * imageWidth, bounds.height * imageHeight, placement.x, placement.y, placement.width, placement.height);
    paint.globalCompositeOperation = "destination-in";
    paint.drawImage(mask, bounds.x * mask.width, bounds.y * mask.height, bounds.width * mask.width, bounds.height * mask.height, placement.x, placement.y, placement.width, placement.height);
    const outline = document.createElement("canvas"); outline.width = layer.width; outline.height = layer.height;
    const ink = outline.getContext("2d")!; ink.drawImage(layer, 0, 0); ink.globalCompositeOperation = "source-in"; ink.fillStyle = "#fffdf6"; ink.fillRect(0, 0, width, height);
    ctx.save(); ctx.shadowColor = "#00000044"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 10;
    for (const [ox, oy] of [[-7, -7], [7, -7], [-7, 7], [7, 7], [0, -8], [0, 8], [-8, 0], [8, 0]]) ctx.drawImage(outline, x + ox, y + oy);
    ctx.shadowColor = "transparent"; ctx.drawImage(layer, x, y); ctx.restore();
    crops.add(ctx, frame, sw, sh, x, y, width, height);
    return true;
  };
  const picture = (index: number, x: number, y: number, width: number, height: number, rotation = 0, border = 18, style: FrameStyle = "plain", shape: FrameShape = "rect") => {
    const item = source(index);
    ctx.save(); ctx.translate(x + width / 2, y + height / 2); ctx.rotate(rotation); ctx.translate(-width / 2, -height / 2);
    ctx.shadowColor = "#00000055"; ctx.shadowBlur = 25; ctx.shadowOffsetY = 12;
    ctx.fillStyle = style === "film" ? "#161817" : style === "gallery" ? "#634b39" : "#fffdf5";
    if (shape === "circle") { ctx.beginPath(); ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2); ctx.fill(); }
    else if (shape === "rounded") { roundPath(ctx, 0, 0, width, height, 22); ctx.fill(); }
    else if (shape === "heart") { heartPath(ctx, 0, 0, width, height); ctx.fill(); }
    else if (style === "torn") { torn(ctx, 0, 0, width, height); ctx.fill(); }
    else ctx.fillRect(0, 0, width, height);
    ctx.shadowColor = "transparent";
    if (style === "gallery") {
      ctx.strokeStyle = "#b1936b"; ctx.lineWidth = 2; ctx.strokeRect(4, 4, width - 8, height - 8);
      ctx.fillStyle = "#f3ecdd"; ctx.fillRect(10, 10, width - 20, height - 20);
    }
    if (style === "stamp") {
      for (let dx = 0; dx < width; dx += 20) { ctx.beginPath(); ctx.arc(dx, 0, 5, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(dx, height, 5, 0, Math.PI * 2); ctx.fill(); }
      for (let dy = 0; dy < height; dy += 20) { ctx.beginPath(); ctx.arc(0, dy, 5, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(width, dy, 5, 0, Math.PI * 2); ctx.fill(); }
    }
    const header = style === "window" ? 32 : 0;
    if (header) for (let i = 0; i < 3; i++) { ctx.fillStyle = ["#d58e83", "#d6bf78", "#8cab93"][i]; ctx.beginPath(); ctx.arc(20 + i * 17, 17, 5, 0, Math.PI * 2); ctx.fill(); }
    const top = border + header;
    const iw = width - border * 2, ih = height - border * 2 - header - (style === "instant" ? height * 0.1 : 0);
    if (shape === "circle") { ctx.beginPath(); ctx.ellipse(width / 2, height / 2, iw / 2, ih / 2, 0, 0, Math.PI * 2); }
    else if (shape === "rounded") roundPath(ctx, border, top, iw, ih, 16);
    else if (shape === "heart") heartPath(ctx, border, top, iw, ih);
    else if (style === "torn") torn(ctx, border, top, iw, ih);
    else { ctx.beginPath(); ctx.rect(border, top, iw, ih); }
    ctx.clip();
    const frame = crops.next(item), placement = cropPlacement(item.width, item.height, iw, ih, frame.crop);
    const moment = index >= sources.length && item.storyFrames?.length ? item.storyFrames[(Math.floor(index / sources.length) - 1) % item.storyFrames.length] : undefined;
    ctx.drawImage(visual(item, moment), border + placement.x, top + placement.y, placement.width, placement.height);
    crops.add(ctx, frame, item.width, item.height, border, top, iw, ih, shape === "rect" ? "rect" : shape);
    ctx.restore();
  };
  // The softened background comes from the visitor's actual media.
  const tiny = document.createElement("canvas"); tiny.width = 28; tiny.height = Math.max(1, Math.round(28 * h / w));
  const bg = source(0), ratio = Math.max(tiny.width / bg.width, tiny.height / bg.height);
  tiny.getContext("2d")!.drawImage(visual(bg), (tiny.width - bg.width * ratio) / 2, (tiny.height - bg.height * ratio) / 2, bg.width * ratio, bg.height * ratio);
  ctx.drawImage(tiny, 0, 0, w, h);
  ctx.fillStyle = settings.composition === "orbit" ? "#071115aa" : "#17120b55"; ctx.fillRect(0, 0, w, h);

  if (settings.composition === "journal") {
    ctx.fillStyle = settings.background; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#aa9477"; torn(ctx, w * 0.04, h * 0.31, w * 0.72, h * 0.12); ctx.fill();
    picture(0, w * 0.07, h * 0.055, w * 0.55, h * 0.3, -0.025, 0);
    picture(1, w * 0.46, h * 0.1, w * 0.44, h * 0.3, 0.025, 15, "film");
    if (!cutout(2, w * 0.05, h * 0.39, w * 0.6, h * 0.54)) picture(2, w * 0.12, h * 0.43, w * 0.51, h * 0.49, -0.015, 0);
    picture(3, w * 0.59, h * 0.48, w * 0.34, h * 0.37, 0.03, 12, "film");
    flower(ctx, w * 0.15, h * 0.83, w * 0.105);
  } else if (settings.composition === "botanical") {
    const positions = [[0.08, 0.12, -0.08], [0.51, 0.22, 0.055], [0.08, 0.54, 0.035], [0.53, 0.62, -0.06]];
    positions.forEach(([x, y, rotation], i) => picture(i, x * w, y * h, w * 0.38, h * 0.28, rotation));
    flower(ctx, w * 0.88, h * 0.17, w * 0.1); flower(ctx, w * 0.47, h * 0.53, w * 0.12); flower(ctx, w * 0.12, h * 0.86, w * 0.09);
  } else if (settings.composition === "postcards") {
    picture(0, w * 0.1, h * 0.12, w * 0.62, h * 0.37, -0.13, 22, "stamp");
    picture(1, w * 0.3, h * 0.45, w * 0.6, h * 0.36, 0.11, 22, "stamp");
    if (sources.length > 2) picture(2, w * 0.04, h * 0.69, w * 0.35, h * 0.25, -0.09, 14, "stamp");
    if (sources.length > 3) picture(3, w * 0.65, h * 0.04, w * 0.3, h * 0.23, 0.12, 12, "stamp");
  } else if (settings.composition === "orbit") {
    ctx.save(); ctx.strokeStyle = "#d9be77"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(w * 0.53, h * 0.42, w * 0.4, h * 0.32, -0.3, 0, Math.PI * 2); ctx.stroke();
    for (const [x, y] of [[0.15, 0.14], [0.87, 0.78], [0.87, 0.18]]) {
      ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 10 : 25; const px = x * w + Math.cos(a) * r, py = y * h + Math.sin(a) * r; if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.closePath(); ctx.stroke();
    } ctx.restore();
    [[0.09, 0.15, -0.12], [0.51, 0.31, 0.07], [0.08, 0.53, 0.04], [0.51, 0.65, -0.11]].forEach(([x, y, r], i) => picture(i, x * w, y * h, w * 0.39, h * 0.27, r, 16, "instant"));
  } else if (settings.composition === "panorama") {
    [[0.04, 0.06, 0.56, 0.4], [0.52, 0.1, 0.44, 0.36], [0.04, 0.51, 0.47, 0.42], [0.53, 0.52, 0.44, 0.42]].forEach(([x, y, width, height], i) => {
      ctx.save(); torn(ctx, x * w, y * h, width * w, height * h); ctx.clip(); picture(i, x * w, y * h, width * w, height * h, 0, 0); ctx.restore();
    });
    ctx.strokeStyle = "#fff9ec"; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(w * 0.02, h * 0.485); for (let i = 1; i <= 100; i++) ctx.lineTo(i / 100 * w, h * 0.485 + Math.sin(i * 5.2) * 5); ctx.stroke();
  } else if (settings.composition === "rosereel") {
    paperTexture(ctx, w, h, settings.background);
    ctx.fillStyle = "#201b1b"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.12, 0);
    for (let i = 0; i <= 70; i++) ctx.lineTo(w * (0.1 + i / 70 * 0.54) + Math.sin(i * 6.1) * 7, h * i / 70);
    ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#fff7e6"; ctx.lineWidth = 10; ctx.beginPath();
    for (let i = 0; i <= 70; i++) { const x = w * (0.1 + i / 70 * 0.54) + Math.sin(i * 6.1) * 7; if (!i) ctx.moveTo(x, 0); else ctx.lineTo(x, h * i / 70); } ctx.stroke();
    ctx.save(); ctx.translate(w * 0.62, h * 0.08); ctx.rotate(0.13);
    ctx.shadowColor = "#00000055"; ctx.shadowBlur = 25; ctx.shadowOffsetY = 12;
    ctx.fillStyle = "#fffdf5"; ctx.fillRect(-12, -12, w * 0.35 + 24, h * 0.79 + 24); ctx.shadowColor = "transparent";
    for (let i = 0; i < 3; i++) picture(i + 1, 0, h * (i * 0.265), w * 0.35, h * 0.25, 0, 10);
    ctx.restore();
    picture(0, w * 0.045, h * 0.25, w * 0.47, w * 0.47, -0.04, 11, "plain", "circle");
  } else if (settings.composition === "cutframe") {
    for (let i = 0; i < 4; i++) {
      const tile = document.createElement("canvas"); tile.width = tile.height = 180;
      const ink = tile.getContext("2d", { willReadFrequently: true })!;
      const item = source(i), scale = Math.max(180 / item.width, 180 / item.height);
      const moment = i >= sources.length && item.storyFrames?.length ? item.storyFrames[(Math.floor(i / sources.length) - 1) % item.storyFrames.length] : undefined;
      ink.drawImage(visual(item, moment), (180 - item.width * scale) / 2, (180 - item.height * scale) / 2, item.width * scale, item.height * scale);
      const pixels = ink.getImageData(0, 0, 180, 180);
      for (let p = 0; p < pixels.data.length; p += 4) { const grey = (pixels.data[p] * 0.2126 + pixels.data[p + 1] * 0.7152 + pixels.data[p + 2] * 0.0722) * 0.68; pixels.data[p] = pixels.data[p + 1] = pixels.data[p + 2] = grey; }
      ink.putImageData(pixels, 0, 0); ctx.drawImage(tile, i % 2 * w / 2, Math.floor(i / 2) * h / 2, w / 2, h / 2);
    }
    picture(1, w * 0.53, h * 0.21, w * 0.4, h * 0.43, 0.025, 18, "instant");
    if (!cutout(0, w * 0.005, h * 0.13, w * 0.59, h * 0.83)) picture(0, w * 0.04, h * 0.18, w * 0.43, h * 0.65, -0.045, 12);
    picture(2, w * 0.51, h * 0.71, w * 0.23, h * 0.21, -0.08, 10);
    picture(3, w * 0.73, h * 0.74, w * 0.23, h * 0.21, 0.08, 10);
  } else if (settings.composition === "linen") {
    paperTexture(ctx, w, h, settings.background);
    picture(0, w * 0.07, h * 0.14, w * 0.5, h * 0.68, -0.035, 17);
    [0.055, 0.37, 0.685].forEach((y, i) => {
      picture(i + 1, w * 0.65, h * y, w * 0.28, h * 0.25, i % 2 ? -0.035 : 0.025, 12);
      tape(ctx, w * 0.79, h * y, w * 0.15, i % 2 ? -0.14 : 0.12);
    });
    tape(ctx, w * 0.3, h * 0.14, w * 0.2, -0.11);
    flower(ctx, w * 0.18, h * 0.84, w * 0.095);
  } else if (settings.composition === "midnight") {
    paperTexture(ctx, w, h, settings.background);
    ctx.strokeStyle = "#cfb778"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(w * 0.6, h * 0.21, w * 0.25, w * 0.2, -0.4, 0, Math.PI * 2); ctx.stroke();
    [[0.12, 0.09, -0.14], [0.49, 0.27, 0.12], [0.1, 0.49, 0.025], [0.49, 0.68, -0.09]].forEach(([x, y, r], i) => picture(i, w * x, h * y, w * 0.38, h * 0.27, r, 17, "instant"));
    ctx.strokeStyle = "#cfb778"; ctx.lineWidth = 2;
    for (const [x, y] of [[0.12, 0.43], [0.86, 0.12], [0.88, 0.59], [0.24, 0.91]]) {
      ctx.beginPath(); ctx.moveTo(w * x - 12, h * y); ctx.quadraticCurveTo(w * x, h * y - 8, w * x, h * y - 24); ctx.quadraticCurveTo(w * x + 2, h * y - 2, w * x + 14, h * y); ctx.quadraticCurveTo(w * x, h * y + 3, w * x, h * y + 24); ctx.quadraticCurveTo(w * x - 2, h * y + 2, w * x - 12, h * y); ctx.stroke();
    }
  } else if (settings.composition === "vellum") {
    paperTexture(ctx, w, h, settings.background);
    ctx.save(); ctx.translate(w * 0.1, h * 0.12); ctx.rotate(-0.06); ctx.fillStyle = "#fffdf3b0"; ctx.fillRect(0, 0, w * 0.68, h * 0.72); ctx.restore();
    ctx.strokeStyle = "#8c88734d"; ctx.lineWidth = 1; ctx.strokeRect(w * 0.035, h * 0.03, w * 0.93, h * 0.94);
    picture(0, w * 0.09, h * 0.13, w * 0.45, h * 0.59, -0.025, 9);
    picture(1, w * 0.46, h * 0.43, w * 0.45, h * 0.48, 0.025, 9);
    picture(2, w * 0.65, h * 0.08, w * 0.25, w * 0.25, 0, 7, "plain", "circle");
    picture(3, w * 0.12, Math.min(h * 0.79, h * 0.965 - w * 0.24), w * 0.24, w * 0.24, 0, 7, "plain", "circle");
  } else if (settings.composition === "gallery") {
    paperTexture(ctx, w, h, settings.background);
    picture(0, w * 0.065, h * 0.13, w * 0.51, h * 0.65, -0.018, 36, "gallery");
    [0.045, 0.365, 0.685].forEach((y, i) => picture(i + 1, w * 0.65, h * y, w * 0.28, h * 0.25, 0, 24, "gallery"));
    ctx.strokeStyle = "#8b795d"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(w * 0.18, h * 0.93); ctx.quadraticCurveTo(w * 0.37, h * 0.84, w * 0.51, h * 0.87); ctx.stroke();
    for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(w * (0.22 + i * 0.04), h * (0.91 - Math.sin(i / 7 * Math.PI / 2) * 0.04), w * 0.022, w * 0.008, -0.7 + i * 0.1, 0, Math.PI * 2); ctx.stroke(); }
  } else if (settings.composition === "papertrail") {
    ctx.fillStyle = "#20160f55"; ctx.fillRect(0, 0, w, h);
    [[0.025, 0.035, 0.55, 0.4, -0.025], [0.59, 0.08, 0.38, 0.38, 0.025], [0.035, 0.52, 0.45, 0.43, 0.02], [0.52, 0.55, 0.45, 0.41, -0.025]].forEach(([x, y, width, height, r], i) => picture(i, x * w, y * h, width * w, height * h, r, 13, "torn"));
    headphones(ctx, w * 0.52, h * 0.49, w * 0.2);
  } else if (settings.composition === "petals") {
    ctx.fillStyle = settings.background + "df"; ctx.fillRect(0, 0, w, h);
    picture(0, w * 0.085, h * 0.06, w * 0.53, h * 0.4, -0.04, 17);
    picture(1, w * 0.405, h * 0.52, w * 0.51, h * 0.4, 0.04, 17);
    picture(2, w * 0.7, h * 0.14, w * 0.245, w * 0.245, 0, 10, "plain", "circle");
    picture(3, w * 0.075, Math.min(h * 0.73, h * 0.965 - w * 0.265), w * 0.265, w * 0.265, 0, 10, "plain", "circle");
    lily(ctx, w * 0.63, h * 0.465, w * 0.13, 0.4);
    lily(ctx, w * 0.19, h * 0.88, w * 0.1, -0.6);
  } else drawEditorial(ctx, sources, settings, { picture, cutout, paperTexture, headphones });
}
