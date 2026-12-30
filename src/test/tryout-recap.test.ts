import { describe, expect, it } from "vitest";
import { planRecap, recapSceneAt, hashDistance, recapCategory, RECAP_STYLES, isRecapContentScene, recapVisualProgress, recapLeadIn } from "../../shared/tryout/recap.js";
import { recapSize, type RecapDescriptor } from "@/lib/tryout/recap/model";
import { filenameDate, calendarDay, photoDimensions } from "@/lib/tryout/recap/metadata";

const asset = (id: string, changes: Partial<RecapDescriptor> = {}): RecapDescriptor => ({ id, kind: "image" as const, width: 1600, height: 2400, quality: .7, ...changes });
const options = { year: 2026, targetLength: 30 };
describe("Year recap planning", () => {
  it("creates a deterministic, continuous film with every chosen moment represented", () => {
    const assets = Array.from({ length: 8 }, (_, i) => asset(`photo-${i}`, { capturedAt: `2026-${String(i + 1).padStart(2, "0")}-15T12:00:00.000Z` }));
    const original = JSON.stringify(assets), plan = planRecap(assets, options);
    expect(planRecap(assets, options)).toEqual(plan); expect(JSON.stringify(assets)).toBe(original);
    expect(plan.assetIds).toHaveLength(8);
    const represented = new Set(plan.scenes.filter(isRecapContentScene).flatMap(scene => scene.assetIds));
    expect(represented).toEqual(new Set(plan.assetIds));
    expect(plan.scenes[0].start).toBe(0);
    for (let i = 1; i < plan.scenes.length; i++) expect(plan.scenes[i].start).toBeCloseTo(plan.scenes[i - 1].start + plan.scenes[i - 1].duration, 8);
    const last = plan.scenes[plan.scenes.length - 1]; expect(last.start + last.duration).toBeCloseTo(plan.duration, 8);
    expect(recapSceneAt(plan, plan.scenes[1].start).index).toBe(1); expect(recapSceneAt(plan, plan.duration).scene.kind).toBe("closing");
  });
  it("suggests the clearer near-duplicate while honoring explicit user inclusion", () => {
    const a = asset("soft", { hash: "aabbccddaabbccdd", color: [100, 130, 150], quality: .3 }), b = asset("clear", { hash: "aabbccddaabbccdf", color: [102, 129, 150], quality: .9 });
    expect(planRecap([a, b], options).assetIds).toEqual(["clear"]);
    expect(planRecap([{ ...a, selected: true }, b], options).assetIds).toContain("soft");
    expect(planRecap([a, { ...b, selected: false }], options).assetIds).toEqual(["soft"]);
    expect(hashDistance(a.hash, b.hash)).toBe(1);
  });
  it("balances months under a short duration budget instead of choosing one date", () => {
    const assets = Array.from({ length: 36 }, (_, i) => asset(`photo-${i}`, { quality: i < 3 ? .99 : .65, capturedAt: `2026-${String(Math.floor(i / 3) + 1).padStart(2, "0")}-15T12:00:00.000Z` }));
    const plan = planRecap(assets, { ...options, targetLength: 15 });
    expect(plan.assetIds.length).toBe(7);
    const months = new Set(plan.assetIds.map(id => assets.find(a => a.id === id)!.capturedAt.slice(0, 7)));
    expect(months.size).toBe(7);
  });
  it("keeps undated files undated and allows every explicitly included moment", () => {
    const assets = Array.from({ length: 30 }, (_, i) => asset(`photo-${i}`, { selected: true }));
    const plan = planRecap(assets, { ...options, targetLength: 15 });
    expect(plan.assetIds).toHaveLength(30); expect(plan.duration).toBeGreaterThan(15); expect(plan.datedCount).toBe(0);
    expect(plan.scenes.every(scene => scene.month === "")).toBe(true);
  });
  it("validates recipe metadata and never permits an empty or duplicated selection", () => {
    expect(() => planRecap([], options)).toThrow(); expect(() => planRecap([asset("a"), asset("a")], options)).toThrow();
    expect(() => planRecap([asset("a", { quality: Infinity })], options)).toThrow();
    expect(() => planRecap([asset("a")], { ...options, year: 0 })).toThrow();
    expect(() => planRecap([asset("a", { selected: false })], options)).toThrow();
  });
  it("provides three distinct composition styles and true portrait 4K dimensions", () => {
    expect(RECAP_STYLES.map(style => style.id)).toEqual(["archive", "nocturne", "postcards"]);
    expect(recapSize("4k")).toEqual({ width: 2160, height: 3840 }); expect(recapSize("hd")).toEqual({ width: 1080, height: 1920 });
    expect(recapCategory(["mountain, mount"], 0)).toBe("Outside"); expect(recapCategory(["coffee mug"], 0)).toBe("At the table"); expect(recapCategory([], .4)).toBe("People");
  });
  it("reads only actual filename dates and keeps camera calendar days stable", () => {
    expect(filenameDate("IMG_20260214_120500.jpg")).toBe("2026-02-14T12:00:00.000Z");
    expect(filenameDate("IMG_20260230.jpg")).toBeUndefined(); expect(filenameDate("IMG_1234.jpg")).toBeUndefined();
    expect(calendarDay(new Date(2026, 0, 1, 0, 15), true)).toBe("2026-01-01T12:00:00.000Z");
  });
  it("edits 16 photographs into varied multi-photo scenes and continuous transition motion", () => {
    const plan = planRecap(Array.from({ length: 16 }, (_, i) => asset(`photo-${i}`, { selected: true })), options);
    const content = plan.scenes.filter(isRecapContentScene);
    expect(new Set(content.map(scene => scene.layout))).toEqual(new Set(["hero", "triptych", "duet", "mosaic", "stack", "split"]));
    expect(content.filter(scene => scene.assetIds.length > 1).length).toBeGreaterThan(content.length / 2);
    expect(content.flatMap(scene => scene.assetIds)).toEqual(plan.assetIds);
    expect(new Set(content.map(scene => scene.transition)).size).toBe(4);
    for (let i = 1; i < plan.scenes.length; i++) {
      const scene = plan.scenes[i], lead = recapLeadIn(plan, i);
      expect(recapVisualProgress(plan, i, scene.start - lead)).toBeCloseTo(0);
      expect(recapVisualProgress(plan, i, scene.start - .000001)).toBeCloseTo(recapVisualProgress(plan, i, scene.start), 5);
      expect(recapVisualProgress(plan, i, scene.start)).toBeGreaterThan(0);
    }
  });
  it("reads high resolution JPEG/PNG headers and handles incomplete files", () => {
    const jpeg = new Uint8Array([255, 216, 255, 224, 0, 4, 0, 0, 255, 192, 0, 17, 8, 35, 40, 46, 224, 3, 0]);
    expect(photoDimensions(jpeg)).toEqual({ width: 12000, height: 9000 });
    const png = new Uint8Array(24); png.set([137, 80, 78, 71]); const view = new DataView(png.buffer); view.setUint32(16, 6000); view.setUint32(20, 8000);
    expect(photoDimensions(png)).toEqual({ width: 6000, height: 8000 });
    expect(photoDimensions(jpeg.slice(0, 7))).toBeNull(); expect(photoDimensions(new Uint8Array())).toBeNull();
  });
});
