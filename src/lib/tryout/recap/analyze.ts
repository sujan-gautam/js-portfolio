import { loadSources, releaseSources } from "../renderer";
import { seekVideoFrame } from "../scene";
import { detectSubject, stopSubjectEngine } from "../subject";
import { classifyMoment, stopRecapClassifier } from "./classify";
import { recapCategory } from "../../../../shared/tryout/recap.js";
import { releaseMoments, type RecapMoment } from "./model";
import type { MediaItem } from "../model";
import { filenameDate, calendarDay } from "./metadata";
import { decodeRecapPhoto } from "./photo";
import type { RecapImportFailure } from "./model";

const bounded = (value: number) => Math.max(0, Math.min(1, value));
async function captureDate(item: MediaItem): Promise<{ capturedAt?: string; dateSource?: string }> {
  try {
    let date: Date;
    if (item.kind === "image") {
      const { parse } = await import("exifr");
      const tags = await parse(item.file, ["DateTimeOriginal", "CreateDate"]);
      date = tags?.DateTimeOriginal || tags?.CreateDate;
    } else {
      const { Input, BlobSource, ALL_FORMATS } = await import("mediabunny");
      const input = new Input({ source: new BlobSource(item.file), formats: ALL_FORMATS });
      try { const tags = await input.getMetadataTags(); date = tags.date || tags.creationTime; } finally { input.dispose(); }
    }
    if (date instanceof Date && Number.isFinite(date.getTime()) && date.getFullYear() >= (item.kind === "image" ? 1900 : 1970) && date.getFullYear() <= 2200) return { capturedAt: calendarDay(date, item.kind === "image"), dateSource: "metadata" };
  } catch { /* Missing or malformed metadata keeps the moment undated. */ }
  const date = filenameDate(item.file.name);
  return date ? { capturedAt: date, dateSource: "filename" } : {};
}

export function inspectPixels(pixels: Uint8ClampedArray, width: number, height: number) {
  const gray = new Float32Array(width * height), color = [0, 0, 0];
  let sum = 0, extremes = 0, edges = 0, focusX = 0, focusY = 0, weight = 0;
  for (let i = 0; i < gray.length; i++) {
    const alpha = pixels[i * 4 + 3] / 255;
    const neutral = 229 * (1 - alpha), r = pixels[i * 4] * alpha + neutral, g = pixels[i * 4 + 1] * alpha + neutral, b = pixels[i * 4 + 2] * alpha + neutral;
    const value = (r * .2126 + g * .7152 + b * .0722) / 255;
    gray[i] = value; sum += value; if (value < .025 || value > .975) extremes++;
    color[0] += r / gray.length; color[1] += g / gray.length; color[2] += b / gray.length;
  }
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x, edge = Math.abs(gray[i - 1] - gray[i + 1]) + Math.abs(gray[i - width] - gray[i + width]);
    edges += edge; const w = edge * (1 - Math.abs(x / width - .5)) * (1 - Math.abs(y / height - .5));
    focusX += x / width * w; focusY += y / height * w; weight += w;
  }
  let hash = "", nibble = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const row = Math.min(height - 1, Math.floor((y + .5) / 8 * height));
    const a = gray[row * width + Math.min(width - 1, Math.floor(x / 9 * width))], b = gray[row * width + Math.min(width - 1, Math.floor((x + 1) / 9 * width))];
    nibble = nibble * 2 + Number(a > b); if ((y * 8 + x) % 4 === 3) { hash += nibble.toString(16); nibble = 0; }
  }
  const exposure = 1 - Math.min(1, Math.abs(sum / gray.length - .48) / .48);
  return { hash, color, quality: bounded(.45 * exposure + .35 * Math.min(1, edges / gray.length * 12) + .2 * (1 - extremes / gray.length)), focusX: weight ? Math.max(.18, Math.min(.82, focusX / weight)) : .5, focusY: weight ? Math.max(.18, Math.min(.82, focusY / weight)) : .5 };
}

export async function analyzeRecap(items: MediaItem[], ai: boolean, signal: AbortSignal, progress: (done: number, total: number, stage: string) => void) {
  const moments: RecapMoment[] = [], failures: RecapImportFailure[] = [], warnings = new Set<string>();
  let scenesAvailable = ai, subjectsAvailable = ai;
  try {
    for (let index = 0; index < items.length; index++) {
      signal.throwIfAborted(); const item = items[index];
      progress(index, items.length, "Reading moments");
      let decoded: Awaited<ReturnType<typeof decodeRecapPhoto>> | null = null;
      let sample: HTMLCanvasElement | null = null, thumbnailUrl = "";
      try {
        if (item.kind === "image") decoded = await decodeRecapPhoto(item, signal);
        else {
          const sources = await loadSources([item], signal), source = sources[0];
          decoded = { node: source.node, width: source.width, height: source.height, dispose: () => releaseSources(sources) };
        }
        const { node, width, height } = decoded;
        const duration = node instanceof HTMLVideoElement && Number.isFinite(node.duration) ? node.duration : 0;
        sample = document.createElement("canvas");
        const scale = Math.min(1, 640 / Math.max(width, height));
        sample.width = Math.max(9, Math.round(width * scale)); sample.height = Math.max(8, Math.round(height * scale));
        const ctx = sample.getContext("2d", { willReadFrequently: true })!;
        let best = -1, stamp = 0;
        const measure = () => { ctx.clearRect(0, 0, sample!.width, sample!.height); ctx.drawImage(node, 0, 0, sample!.width, sample!.height); return inspectPixels(ctx.getImageData(0, 0, sample!.width, sample!.height).data, sample!.width, sample!.height); };
        if (node instanceof HTMLVideoElement && duration > 0) {
          node.pause();
          for (const fraction of [.15, .5, .8]) {
            await seekVideoFrame(node, Math.min(duration - .03, Math.max(0, duration * fraction)), signal);
            const quality = measure().quality; if (quality > best) { best = quality; stamp = node.currentTime; }
          }
          await seekVideoFrame(node, stamp, signal);
        }
        const analysis = measure(); let labels: string[] = [], personCoverage = 0;
        // Release the original camera decode before loading or running either model.
        decoded.dispose(); decoded = null;
        let scenesAnalyzed = false, subjectsAnalyzed = false;
        if (scenesAvailable || subjectsAvailable) {
          progress(index, items.length, "Finding scenes & subjects");
          if (scenesAvailable) try {
            labels = (await classifyMoment(sample, signal)).filter(label => label.score > .025).map(label => label.label); scenesAnalyzed = true;
          } catch (error) {
            if (signal.aborted) throw error;
            scenesAvailable = false; stopRecapClassifier(); warnings.add("Scene AI was unavailable. Those moments use measured image detail.");
          }
          if (subjectsAvailable) try {
            const matte = await detectSubject(sample, signal); subjectsAnalyzed = true; personCoverage = matte.found ? matte.coverage : 0;
            try {
              if (matte.found) {
                const mask = matte.canvas.getContext("2d")!.getImageData(0, 0, matte.canvas.width, matte.canvas.height).data;
                let x = 0, y = 0, count = 0;
                const rows = new Uint32Array(matte.canvas.height);
                for (let i = 0; i < mask.length / 4; i++) if (mask[i * 4 + 3] > 180) { const row = Math.floor(i / matte.canvas.width); x += (i % matte.canvas.width) / matte.canvas.width; y += row / matte.canvas.height; rows[row]++; count++; }
                if (count) {
                  let mass = 0, top = 0; for (; top < rows.length - 1; top++) { mass += rows[top]; if (mass >= count * .06) break; }
                  const upperSubject = top / matte.canvas.height;
                  analysis.focusX = Math.max(.1, Math.min(.9, x / count));
                  analysis.focusY = Math.max(.08, Math.min(.85, upperSubject + (y / count - upperSubject) * .28));
                }
              }
            } finally { matte.canvas.width = matte.canvas.height = 0; }
          } catch (error) {
            if (signal.aborted) throw error;
            subjectsAvailable = false; stopSubjectEngine(); warnings.add("Subject AI was unavailable. You can still adjust every frame.");
          }
        }
        const blob = await new Promise<Blob>((resolve, reject) => sample!.toBlob(value => value ? resolve(value) : reject(new Error("Couldn't prepare this moment.")), "image/png"));
        signal.throwIfAborted();
        thumbnailUrl = URL.createObjectURL(blob);
        const thumbnail = new Image(); thumbnail.src = thumbnailUrl; await thumbnail.decode();
        const date = await captureDate(item);
        signal.throwIfAborted();
        moments.push({ item, thumbnail, thumbnailUrl, clipStart: Math.max(0, stamp - .6), duration, caption: "", ai: scenesAnalyzed && subjectsAnalyzed, descriptor: { id: item.id, kind: item.kind, width, height, duration, ...analysis, ...date, personCoverage, labels, category: recapCategory(labels, personCoverage) } });
        thumbnailUrl = "";
      } catch (error) {
        if (signal.aborted) throw error;
        failures.push({ id: item.id, name: item.file.name, message: error instanceof Error ? error.message : "Couldn't read this file. Retry or choose a JPEG/PNG copy." });
      } finally {
        decoded?.dispose(); if (sample) sample.width = sample.height = 0;
        if (thumbnailUrl) URL.revokeObjectURL(thumbnailUrl);
        progress(index + 1, items.length, "Organizing the edit");
      }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return { moments, failures, warnings: [...warnings] };
  } catch (error) { releaseMoments(moments); throw error; }
  finally { stopRecapClassifier(); stopSubjectEngine(); }
}
