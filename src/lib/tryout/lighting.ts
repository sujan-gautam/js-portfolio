import type { Scene } from "./model";
import type { SubjectMask } from "./subject";
import { gradePixels } from "./color";

export type PortraitSource = {
  node: HTMLImageElement | HTMLVideoElement;
  width: number; height: number;
  matte?: SubjectMask;
  disposed?: boolean;
  treatment?: { key: string; canvas: HTMLCanvasElement };
};

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  return canvas;
}

/** Compositing is driven by the model's person mask, not a fixed oval. */
export function portraitTreatment(source: PortraitSource, scene: Scene, strength: number, position: number, resolution?: number): CanvasImageSource {
  if (scene === "none" || !source.matte?.found || strength <= 0) return source.node;
  const video = source.node instanceof HTMLVideoElement;
  const key = `${scene}:${strength}:${position}:${resolution || 0}`;
  if (!video && source.treatment?.key === key) return source.treatment.canvas;
  const scale = Math.min(1, (resolution || (video ? 960 : 1600)) / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale)), height = Math.max(1, Math.round(source.height * scale));
  const output = source.treatment?.canvas || surface(width, height);
  output.width = width; output.height = height;
  const ctx = output.getContext("2d")!;
  const foreground = surface(width, height);
  const fg = foreground.getContext("2d", { willReadFrequently: scene === "spotlight" })!;
  const x = width * (0.15 + position / 100 * 0.7);
  const radial = (color: string, px = x, py = height * 0.3, radius = height * 0.7) => {
    const gradient = ctx.createRadialGradient(px, py, 0, px, py, radius);
    gradient.addColorStop(0, color); gradient.addColorStop(1, "transparent");
    return gradient;
  };
  // A low-resolution background is smoothly upsampled for a portable soft-focus
  // effect. This also works where CanvasRenderingContext2D.filter is absent.
  const background = surface(32, Math.max(1, Math.round(32 * height / width)));
  background.getContext("2d")!.drawImage(source.node, 0, 0, background.width, background.height);
  ctx.drawImage(background, 0, 0, width, height);
  ctx.fillStyle = scene === "paper" ? "#e9e1d2" : scene === "spotlight" ? "#111215" : "#080c1688";
  ctx.fillRect(0, 0, width, height);

  if (scene === "window") {
    ctx.fillStyle = radial("#ffe0a9dd", x, height * 0.12, height);
    ctx.fillRect(0, 0, width, height);
    ctx.save(); ctx.translate(x, 0); ctx.rotate(-0.45);
    ctx.fillStyle = "#342b2655";
    for (let i = -3; i < 5; i++) ctx.fillRect(i * width * 0.27, -height, width * 0.08, height * 3);
    ctx.restore();
  } else if (scene === "halo") {
    ctx.fillStyle = radial("#ff9a5477"); ctx.fillRect(0, 0, width, height);
    const disc = ctx.createRadialGradient(x, height * 0.31, width * 0.08, x, height * 0.31, width * 0.43);
    disc.addColorStop(0, "#fff1ca"); disc.addColorStop(0.8, "#f7b45b"); disc.addColorStop(1, "#e87b3a00");
    ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(x, height * 0.31, width * 0.43, 0, Math.PI * 2); ctx.fill();
  } else if (scene === "prism") {
    ctx.fillStyle = radial("#e3865dcc", width * 0.1); ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = radial("#2bdbefaa", width * 0.95); ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#b2f1edbb"; ctx.lineWidth = Math.max(2, width * 0.012);
    ctx.beginPath(); ctx.ellipse(x, height * 0.4, width * 0.48, height * 0.4, -0.5, -2.5, 1.6); ctx.stroke();
  } else if (scene === "spotlight") {
    ctx.fillStyle = radial("#bfc0bd99", x, height * 0.2, height * 0.65); ctx.fillRect(0, 0, width, height);
  } else if (scene === "paper") {
    // Offset silhouette is behind the actual ML cutout, never a generic shape.
    const shadow = surface(width, height);
    const shadowCtx = shadow.getContext("2d")!;
    shadowCtx.drawImage(source.matte.canvas, 0, 0, width, height);
    shadowCtx.globalCompositeOperation = "source-in"; shadowCtx.fillStyle = "#5e513f"; shadowCtx.fillRect(0, 0, width, height);
    ctx.save(); ctx.globalAlpha = 0.22;
    ctx.drawImage(shadow, width * (position / 100 * 0.09), height * 0.018); ctx.restore();
  }

  fg.drawImage(source.node, 0, 0, width, height);
  if (scene === "spotlight") {
    const pixels = fg.getImageData(0, 0, width, height);
    gradePixels(pixels.data, "carbon", 100); fg.putImageData(pixels, 0, 0);
  }
  fg.globalCompositeOperation = "destination-in";
  fg.drawImage(source.matte.canvas, 0, 0, width, height);
  if (scene !== "paper") {
    fg.globalCompositeOperation = "source-atop";
    const light = fg.createLinearGradient(0, 0, width, height * 0.25);
    if (scene === "prism") { light.addColorStop(0, "#ee95594d"); light.addColorStop(0.5, "#ffffff00"); light.addColorStop(1, "#6ddde94d"); }
    else { light.addColorStop(0, scene === "spotlight" ? "#eeeeea22" : "#ffe3ad44"); light.addColorStop(Math.max(0.1, Math.min(0.9, position / 100)), "#ffffff0a"); light.addColorStop(1, "#050c252f"); }
    fg.fillStyle = light; fg.fillRect(0, 0, width, height);
  }
  ctx.drawImage(foreground, 0, 0);
  if (strength < 100) {
    ctx.globalAlpha = 1 - strength / 100;
    ctx.drawImage(source.node, 0, 0, width, height); ctx.globalAlpha = 1;
  }
  source.treatment = { key, canvas: output };
  return output;
}
