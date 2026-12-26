import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { PRESETS } from "../../shared/tryout/presets.js";
import { FILTER_PRESETS, FILTER_EFFECTS, createFilter, normalizeFilter } from "../../shared/tryout/filters.js";
import { createTryoutRouter } from "../routes/tryoutRoutes.js";

test("Tryout API validates tenant keys, metadata and recipe versions", async () => {
  const app = express();
  const key = "tryout-test-client-key-12345678901234567890";
  app.use("/api/tryout/v1", createTryoutRouter({ clients: () => JSON.stringify([{ id: "studio", key }]) }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/tryout/v1`;
  const body = { format: "story", assets: [{ id: "landscape", kind: "image", width: 1600, height: 900, analysis: { luminance: 0.4 } }] };
  const post = (value, authorization = `Bearer ${key}`) => fetch(`${base}/plans`, { method: "POST", headers: { "content-type": "application/json", authorization }, body: JSON.stringify(value) });
  try {
    const capabilities = await (await fetch(`${base}/capabilities`)).json();
    assert.equal(capabilities.capabilities.hostedRendering, false);
    assert.equal(capabilities.filters.schema, "tryout.filter.v1");
    assert.equal(capabilities.filters.engine, "tryout.optics.v1");
    assert.deepEqual(capabilities.filters.presets.map(preset => preset.id), FILTER_PRESETS.map(preset => preset.id));
    assert.deepEqual(Object.keys(capabilities.filters.effects), Object.keys(FILTER_EFFECTS));
    for (const preset of capabilities.filters.presets) assert.ok(normalizeFilter(createFilter(preset.id)).effects.length > 0);
    assert.equal((await post(body, "Bearer invalid")).status, 401);
    assert.equal((await post(body, key)).status, 401);
    const response = await post(body);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.clientId, "studio");
    assert.equal(result.recipes.length, PRESETS.length);
    assert.equal((await fetch(`${base}/renders`, { headers: { authorization: `Bearer ${key}` } })).status, 404);
    assert.equal(new Set(result.recipes.map(recipe => recipe.settings.composition)).size, PRESETS.length);
    assert.ok(result.recipes.every(recipe => recipe.schema === "tryout.recipe.v1" && recipe.assetIds[0] === "landscape"));
    assert.equal((await post({ ...body, assets: [...body.assets, ...body.assets] })).status, 422);
    assert.equal((await post({ ...body, assets: [{ ...body.assets[0], width: -1 }] })).status, 422);
    assert.equal((await post({ ...body, format: "invalid" })).status, 422);
    assert.equal((await post({ ...body, assets: [] })).status, 422);
    assert.equal((await post({ ...body, padding: "x".repeat(270000) })).status, 413);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test("Tryout planning API is unavailable when client credentials are absent", async () => {
  const app = express(); app.use(createTryoutRouter({ clients: () => "" }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/plans`, { method: "POST" });
    assert.equal(response.status, 503);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
