import { ResNetForImageClassification, Tensor, env } from "@huggingface/transformers";

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = "/tryout-ml/models/";
env.backends.onnx.wasm.wasmPaths = "/tryout-ml/ort/";
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
let classifier: ReturnType<typeof ResNetForImageClassification.from_pretrained>;
let queue = Promise.resolve();
self.onmessage = ({ data: { id, pixels, width, height } }) => {
  queue = queue.then(async () => {
    try {
      classifier ||= ResNetForImageClassification.from_pretrained("recap-resnet18", { dtype: "q8", device: "wasm", local_files_only: true });
      const engine = await classifier;
      const rgba = new Uint8ClampedArray(pixels), values = new Float32Array(width * height * 3), mean = [.485, .456, .406], std = [.229, .224, .225];
      for (let c = 0; c < 3; c++) for (let i = 0; i < width * height; i++) values[c * width * height + i] = (rgba[i * 4 + c] / 255 - mean[c]) / std[c];
      const input = new Tensor("float32", values, [1, 3, height, width]);
      const result = await engine({ pixel_values: input }), logits = Array.from(result.logits.data as Float32Array), max = Math.max(...logits);
      const exp = logits.map(value => Math.exp(value - max)), sum = exp.reduce((a, b) => a + b, 0), labels = (engine.config as unknown as { id2label: Record<string, string> }).id2label;
      const ranked = exp.map((value, index) => ({ label: labels[String(index)] || String(index), score: value / sum })).sort((a, b) => b.score - a.score).slice(0, 5);
      self.postMessage({ id, labels: ranked });
      input.dispose(); for (const tensor of Object.values(result)) (tensor as Tensor).dispose?.();
    } catch (error) { classifier = undefined; self.postMessage({ id, error: error instanceof Error ? error.message : "Scene analysis failed." }); }
  });
};
