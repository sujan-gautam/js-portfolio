import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createTryoutRouter } from "../routes/tryoutRoutes.js";

test("Year Recap API authenticates metadata plans and advertises actual output sizes", async () => {
  const key = "recap-test-client-key-12345678901234567890";
  const app = express(); app.use(createTryoutRouter({ clients: () => JSON.stringify([{ id: "recap-studio", key }]) }));
  const server = app.listen(0, "127.0.0.1"); await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const body = { assets: [{ id: "first", kind: "image", width: 2000, height: 3000, capturedAt: "2026-02-14T12:00:00.000Z", quality: .8, labels: ["seashore"] }, { id: "clip", kind: "video", width: 1920, height: 1080, duration: 4, quality: .7 }], settings: { year: 2026, style: "postcards", targetLength: 15 } };
  const post = (value, token = key) => fetch(`${base}/recaps`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(value) });
  try {
    const capabilities = await (await fetch(`${base}/capabilities`)).json();
    assert.equal(capabilities.recap.schema, "tryout.recap.v1"); assert.equal(capabilities.recap.hostedRendering, false);
    assert.equal(capabilities.recap.engine, "tryout.recap.canvas.v2");
    assert.deepEqual(capabilities.recap.outputSizes, [{ width: 1080, height: 1920 }, { width: 2160, height: 3840 }]);
    assert.equal((await post(body, "invalid")).status, 401);
    const response = await post(body); assert.equal(response.status, 200);
    const result = await response.json(); assert.equal(result.clientId, "recap-studio"); assert.equal(result.recipe.style, "postcards");
    assert.deepEqual(new Set(result.recipe.assetIds), new Set(["first", "clip"]));
    assert.equal((await post({ ...body, assets: [] })).status, 422);
    assert.equal((await post({ ...body, assets: [body.assets[0], body.assets[0]] })).status, 422);
    assert.equal((await post({ ...body, assets: [{ ...body.assets[0], quality: 2 }] })).status, 422);
    assert.equal((await post({ ...body, assets: Array.from({ length: 257 }, (_, index) => ({ ...body.assets[0], id: `photo-${index}` })) })).status, 422);
    assert.equal((await post({ ...body, settings: { ...body.settings, year: 0 } })).status, 422);
    assert.equal((await post({ ...body, settings: { ...body.settings, style: "missing" } })).status, 422);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
