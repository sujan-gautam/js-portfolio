import { AutoModel, Tensor, env } from "@huggingface/transformers";

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = "/tryout-ml/models/";
env.backends.onnx.wasm.wasmPaths = "/tryout-ml/ort/";
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
let model: Promise<Awaited<ReturnType<typeof AutoModel.from_pretrained>>>;
let queue = Promise.resolve();

self.onmessage = ({ data: { id, pixels, width, height } }) => {
  queue = queue.then(async () => {
    try {
      model ||= AutoModel.from_pretrained("depth-anything-v2-small", { dtype: "q8", device: "wasm", local_files_only: true });
      const engine = await model;
      const values = new Float32Array(width * height * 3);
      const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
      for (let c = 0; c < 3; c++) for (let i = 0; i < width * height; i++) values[c * width * height + i] = (pixels[i * 4 + c] / 255 - mean[c]) / std[c];
      const input = new Tensor("float32", values, [1, 3, height, width]);
      const result = await engine({ pixel_values: input });
      const tensor = result.predicted_depth;
      const depth = new Float32Array(tensor.data);
      const dims = tensor.dims;
      self.postMessage({ id, width: dims[dims.length - 1], height: dims[dims.length - 2], depth }, { transfer: [depth.buffer] });
      input.dispose();
      for (const value of Object.values(result)) (value as Tensor).dispose?.();
    } catch (error) {
      model = undefined;
      self.postMessage({ id, error: error instanceof Error ? error.message : "Scene analysis failed." });
    }
  });
};
