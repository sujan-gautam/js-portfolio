import { loadSources, releaseSources } from "../renderer";
import type { MediaItem } from "../model";
import { photoDimensions } from "./metadata";

export async function decodeRecapPhoto(item: MediaItem, signal: AbortSignal, edge = 768) {
  let dimensions = photoDimensions(new Uint8Array(await item.file.slice(0, 1024 * 1024).arrayBuffer()));
  signal.throwIfAborted();
  if (dimensions) {
    try {
      const { parse } = await import("exifr");
      const tags = await parse(item.file, { pick: ["Orientation"], translateValues: false });
      if (tags?.Orientation >= 5 && tags.Orientation <= 8) dimensions = { width: dimensions.height, height: dimensions.width };
    } catch { /* A readable image does not require valid EXIF. */ }
    if (!dimensions.width || !dimensions.height || dimensions.width > 100000 || dimensions.height > 100000) dimensions = null;
  }
  if (dimensions && typeof createImageBitmap !== "undefined") {
    const factor = Math.min(1, edge / Math.max(dimensions.width, dimensions.height));
    try {
      const node = await createImageBitmap(item.file, { resizeWidth: Math.max(1, Math.round(dimensions.width * factor)), resizeHeight: Math.max(1, Math.round(dimensions.height * factor)), resizeQuality: "high", imageOrientation: "from-image" });
      if (signal.aborted) { node.close(); signal.throwIfAborted(); }
      return { node, ...dimensions, dispose: () => node.close() };
    } catch (error) { if (signal.aborted) throw error; }
  }
  // Recover stale native file handles through a fresh, short-lived blob URL.
  const url = URL.createObjectURL(new Blob([await item.file.arrayBuffer()], { type: item.file.type }));
  try {
    const [source] = await loadSources([{ ...item, url }], signal);
    return { node: source.node, width: source.width, height: source.height, dispose: () => { releaseSources([source]); URL.revokeObjectURL(url); } };
  } catch (error) { URL.revokeObjectURL(url); throw error; }
}
