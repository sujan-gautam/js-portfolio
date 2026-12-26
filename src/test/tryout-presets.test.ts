import { describe, it, expect } from "vitest";
import { planVariants, PRESETS, usesSubjectCutout } from "../../shared/tryout/presets.js";
import { initialSettings, outputSize } from "@/lib/tryout/model";

describe("Scene collections", () => {
  it("registers distinct layouts and declares cutouts for preview and export", () => {
    expect(PRESETS).toHaveLength(24);
    expect(new Set(PRESETS.map(preset => preset.id)).size).toBe(PRESETS.length);
    expect(PRESETS.every(preset => preset.collection && preset.description)).toBe(true);
    expect(usesSubjectCutout("journal")).toBe(true);
    expect(usesSubjectCutout("cutframe")).toBe(true);
    expect(usesSubjectCutout("citysnaps")).toBe(true);
    expect(usesSubjectCutout("silvercamera")).toBe(true);
    expect(usesSubjectCutout("windows")).toBe(true);
    expect(usesSubjectCutout("rosereel")).toBe(false);
  });
  it("keeps every media reference in each variant without a browser selection limit", () => {
    const assets = Array.from({ length: 301 }, (_, i) => ({ id: `asset-${i}`, kind: i % 2 ? "image" : "video", width: 1920, height: 1080 }));
    const recipes = planVariants(assets, "story");
    expect(recipes).toHaveLength(PRESETS.length);
    for (const recipe of recipes) expect(recipe.assetIds).toEqual(assets.map(asset => asset.id));
    expect(new Set(recipes.map(recipe => recipe.settings.composition)).size).toBe(PRESETS.length);
    expect(planVariants(assets, "story")).toEqual(recipes);
    expect(recipes.every(recipe => !("text" in recipe.settings) && !("subtitle" in recipe.settings))).toBe(true);
  });
  it("ranks broad landscape layouts using actual dimensions", () => {
    const landscape = planVariants([{ id: "mountains", kind: "image", width: 2400, height: 900 }], "story");
    expect(landscape[0].presetId).toBe("panorama");
  });
  it("uses model-derived subject coverage to recommend a cutout composition", () => {
    const recipes = planVariants([{ id: "portrait", kind: "image", width: 900, height: 1600, analysis: { luminance: 0.5, personCoverage: 0.65, depthVariation: 0.4 } }], "story");
    expect(recipes[0].presetId).toBe("fieldnotes");
    expect(recipes[0].analysis.ranking).toBe("model-features+rules/v1");
  });
  it("exports a true 3840px long edge while preserving the canvas ratio", () => {
    expect(outputSize({ ...initialSettings, format: "story", resolution: "large" })).toEqual({ width: 2160, height: 3840 });
    expect(outputSize({ ...initialSettings, format: "post", resolution: "large" })).toEqual({ width: 3072, height: 3840 });
    expect(outputSize({ ...initialSettings, format: "square", resolution: "large" })).toEqual({ width: 3840, height: 3840 });
  });
});
