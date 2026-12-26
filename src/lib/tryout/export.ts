import { usesSubjectCutout, outputSize, makePages, type MediaItem, type Settings } from "./model";
import { prepareScenes, prepareVideoMoments } from "./scene";
import { drawPage, loadSources, prepareSubjects, releaseSources, type Source } from "./renderer";
import { encodeOffline } from "./encode";
import { prepareTypography } from "./typography";

export function videoExportType() {
  if (typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined") return "video/mp4";
  if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) return null;
  return ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp8", "video/webm"]
    .find(type => MediaRecorder.isTypeSupported(type)) || null;
}
function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Couldn’t create the image.")), "image/png"));
}
async function recordPage(canvas: HTMLCanvasElement, sources: Source[], settings: Settings, signal: AbortSignal, progress: (value: number) => void, audio: AudioContext | null) {
  const mimeType = videoExportType();
  if (!mimeType) throw new Error("Video export isn’t supported by this browser. You can download a still image, or try a current Safari or Chrome browser.");
  const stream = canvas.captureStream(20);
  const videos = sources.filter(source => source.node instanceof HTMLVideoElement);
  let audioSource: MediaElementAudioSourceNode | null = null;
  if (settings.audio && audio && videos[0]) {
    const destination = audio.createMediaStreamDestination();
    audioSource = audio.createMediaElementSource(videos[0].node as HTMLVideoElement);
    audioSource.connect(destination);
    for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    (videos[0].node as HTMLVideoElement).muted = false;
  }
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: settings.resolution === "large" ? 24_000_000 : 7_000_000 });
  const chunks: Blob[] = [];
  let timer = 0;
  let frame = 0;
  let interrupted = false;
  let finished = false;
  const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
  const onVisibility = () => { if (document.hidden) { interrupted = true; stop(); } };
  try {
    signal.throwIfAborted();
    await Promise.all(videos.map(async source => {
      const node = source.node as HTMLVideoElement;
      node.currentTime = 0;
      await node.play();
    }));
    return await new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => reject(new Error("Video encoding failed. Try exporting a shorter clip or a still image."));
      recorder.onstop = () => {
        if (signal.aborted) reject(new DOMException("Cancelled", "AbortError"));
        else if (interrupted) reject(new Error("Export paused when this tab was hidden. Keep Tryout open while downloading a video."));
        else if (!chunks.length) reject(new Error("The browser didn’t produce a video. Try exporting a still image."));
        else resolve(new Blob(chunks, { type: recorder.mimeType }));
      };
      const start = performance.now();
      let lastFrame = -Infinity;
      const render = async () => {
        try {
          if (performance.now() - lastFrame >= 50) {
            if (settings.scene !== "none" || usesSubjectCutout(settings.composition)) await prepareSubjects(sources, signal);
            if (finished || recorder.state === "inactive") return;
            drawPage(canvas, sources, settings);
            lastFrame = performance.now();
          }
          progress(Math.min((performance.now() - start) / (settings.duration * 1000), 1));
          frame = requestAnimationFrame(render);
        } catch (error) { reject(error); stop(); }
      };
      signal.addEventListener("abort", stop, { once: true });
      document.addEventListener("visibilitychange", onVisibility);
      signal.throwIfAborted();
      recorder.start(200);
      render();
      timer = window.setTimeout(stop, settings.duration * 1000);
    });
  } finally {
    finished = true;
    clearTimeout(timer); cancelAnimationFrame(frame);
    signal.removeEventListener("abort", stop);
    document.removeEventListener("visibilitychange", onVisibility);
    stop();
    stream.getTracks().forEach(track => track.stop());
    audioSource?.disconnect();
    videos.forEach(source => (source.node as HTMLVideoElement).pause());
  }
}

export async function exportPages(
  pages: MediaItem[][], settings: Settings, still: boolean, signal: AbortSignal,
  progress: (page: number, fraction: number) => void,
) {
  // Resume audio during the export button's user gesture.
  const audio = settings.audio && !still ? new AudioContext() : null;
  const audioReady = audio?.resume();
  const files: Record<string, Uint8Array> = {};
  const exported: { blob: Blob; filename: string }[] = [];
  try {
    await audioReady;
    await prepareTypography();
    await document.fonts.ready;
    for (let page = 0; page < pages.length; page++) {
      signal.throwIfAborted();
      progress(page, 0);
      const sources = await loadSources(pages[page], signal);
      try {
        if (settings.composition !== "clean") await prepareVideoMoments(sources, signal);
        if (settings.light !== "off") await prepareScenes(sources, signal, (done, total) => progress(page, done / total * 0.2), !still && pages[page].some(item => item.kind === "video") ? settings.duration : 0);
        if (settings.scene !== "none" || usesSubjectCutout(settings.composition)) await prepareSubjects(sources, signal);
        const format = outputSize(settings);
        const canvas = document.createElement("canvas");
        canvas.width = format.width; canvas.height = format.height;
        drawPage(canvas, sources, settings);
        const hasVideo = !still && pages[page].some(item => item.kind === "video");
        const blob = hasVideo
          ? await encodeOffline(canvas, sources, settings, signal, fraction => progress(page, 0.2 + fraction * 0.8)) ?? await recordPage(canvas, sources, settings, signal, fraction => progress(page, 0.2 + fraction * 0.8), audio)
          : await png(canvas);
        signal.throwIfAborted();
        const extension = hasVideo ? blob.type.includes("mp4") ? "mp4" : "webm" : "png";
        exported.push({ blob, filename: `tryout-${settings.format}-${String(page + 1).padStart(2, "0")}.${extension}` });
        progress(page, 1);
      } finally { releaseSources(sources); }
    }
    if (exported.length === 1) return exported[0];
    for (const file of exported) {
      signal.throwIfAborted();
      files[file.filename] = new Uint8Array(await file.blob.arrayBuffer());
    }
    const { zip } = await import("fflate");
    const archive = await new Promise<Uint8Array>((resolve, reject) => zip(files, { level: 0 }, (error, bytes) => error ? reject(error) : resolve(bytes)));
    signal.throwIfAborted();
    return { blob: new Blob([archive as BlobPart], { type: "application/zip" }), filename: `tryout-${settings.format}.zip` };
  } finally { await audio?.close(); }
}

export async function exportVariants(pages: MediaItem[][], recipes: { presetId: string; settings: Partial<Settings> }[], settings: Settings, signal: AbortSignal, progress: (fraction: number) => void) {
  const files: Record<string, Uint8Array> = {};
  for (let index = 0; index < recipes.length; index++) {
    signal.throwIfAborted();
    const recipe = recipes[index];
    const applied = { ...settings, ...recipe.settings };
    const recipePages = makePages(pages.flat(), applied.layout, applied.composition);
    const result = await exportPages(recipePages, applied, false, signal,
      (page, fraction) => progress((index + (page + fraction) / recipePages.length) / recipes.length));
    const extension = result.filename.split(".").pop();
    files[`${recipe.presetId}.${extension}`] = new Uint8Array(await result.blob.arrayBuffer());
  }
  const { zip } = await import("fflate");
  const bytes = await new Promise<Uint8Array>((resolve, reject) => zip(files, { level: 0 }, (error, data) => error ? reject(error) : resolve(data)));
  signal.throwIfAborted();
  return { blob: new Blob([bytes as BlobPart], { type: "application/zip" }), filename: "tryout-collection.zip" };
}
