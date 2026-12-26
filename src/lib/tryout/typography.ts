import type { Settings } from "./model";

export const textFonts = { modern: 'Inter, Arial, sans-serif', serif: 'Georgia, "Times New Roman", serif', hand: 'Caveat, cursive' };
let fontsReady: Promise<unknown> | undefined;
export function prepareTypography() {
  return fontsReady ||= document.fonts.load("600 56px Caveat");
}
function font(settings: Settings, size: number, family = settings.textFont) {
  return `${family === "serif" ? "italic 600" : family === "hand" ? "600" : "800"} ${size}px ${textFonts[family] || textFonts.modern}`;
}
function linesFor(ctx: CanvasRenderingContext2D, text: string, width: number, limit: number) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      if (ctx.measureText(word).width > width) {
        if (line) { lines.push(line); line = ""; }
        for (const letter of Array.from(word)) {
          if (line && ctx.measureText(line + letter).width > width) { lines.push(line); line = ""; }
          line += letter;
        }
      } else if (line && ctx.measureText(line + " " + word).width > width) { lines.push(line); line = word; }
      else line += (line ? " " : "") + word;
    }
    lines.push(line);
  }
  const visible = lines.slice(0, limit);
  if (lines.length > limit) {
    let last = visible[limit - 1];
    while (last && ctx.measureText(last + "…").width > width) last = last.slice(0, -1);
    visible[limit - 1] = last + "…";
  }
  return visible;
}

/** Only user-entered words are rendered. No preset inserts names or dates. */
export function drawUserText(ctx: CanvasRenderingContext2D, settings: Settings, width: number, height: number) {
  const title = settings.text.trim(), caption = settings.composition === "cafenotes" ? "" : (settings.subtitle || "").trim();
  if (!title && !caption) return;
  const size = Math.max(24, Math.min(140, settings.textSize || 56));
  const color = settings.textColor || "#fff9ee";
  const style = settings.textStyle || "plain";
  const align = settings.textAlign || "center";
  ctx.save(); ctx.textBaseline = "top"; ctx.font = font(settings, size); ctx.fillStyle = color;
  const maxWidth = width * (style === "note" ? 0.57 : 0.85);
  let words = title;
  if (style === "mixed" && !words.includes("\n")) {
    const parts = words.split(/\s+/); const middle = Math.ceil(parts.length / 2);
    if (parts.length > 1) words = parts.slice(0, middle).join(" ") + "\n" + parts.slice(middle).join(" ");
  }
  const lines = title ? linesFor(ctx, words, maxWidth, 4) : [];
  ctx.font = `500 ${Math.max(24, size * 0.48)}px ${textFonts[settings.textFont] || textFonts.modern}`;
  const captions = caption ? linesFor(ctx, caption, maxWidth, 3) : [];
  const lineHeight = size * 1.12, captionHeight = Math.max(28, size * 0.55);
  const captionBlock = captions.length ? 20 + captions.length * captionHeight : 0;
  const blockHeight = lines.length * lineHeight + captionBlock;
  let y = settings.textPosition === "top" ? height * 0.055 : settings.textPosition === "center" ? (height - blockHeight) / 2 : height * 0.94 - blockHeight;
  y = Math.max(30, Math.min(height - blockHeight - 30, y));
  ctx.font = font(settings, size);
  const radius = width * 0.3, letters = style === "arc" ? Array.from(title.replace(/\s+/g, " ")) : [];
  const total = letters.reduce((sum, letter) => sum + ctx.measureText(letter).width, 0);
  const span = Math.min(Math.PI * 1.12, total / radius);
  const factor = total > 0 ? Math.min(1, radius * span / total) : 1;
  // Long headings use normal wrapping rather than shrinking to unreadable type.
  const curved = style === "arc" && title && /^[\u0020-\u024f\n]+$/.test(title) && factor >= 0.65;
  const minCy = radius + size * factor + 30;
  const maxCy = height - 30 - captionBlock + radius * Math.cos(span / 2) - size * factor * 0.3;
  const desiredCy = settings.textPosition === "center" ? height * 0.57 : settings.textPosition === "top" ? height * 0.055 + radius + size * factor : maxCy;
  const cy = Math.max(minCy, Math.min(maxCy, desiredCy));
  const arcBottom = cy - radius * Math.cos(span / 2) + size * factor * 0.3;
  const captionY = curved ? settings.textPosition === "center" ? height * 0.91 - captions.length * captionHeight : arcBottom + 20 : y + lines.length * lineHeight + 20;
  const lightInk = parseInt(color.slice(1, 3), 16) + parseInt(color.slice(3, 5), 16) + parseInt(color.slice(5, 7), 16) > 420;
  if (style === "note") {
    ctx.shadowColor = "#00000055"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 10;
    ctx.fillStyle = lightInk ? "#25241fec" : "#fff8e9f2";
    ctx.fillRect(width * 0.17, y - 25, width * 0.66, blockHeight + 55);
    ctx.shadowColor = "transparent";
  } else if (settings.textBackdrop) {
    const band = (top: number, height: number) => {
      const scrim = ctx.createLinearGradient(0, top - 35, 0, top + height + 45);
      scrim.addColorStop(0, "transparent"); scrim.addColorStop(0.5, lightInk ? "#00000066" : "#fff7e199"); scrim.addColorStop(1, "transparent");
      ctx.fillStyle = scrim; ctx.fillRect(0, top - 35, width, height + 80);
    };
    if (curved) {
      const top = cy - radius - size * factor;
      band(top, arcBottom - top);
      if (captions.length) band(captionY, captions.length * captionHeight);
    } else band(y, blockHeight);
  }
  ctx.fillStyle = color; ctx.textAlign = align;
  const x = align === "left" ? (width - maxWidth) / 2 : align === "right" ? (width + maxWidth) / 2 : width / 2;
  ctx.shadowColor = lightInk ? "#00000088" : "#ffffff66"; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
  if (curved) {
    ctx.font = font(settings, size);
    let angle = -Math.PI / 2 - span / 2;
    ctx.font = font(settings, size * factor); ctx.textAlign = "center"; ctx.textBaseline = "bottom";
    for (const letter of letters) {
      const advance = ctx.measureText(letter).width / radius;
      ctx.save(); ctx.translate(width / 2 + Math.cos(angle + advance / 2) * radius, cy + Math.sin(angle + advance / 2) * radius); ctx.rotate(angle + advance / 2 + Math.PI / 2); ctx.fillText(letter, 0, 0); ctx.restore(); angle += advance;
    }
    y = captionY; ctx.textBaseline = "top"; ctx.textAlign = align;
  } else {
    lines.forEach((line, index) => {
      ctx.font = font(settings, size, style === "mixed" && index > 0 ? "hand" : settings.textFont);
      ctx.fillText(line, x, y, maxWidth); y += lineHeight;
    });
  }
  ctx.shadowBlur = 3;
  ctx.font = `500 ${Math.max(24, size * 0.48)}px ${textFonts[settings.textFont] || textFonts.modern}`;
  if (captions.length && !curved) y += 20;
  captions.forEach(line => { ctx.fillText(line, x, y, maxWidth); y += captionHeight; });
  ctx.restore();
}

export function drawLightWash(ctx: CanvasRenderingContext2D, settings: Settings, width: number, height: number) {
  if (!settings.gradient || settings.gradient === "none" || !settings.glowStrength) return;
  const palettes = { amber: ["#ffba63", "#ed885f"], peach: ["#ffc5ad", "#d2b4ee"], aurora: ["#86ddd1", "#c095ef"], blue: ["#81bde2", "#8b8fdf"] };
  const colors = palettes[settings.gradient];
  ctx.save(); ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = settings.glowStrength / 100 * 0.55;
  for (let i = 0; i < 2; i++) {
    const x = width * (i ? 0.95 : 0.02), y = height * (i ? 0.8 : 0.08);
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, Math.max(width, height) * 0.7);
    gradient.addColorStop(0, colors[i]); gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}
