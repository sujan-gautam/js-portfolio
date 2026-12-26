import { describe, expect, it } from "vitest";
import { cropPlacement, framePoint, normalizeCrop, panCrop, resolveCrop, setMediaCrop, zoomCrop, type MediaFrame } from "@/lib/tryout/crop";
import type { MediaCrop, MediaItem } from "@/lib/tryout/model";

const crop: MediaCrop = { fit: "cover", zoom: 1, x: 50, y: 50 };
const item = { id: "photo", ...crop } as MediaItem;

describe("Individual photo framing", () => {
  it("shows the top, middle and bottom of a tall photo without changing its frame", () => {
    for (const [y, expected] of [[0, 0], [50, -200], [100, -400]]) expect(cropPlacement(200, 600, 200, 200, { ...crop, y }).y).toBeCloseTo(expected);
    const fit = cropPlacement(200, 600, 200, 200, { ...crop, fit: "contain" });
    expect(fit.height).toBe(200); expect(fit.width).toBeCloseTo(200 / 3);
  });
  it("pans in the drag direction and clamps cover crops inside the image", () => {
    const frame = { width: 100, height: 100, sourceWidth: 100, sourceHeight: 100 };
    const moved = panCrop({ ...crop, zoom: 2 }, frame, { x: 20, y: -30 });
    expect(moved.x).toBe(30); expect(moved.y).toBe(80);
    for (const x of [-10000, 10000]) for (const y of [-10000, 10000]) {
      const placement = cropPlacement(100, 100, 100, 100, panCrop(moved, frame, { x, y }));
      expect(placement.x).toBeGreaterThanOrEqual(-100); expect(placement.x).toBeLessThanOrEqual(0);
      expect(placement.y).toBeGreaterThanOrEqual(-100); expect(placement.y).toBeLessThanOrEqual(0);
    }
    expect(panCrop(crop, frame, { x: 10, y: 10 })).toEqual(crop);
  });
  it("zooms around the chosen point and bounds zoom to 100–500%", () => {
    const frame = { width: 300, height: 300, sourceWidth: 400, sourceHeight: 600 }, start = { ...crop, zoom: 1.4, x: 35, y: 60 }, point = { x: 120, y: 100 };
    const before = cropPlacement(400, 600, 300, 300, start), after = cropPlacement(400, 600, 300, 300, zoomCrop(start, frame, 1.8, point));
    expect((point.x - after.x) / after.width).toBeCloseTo((point.x - before.x) / before.width, 8);
    expect((point.y - after.y) / after.height).toBeCloseTo((point.y - before.y) / before.height, 8);
    expect(normalizeCrop({ ...crop, zoom: 100 }).zoom).toBe(5); expect(normalizeCrop({ ...crop, zoom: .1 }).zoom).toBe(1);
  });
  it("maps pointer coordinates through rotated, nested frame transforms", () => {
    const angle = .35, scale = .8, a = Math.cos(angle) * scale, b = Math.sin(angle) * scale;
    const frame = { x: 18, y: 32, matrix: [a, b, -b, a, 400, 190] } as MediaFrame;
    const local = { x: 72 + frame.x, y: 109 + frame.y };
    const point = framePoint(frame, { x: a * local.x - b * local.y + 400, y: b * local.x + a * local.y + 190 });
    expect(point.x).toBeCloseTo(72, 8); expect(point.y).toBeCloseTo(109, 8);
  });
  it("keeps manual framing ahead of automatic focus and isolates repeated copies", () => {
    const geometry = { focusX: .1, focusY: .9 };
    expect(resolveCrop(item, "heart:0", "photo", true, geometry)).toMatchObject({ x: 10, y: 90 });
    expect(resolveCrop({ ...item, manualCrop: true, x: 20, y: 0 }, "heart:0", "photo", true, geometry)).toMatchObject({ x: 20, y: 0 });
    const repeated = { ...item, frameCrops: { "heart:1": { ...crop, y: 100, zoom: 3 } } };
    expect(resolveCrop(repeated, "heart:1", "photo", true, geometry)).toMatchObject({ y: 100, zoom: 3 });
    expect(resolveCrop(repeated, "heart:0", "photo", true, geometry)).toMatchObject({ y: 90, zoom: 1 });
    expect(resolveCrop(item, "citysnaps:1", "cutout", true, geometry)).toMatchObject({ fit: "contain", y: 100, zoom: 1 });
  });
  it("keeps framing editable when adding files changes a repeated photo into a unique one", () => {
    const repeated = setMediaCrop(item, "booth:0", { ...crop, y: 0, zoom: 2 }, true);
    expect(repeated.zoom).toBe(1);
    const unique = setMediaCrop(repeated, "booth:0", { ...crop, y: 100, zoom: 3 }, false);
    expect(resolveCrop(unique, "booth:0", "photo", true, { focusX: .5, focusY: .1 })).toMatchObject({ y: 100, zoom: 3 });
    expect(item.frameCrops).toBeUndefined();
  });
});
