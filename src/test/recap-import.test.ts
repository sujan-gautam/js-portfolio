import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { analyzeRecap } from "@/lib/tryout/recap/analyze";
import type { MediaItem } from "@/lib/tryout/model";

const mocks = vi.hoisted(() => ({ decode: vi.fn(), classify: vi.fn(), subject: vi.fn(), dispose: vi.fn() }));
vi.mock("@/lib/tryout/renderer", () => ({ loadSources: vi.fn(), releaseSources: vi.fn() }));
vi.mock("@/lib/tryout/recap/photo", () => ({ decodeRecapPhoto: mocks.decode }));
vi.mock("@/lib/tryout/recap/classify", () => ({ classifyMoment: mocks.classify, stopRecapClassifier: vi.fn() }));
vi.mock("@/lib/tryout/subject", () => ({ detectSubject: mocks.subject, stopSubjectEngine: vi.fn() }));
vi.mock("exifr", () => ({ parse: vi.fn().mockResolvedValue(null) }));

const selection = () => Array.from({ length: 16 }, (_, i): MediaItem => ({ id: `camera-${i}`, kind: "image", file: new File(["camera file"], `IMG_20260115_${i}.jpg`, { type: "image/jpeg" }), url: `blob:original-${i}`, zoom: 1, x: 50, y: 50, fit: "cover" }));
const originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL;
const originalDecode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
const activeSignal = () => { const { signal } = new AbortController(); Object.defineProperty(signal, "throwIfAborted", { value: () => undefined }); return signal; };
beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => `blob:thumbnail-${Math.random()}`); URL.revokeObjectURL = vi.fn();
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: vi.fn().mockResolvedValue(undefined) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function () { return { clearRect: vi.fn(), drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray(this.width * this.height * 4).fill(255) }) } as unknown as CanvasRenderingContext2D; });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(callback => callback(new Blob(["thumbnail"], { type: "image/png" })));
  mocks.decode.mockImplementation(async () => ({ node: document.createElement("canvas"), width: 32, height: 24, dispose: mocks.dispose }));
  mocks.classify.mockResolvedValue([{ label: "mountain", score: .8 }]);
  mocks.subject.mockImplementation(async () => ({ canvas: document.createElement("canvas"), found: false, coverage: 0 }));
});
afterEach(() => { vi.restoreAllMocks(); URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; if (originalDecode) Object.defineProperty(HTMLImageElement.prototype, "decode", originalDecode); else delete HTMLImageElement.prototype.decode; });

describe("Recap batch import recovery", () => {
  it("keeps the other 15 files when one file cannot be decoded, with an exact retryable failure", async () => {
    mocks.decode.mockImplementation(async (item: MediaItem) => {
      if (item.id === "camera-3") throw new Error("Camera file could not be read");
      return { node: document.createElement("canvas"), width: 32, height: 24, dispose: mocks.dispose };
    });
    const progress = vi.fn(), result = await analyzeRecap(selection(), true, activeSignal(), progress);
    expect(result.moments).toHaveLength(15);
    expect(result.moments.at(-1)?.item.id).toBe("camera-15");
    expect(result.failures).toEqual([{ id: "camera-3", name: "IMG_20260115_3.jpg", message: "Camera file could not be read" }]);
    expect(progress).toHaveBeenLastCalledWith(16, 16, "Organizing the edit");
    expect(mocks.dispose).toHaveBeenCalledTimes(15);
    expect(mocks.dispose.mock.invocationCallOrder[0]).toBeLessThan(mocks.classify.mock.invocationCallOrder[0]);
    expect(result.moments.every(moment => moment.thumbnail.src.startsWith("blob:thumbnail"))).toBe(true);
  });
  it("adds all readable files when a model fails instead of rejecting the batch", async () => {
    mocks.classify.mockRejectedValue(new Error("Model unavailable"));
    const result = await analyzeRecap(selection(), true, activeSignal(), vi.fn());
    expect(result.moments).toHaveLength(16); expect(result.failures).toEqual([]);
    expect(result.warnings).toContain("Scene AI was unavailable. Those moments use measured image detail.");
    expect(mocks.classify).toHaveBeenCalledTimes(1); expect(mocks.subject).toHaveBeenCalledTimes(16);
    expect(result.moments.every(moment => moment.ai === false)).toBe(true);
  });
});
