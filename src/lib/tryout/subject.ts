export type SubjectMask = { canvas: HTMLCanvasElement; coverage: number; found: boolean };
import type { ImageSegmenter } from "@mediapipe/tasks-vision";
type Reply = { id: number; width: number; height: number; values: Float32Array; error?: string };
let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (reply: Reply) => void; reject: (error: Error) => void }>();
let fallback: Promise<ImageSegmenter> | null = null;
let fallbackInstance: ImageSegmenter | null = null;
let fallbackQueue: Promise<unknown> = Promise.resolve();
let generation = 0;

function fallbackEngine() {
  if (!fallback) {
    const version = generation;
    fallback = (async () => {
      const { FilesetResolver, ImageSegmenter } = await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks("/tryout-ml/wasm");
      const engine = await ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: "/tryout-ml/selfie_segmenter.tflite", delegate: "CPU" },
        canvas: document.createElement("canvas"), runningMode: "IMAGE",
        outputConfidenceMasks: true, outputCategoryMask: false,
      });
      if (version !== generation) { engine.close(); throw new DOMException("Cancelled", "AbortError"); }
      fallbackInstance = engine;
      return engine;
    })().catch(error => { fallback = null; throw error; });
  }
  return fallback;
}

type SubjectInput = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
const inputSize = (node: SubjectInput) => node instanceof HTMLVideoElement ? { width: node.videoWidth, height: node.videoHeight } : node instanceof HTMLImageElement ? { width: node.naturalWidth, height: node.naturalHeight } : { width: node.width, height: node.height };
function fallbackAnalysis(node: SubjectInput, signal: AbortSignal): Promise<Reply> {
  const run = async () => {
    const engine = await fallbackEngine();
    // Yield between files so controls can paint on browsers without worker GL.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    signal.throwIfAborted();
    const { width, height } = inputSize(node);
    const input = document.createElement("canvas");
    const scale = Math.min(1, 384 / Math.max(width, height));
    input.width = Math.max(1, Math.round(width * scale)); input.height = Math.max(1, Math.round(height * scale));
    input.getContext("2d")!.drawImage(node, 0, 0, input.width, input.height);
    let output: Reply;
    engine.segment(input, result => {
      const mask = result.confidenceMasks?.[result.confidenceMasks.length - 1];
      if (!mask) throw new Error("The model returned no subject mask.");
      output = { id: 0, width: mask.width, height: mask.height, values: mask.getAsFloat32Array().slice() };
    });
    return output;
  };
  const result = fallbackQueue.then(run, run);
  fallbackQueue = result.catch(() => undefined);
  return result;
}

function runtime() {
  if (worker) return worker;
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
    throw new Error("Portrait effects need a browser with worker and OffscreenCanvas support. You can still use color looks and layouts.");
  }
  worker = new Worker("/tryout-ml/segment-worker.js");
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    const request = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) request?.reject(new Error(data.error));
    else request?.resolve(data);
  };
  worker.onerror = () => stopSubjectEngine(new Error("The portrait model couldn’t start. Try again, or use color looks."));
  return worker;
}

export function stopSubjectEngine(error: Error = new DOMException("Cancelled", "AbortError")) {
  generation++;
  fallbackInstance?.close(); fallbackInstance = null; fallback = null;
  worker?.terminate(); worker = null;
  for (const request of pending.values()) request.reject(error);
  pending.clear();
}

async function workerAnalysis(node: SubjectInput, signal: AbortSignal): Promise<Reply> {
  signal.throwIfAborted();
  const engine = runtime();
  const { width, height } = inputSize(node);
  const scale = Math.min(1, 384 / Math.max(width, height));
  const bitmap = await createImageBitmap(node, { resizeWidth: Math.max(1, Math.round(width * scale)), resizeHeight: Math.max(1, Math.round(height * scale)), resizeQuality: "low" });
  if (signal.aborted) { bitmap.close(); signal.throwIfAborted(); }
  const id = ++nextId;
  return await new Promise<Reply>((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener("abort", abort); pending.delete(id); };
    const abort = () => { cleanup(); reject(new DOMException("Cancelled", "AbortError")); };
    pending.set(id, { resolve: reply => { cleanup(); resolve(reply); }, reject: error => { cleanup(); reject(error); } });
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => stopSubjectEngine(new Error("Portrait analysis took too long. Check your connection and try again.")), 45000);
    try { engine.postMessage({ id, bitmap }, [bitmap]); }
    catch (error) { bitmap.close(); cleanup(); reject(error); }
  });
}

export async function detectSubject(node: SubjectInput, signal: AbortSignal): Promise<SubjectMask> {
  signal.throwIfAborted();
  const supportsWorker = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap !== "undefined";
  const result = supportsWorker ? await workerAnalysis(node, signal) : await fallbackAnalysis(node, signal);
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = result.width; canvas.height = result.height;
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.createImageData(result.width, result.height);
  let count = 0;
  for (let i = 0; i < result.values.length; i++) {
    const value = Math.max(0, Math.min(1, (result.values[i] - 0.12) / 0.76));
    pixels.data.set([255, 255, 255, Math.round(value * 255)], i * 4);
    if (value > 0.5) count++;
  }
  ctx.putImageData(pixels, 0, 0);
  const coverage = count / result.values.length;
  return { canvas, coverage, found: coverage > 0.015 && coverage < 0.98 };
}
