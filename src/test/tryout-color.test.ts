import { describe, expect, it } from "vitest";
import { gradePixels, gradeVideoPixels } from "@/lib/tryout/color";
import { looks } from "@/lib/tryout/model";

const sample = new Uint8ClampedArray([12, 20, 30, 255, 184, 132, 109, 127, 28, 140, 65, 255, 40, 75, 180, 255, 248, 250, 253, 0]);

describe("Tryout color grades", () => {
  it("keeps the fast video grade close to photo grading and preserves alpha", () => {
    const input = new Uint8ClampedArray(Array.from({ length: 512 }, (_, i) => [i * 37 % 256, i * 19 % 256, i * 71 % 256, i % 256]).flat());
    for (const look of looks) {
      const photo = input.slice(), video = input.slice();
      gradePixels(photo, look.id, 100); gradeVideoPixels(video, look.id, 100);
      for (let i = 0; i < input.length; i++) {
        if (i % 4 === 3) expect(video[i]).toBe(input[i]);
        else expect(Math.abs(photo[i] - video[i])).toBeLessThanOrEqual(8);
      }
    }
  });
  it("bypasses original and zero strength exactly", () => {
    for (const look of looks) {
      const pixels = sample.slice();
      gradePixels(pixels, look.id, 0);
      expect(pixels).toEqual(sample);
    }
    const pixels = sample.slice();
    gradePixels(pixels, "original", 100);
    expect(pixels).toEqual(sample);
  });

  it("preserves alpha and provides distinct grades with proportional strength", () => {
    const outputs = new Set<string>();
    for (const look of looks.filter(look => look.id !== "original")) {
      const full = sample.slice(), half = sample.slice();
      gradePixels(full, look.id, 100);
      gradePixels(half, look.id, 50);
      for (let i = 0; i < sample.length; i++) {
        if (i % 4 === 3) expect(full[i]).toBe(sample[i]);
        else expect(Math.abs(half[i] - (sample[i] + full[i]) / 2)).toBeLessThanOrEqual(1);
      }
      outputs.add(full.toString());
    }
    expect(outputs.size).toBe(6);
  });

  it("keeps a neutral ramp ordered and avoids crushing end tones", () => {
    for (const look of looks) {
      const ramp = new Uint8ClampedArray(Array.from({ length: 256 }, (_, value) => [value, value, value, 255]).flat());
      gradePixels(ramp, look.id, 100);
      for (let i = 4; i < ramp.length; i += 4) {
        expect(ramp[i] + ramp[i + 1] + ramp[i + 2]).toBeGreaterThanOrEqual(ramp[i - 4] + ramp[i - 3] + ramp[i - 2]);
      }
    }
  });
});
