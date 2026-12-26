import { describe, expect, it } from "vitest";
import { formats, layoutCells, layouts, makePages, pageSize, type Composition } from "@/lib/tryout/model";
import { PRESETS } from "../../shared/tryout/presets.js";

describe("Tryout selections", () => {
  it("preserves every selected file in order across layout changes", () => {
    const selection = Array.from({ length: 137 }, (_, index) => `file-${index}`);
    for (const { id } of layouts) {
      const pages = makePages(selection, id);
      expect(pages.flat()).toEqual(selection);
      expect(Math.max(...pages.map(page => page.length))).toBe(id === "solo" ? 1 : 4);
    }
    expect(makePages([], "grid")).toEqual([]);
  });

  it("keeps the full selection when moving between a fourteen-photo heart and smaller layouts", () => {
    const selection = Array.from({ length: 31 }, (_, index) => `file-${index}`);
    expect(makePages(selection, "grid", "heart").map(page => page.length)).toEqual([14, 14, 3]);
    expect(makePages(selection, "grid", "booth").map(page => page.length)).toEqual([8, 8, 8, 7]);
    for (const preset of PRESETS) {
      const composition = preset.composition as Composition;
      const pages = makePages(selection, "grid", composition);
      expect(pages.flat()).toEqual(selection);
      expect(Math.max(...pages.map(page => page.length))).toBe(pageSize("grid", composition));
    }
  });

  it("keeps usable media cells within every canvas size at maximum spacing", () => {
    for (const format of Object.values(formats)) for (const { id } of layouts) {
      for (let count = 1; count <= (id === "solo" ? 1 : 4); count++) {
        const cells = layoutCells(count, format.width, format.height, id, 60);
        expect(cells).toHaveLength(count);
        for (const cell of cells) {
          expect(cell.width).toBeGreaterThan(60);
          expect(cell.height).toBeGreaterThan(60);
          expect(cell.x).toBeGreaterThanOrEqual(0);
          expect(cell.y).toBeGreaterThanOrEqual(0);
          expect(cell.x + cell.width).toBeLessThanOrEqual(format.width);
          expect(cell.y + cell.height).toBeLessThanOrEqual(format.height);
        }
      }
    }
  });
});
