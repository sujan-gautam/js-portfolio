/* global importScripts */
// Classic worker is required by MediaPipe's WASM loader. All runtime assets
// and the model are same-origin. No image bytes are sent over the network.
let engine;
async function getEngine() {
  if (!engine) engine = (async () => {
    self.exports = {};
    importScripts("/tryout-ml/vision-runtime.js");
    const { FilesetResolver, ImageSegmenter } = self.exports;
    delete self.exports;
    const files = await FilesetResolver.forVisionTasks("/tryout-ml/wasm");
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: "/tryout-ml/selfie_segmenter.tflite", delegate: "CPU" },
      canvas: new OffscreenCanvas(1, 1),
      runningMode: "IMAGE",
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  })().catch(error => { engine = null; throw error; });
  return engine;
}

self.onmessage = async ({ data: { id, bitmap } }) => {
  try {
    const segmenter = await getEngine();
    segmenter.segment(bitmap, result => {
      const mask = result.confidenceMasks?.[result.confidenceMasks.length - 1];
      if (!mask) throw new Error("The model returned no subject mask.");
      const values = mask.getAsFloat32Array().slice();
      self.postMessage({ id, width: mask.width, height: mask.height, values }, [values.buffer]);
    });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : "Portrait analysis failed." });
  } finally {
    bitmap.close();
  }
};
