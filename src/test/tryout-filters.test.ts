import { describe, expect, it } from "vitest";
import { FILTER_PRESETS, createEffect, createFilter, normalizeFilter } from "../../shared/tryout/filters.js";
import { applyFilterPixels, type FilterConfig } from "@/lib/tryout/filters";

function frame(width = 96, height = 96) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    pixels.set([x / width * 255, y / height * 255, (x + y) / (width + height) * 255, (x + y) % 3 ? 255 : 127], i);
    if ((x - width * 0.52) ** 2 + (y - height * 0.48) ** 2 < 100) pixels.set([255, 255, 255, 255], i);
  }
  pixels.set([120, 65, 10, 0], 0);
  return pixels;
}
const single = (type: string, params = {}): FilterConfig => ({ ...createFilter(), effects: [createEffect(type, params)] });

describe("Tryout optical filters", () => {
  it("keeps alpha and invisible RGB intact, with exact zero-strength and disabled bypasses", () => {
    const input = frame();
    for (const preset of FILTER_PRESETS) {
      const config = createFilter(preset.id), output = input.slice();
      applyFilterPixels(output, 96, 96, config);
      expect(output.every((value, i) => i % 4 !== 3 || value === input[i])).toBe(true);
      expect(output.slice(0, 4)).toEqual(input.slice(0, 4));
      for (const bypass of [{ ...config, strength: 0 }, { ...config, effects: config.effects.map(effect => ({ ...effect, enabled: false })) }]) {
        const pixels = input.slice(); applyFilterPixels(pixels, 96, 96, bypass); expect(pixels.every((value, i) => value === input[i])).toBe(true);
      }
    }
  });

  it("emits bloom from highlights, and halation into neighboring pixels rather than dark flat images", () => {
    const dark = new Uint8ClampedArray(96 * 96 * 4); for (let i = 3; i < dark.length; i += 4) dark[i] = 255;
    const untouched = dark.slice(); applyFilterPixels(untouched, 96, 96, single("bloom")); expect(untouched).toEqual(dark);
    for (let y = 40; y < 56; y++) for (let x = 40; x < 56; x++) dark.set([255, 255, 255, 255], (y * 96 + x) * 4);
    const bloom = dark.slice(), halo = dark.slice();
    applyFilterPixels(bloom, 96, 96, single("bloom", { radius: 60, threshold: 70, amount: 100 }));
    applyFilterPixels(halo, 96, 96, single("halation", { radius: 35, amount: 100 }));
    const outside = (48 * 96 + 39) * 4;
    expect(bloom[outside]).toBeGreaterThan(0);
    expect(halo[outside]).toBeGreaterThan(halo[outside + 2]);
    expect(bloom[(8 * 96 + 8) * 4]).toBe(0);
  });

  it("allows ordered effect editing and remaps channels exactly", () => {
    const pixels = new Uint8ClampedArray([40, 80, 120, 255]);
    applyFilterPixels(pixels, 1, 1, single("channels", { amount: 100, red: "green", green: "red", blue: "blue" }));
    expect([...pixels]).toEqual([80, 40, 120, 255]);
    const input = frame(), first = input.slice(), second = input.slice();
    const config = { ...createFilter(), effects: [createEffect("tone", { exposure: 0.5 }), createEffect("gradientmap", { amount: 100 })] };
    applyFilterPixels(first, 96, 96, config); applyFilterPixels(second, 96, 96, { ...config, effects: [...config.effects].reverse() });
    expect(first).not.toEqual(second);
  });

  it("does not turn a uniformly bright sky into a lens-flare band", () => {
    const pixels = new Uint8ClampedArray(96 * 96 * 4);
    for (let i = 0; i < pixels.length; i += 4) pixels.set([220, 224, 230, 255], i);
    const original = pixels.slice();
    applyFilterPixels(pixels, 96, 96, single("streak", { amount: 100, threshold: 65 }));
    expect(pixels.every((value, i) => value === original[i])).toBe(true);
  });

  it("blends filter strength against the unmodified input and creates distinct outputs", () => {
    const input = frame(), outputs = new Set<string>();
    for (const preset of FILTER_PRESETS) {
      const config = createFilter(preset.id), full = input.slice(), half = input.slice();
      applyFilterPixels(full, 96, 96, config); applyFilterPixels(half, 96, 96, { ...config, strength: 50 });
      let maxError = 0;
      for (let i = 0; i < input.length; i++) maxError = Math.max(maxError, Math.abs(half[i] - (input[i] + full[i]) / 2));
      expect(maxError).toBeLessThanOrEqual(1);
      outputs.add(full.toString());
    }
    expect(outputs.size).toBe(FILTER_PRESETS.length);
  });

  it("reproduces saved presets and uses video timestamps for deterministic animated grain", () => {
    const input = frame(), config = createFilter("halation"), a = input.slice(), b = input.slice();
    const imported = normalizeFilter(JSON.parse(JSON.stringify(config)));
    applyFilterPixels(a, 96, 96, config); applyFilterPixels(b, 96, 96, imported); expect(a).toEqual(b);
    const grain = single("grain", { amount: 35 }), c = input.slice(), d = input.slice();
    applyFilterPixels(c, 96, 96, grain, 0); applyFilterPixels(d, 96, 96, grain, 1 / 24); expect(c).not.toEqual(d);
  });

  it("rejects unsupported preset versions and bounds imported effects", () => {
    expect(() => normalizeFilter({ ...createFilter(), engine: "unknown" })).toThrow();
    expect(() => normalizeFilter({ ...createFilter(), effects: Array.from({ length: 17 }, () => createEffect("bloom")) })).toThrow();
    expect(() => createEffect("__proto__")).toThrow();
    expect(() => createEffect("bloom", { amount: Number.NaN })).toThrow();
    expect(createEffect("bloom", { radius: 100000 }).params.radius).toBe(60);
    const config = normalizeFilter({ ...createFilter("pearl"), effects: [createEffect("tone"), createEffect("tone")] });
    expect(new Set(config.effects.map(effect => effect.id)).size).toBe(2);
  });
});
