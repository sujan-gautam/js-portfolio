import express from "express";
import { timingSafeEqual } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { PRESETS, RECIPE_VERSION, ENGINE_VERSION, planVariants } from "../../shared/tryout/presets.js";
import { FILTER_SCHEMA, FILTER_ENGINE, FILTER_EFFECTS, FILTER_PRESETS } from "../../shared/tryout/filters.js";

export function createTryoutRouter({ clients = () => process.env.TRYOUT_API_CLIENTS } = {}) {
  const router = express.Router();
  router.use((_req, res, next) => { res.set({ "X-Robots-Tag": "noindex", "Cache-Control": "no-store" }); next(); });
  router.get("/capabilities", (_req, res) => res.json({
    api: "tryout.v1", recipe: RECIPE_VERSION, engine: ENGINE_VERSION,
    capabilities: { planning: true, hostedRendering: false, uploads: false, billing: false },
    models: ["depth-anything-v2-small/q8", "mediapipe-selfie-segmenter/v1"],
    maxAssetsPerPlan: 256, presets: PRESETS,
    filters: { schema: FILTER_SCHEMA, engine: FILTER_ENGINE, effects: FILTER_EFFECTS, presets: FILTER_PRESETS },
  }));
  router.use((req, res, next) => {
    let entries;
    try {
      entries = JSON.parse(clients() || "[]");
      if (!Array.isArray(entries) || !entries.length || entries.some(client => !client || typeof client.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(client.id) || typeof client.key !== "string" || client.key.length < 32) || new Set(entries.map(client => client.id)).size !== entries.length || new Set(entries.map(client => client.key)).size !== entries.length) throw new Error("Unconfigured");
    } catch { return res.status(503).json({ error: { code: "API_NOT_CONFIGURED", message: "API clients have not been configured." } }); }
    const token = /^Bearer\s+(\S+)$/i.exec(req.get("authorization") || "")?.[1] || "";
    const bytes = Buffer.from(token);
    const client = entries.find(entry => {
      const expected = Buffer.from(entry.key);
      return bytes.length === expected.length && timingSafeEqual(bytes, expected);
    });
    if (!client) return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "A valid bearer API key is required." } });
    req.tryoutClient = client.id;
    next();
  });
  router.use(rateLimit({ windowMs: 60000, limit: 60, keyGenerator: req => req.tryoutClient, standardHeaders: "draft-8", legacyHeaders: false }));
  router.use(express.json({ limit: "256kb" }));
  router.post("/plans", (req, res) => {
    try {
      if (!req.body || !Array.isArray(req.body.assets) || req.body.assets.length > 256) throw new Error("Provide between 1 and 256 asset descriptors. Batch larger selections.");
      return res.json({ api: "tryout.v1", clientId: req.tryoutClient, recipes: planVariants(req.body.assets, req.body.format || "story") });
    } catch (error) { return res.status(422).json({ error: { code: "INVALID_PLAN", message: error.message } }); }
  });
  router.use((_req, res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "Unknown Tryout API route." } }));
  router.use((error, _req, res, _next) => res.status(error.type === "entity.too.large" ? 413 : 400).json({ error: { code: "INVALID_REQUEST", message: "Send a valid JSON request within 256 KB." } }));
  return router;
}
export default createTryoutRouter();
