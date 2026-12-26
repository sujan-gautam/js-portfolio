export const DEPTH_MODEL = "depth-anything-v2-small@4472b7362082ad9968fee890ca0f1e5aca36b93d/q8";
export type Geometry = { width: number; height: number; values: Float32Array; focusX: number; focusY: number; luminance: number; color: [number, number, number]; spread: number; variation: number; model: string };
type Response = { id: number; width: number; height: number; depth: Float32Array; error?: string };
let worker: Worker;
let sequence = 0;
const requests = new Map<number, { resolve: (value: Response) => void; reject: (error: Error) => void }>();

export function stopDepthEngine(error: Error = new DOMException("Cancelled", "AbortError")) {
  worker?.terminate(); worker = undefined;
  for (const request of requests.values()) request.reject(error);
  requests.clear();
}
function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./depth.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const request = requests.get(data.id);
      requests.delete(data.id);
      if (data.error) request?.reject(new Error(data.error)); else request?.resolve(data);
    };
    worker.onerror = () => stopDepthEngine(new Error("Scene analysis couldn’t start. Retry, or keep using the layouts without scene light."));
  }
  return worker;
}

export async function estimateGeometry(node: HTMLImageElement | HTMLVideoElement, signal: AbortSignal): Promise<Geometry> {
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 252;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  // Composite transparent PNGs for analysis only; the renderer keeps their alpha.
  ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, 252, 252); ctx.drawImage(node, 0, 0, 252, 252);
  const image = ctx.getImageData(0, 0, 252, 252);
  const color: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < image.data.length; i += 4) for (let c = 0; c < 3; c++) color[c] += image.data[i + c] / (252 * 252);
  const engine = getWorker();
  const id = ++sequence;
  const result = await new Promise<Response>((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); requests.delete(id); signal.removeEventListener("abort", abort); };
    const abort = () => { cleanup(); reject(new DOMException("Cancelled", "AbortError")); };
    requests.set(id, { resolve: value => { cleanup(); resolve(value); }, reject: error => { cleanup(); reject(error); } });
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => stopDepthEngine(new Error("Scene analysis timed out. The first use loads a model of about 27 MB. Try again on a faster connection.")), 150000);
    try { engine.postMessage({ id, width: 252, height: 252, pixels: image.data }, [image.data.buffer]); }
    catch (error) { cleanup(); reject(error); }
  });
  signal.throwIfAborted();
  const sample = Array.from(result.depth.filter((_, i) => i % 16 === 0)).sort((a, b) => a - b);
  const low = sample[Math.floor(sample.length * 0.02)], high = sample[Math.floor(sample.length * 0.98)];
  const spread = Math.max(0.0001, high - low);
  let sx = 0, sy = 0, weight = 0, sum = 0, squares = 0;
  for (let i = 0; i < result.depth.length; i++) {
    const value = Math.max(0, Math.min(1, (result.depth[i] - low) / spread));
    result.depth[i] = value; sum += value; squares += value * value;
    const w = value ** 4;
    sx += (i % result.width) / result.width * w; sy += Math.floor(i / result.width) / result.height * w; weight += w;
  }
  return { width: result.width, height: result.height, values: result.depth, focusX: weight ? Math.max(0.2, Math.min(0.8, sx / weight)) : 0.5, focusY: weight ? Math.max(0.2, Math.min(0.8, sy / weight)) : 0.5, color, luminance: (color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722) / 255, spread: high - low, variation: Math.min(1, Math.max(0, (squares / result.depth.length - (sum / result.depth.length) ** 2) * 12)), model: DEPTH_MODEL };
}
