import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { readFileSync } from "node:fs";

// Serve the pinned classic-worker runtime locally. WASM stays out of the app
// bundle and downloads only when a visitor enables a portrait effect.
function tryoutVisionAssets() {
  const root = path.resolve(__dirname, "node_modules/@mediapipe/tasks-vision");
  const files = ["vision-runtime.js", "wasm/vision_wasm_internal.js", "wasm/vision_wasm_internal.wasm", "wasm/vision_wasm_nosimd_internal.js", "wasm/vision_wasm_nosimd_internal.wasm"];
  const asset = (file: string) => readFileSync(path.join(root, file === "vision-runtime.js" ? "vision_bundle.cjs" : file));
  const ortRoot = path.resolve(__dirname, "node_modules/onnxruntime-web/dist");
  const ortFiles = ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"];
  return {
    name: "tryout-vision-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const ort = req.url?.split("?")[0].replace(/^\/tryout-ml\/ort\//, "");
        if (req.url?.startsWith("/tryout-ml/ort/") && ortFiles.includes(ort)) {
          res.setHeader("Content-Type", ort.endsWith(".wasm") ? "application/wasm" : "text/javascript");
          return res.end(readFileSync(path.join(ortRoot, ort)));
        }
        const file = req.url?.split("?")[0].replace(/^\/tryout-ml\//, "");
        if (!req.url?.startsWith("/tryout-ml/") || !files.includes(file)) return next();
        res.setHeader("Content-Type", file.endsWith(".wasm") ? "application/wasm" : "text/javascript");
        res.end(asset(file));
      });
    },
    generateBundle() {
      for (const file of files) this.emitFile({ type: "asset", fileName: `tryout-ml/${file}`, source: asset(file) });
      for (const file of ortFiles) this.emitFile({ type: "asset", fileName: `tryout-ml/ort/${file}`, source: readFileSync(path.join(ortRoot, file)) });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), tryoutVisionAssets()].filter(Boolean),
  worker: { format: "es" },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
