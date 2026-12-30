type Label = { label: string; score: number };
type Reply = { id: number; labels: Label[]; error?: string };
let worker: Worker | null = null;
let sequence = 0;
const requests = new Map<number, { resolve: (labels: Label[]) => void; reject: (error: Error) => void }>();
export function stopRecapClassifier(error: Error = new DOMException("Cancelled", "AbortError")) {
  worker?.terminate(); worker = null;
  for (const request of requests.values()) request.reject(error);
  requests.clear();
}
export function classifyMoment(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Label[]> {
  signal.throwIfAborted();
  if (!worker) {
    worker = new Worker(new URL("./classify.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const request = requests.get(data.id); requests.delete(data.id);
      if (data.error) request?.reject(new Error(data.error)); else request?.resolve(data.labels);
    };
    worker.onerror = () => stopRecapClassifier(new Error("Scene analysis couldn't start. Retry, or choose a quick edit."));
  }
  // Match the pinned ResNet processor: resize the short edge to 256, then
  // centre-crop 224. A DOM canvas keeps worker inference usable on iOS ports
  // without OffscreenCanvas image-resizing support.
  const input = document.createElement("canvas"); input.width = input.height = 224;
  const scale = 256 / Math.min(canvas.width, canvas.height), ctx = input.getContext("2d")!;
  ctx.drawImage(canvas, (224 - canvas.width * scale) / 2, (224 - canvas.height * scale) / 2, canvas.width * scale, canvas.height * scale);
  const pixels = ctx.getImageData(0, 0, 224, 224); input.width = input.height = 0;
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); requests.delete(id); signal.removeEventListener("abort", abort); };
    const abort = () => { cleanup(); reject(new DOMException("Cancelled", "AbortError")); };
    const timer = setTimeout(() => stopRecapClassifier(new Error("The scene model took too long to load. Retry or use a quick edit.")), 120000);
    requests.set(id, { resolve: value => { cleanup(); resolve(value); }, reject: error => { cleanup(); reject(error); } });
    signal.addEventListener("abort", abort, { once: true });
    worker.postMessage({ id, pixels: pixels.data.buffer, width: pixels.width, height: pixels.height }, [pixels.data.buffer]);
  });
}
