import { loadSources, releaseSources, type Source } from "../renderer";
import { seekVideoFrame } from "../scene";
import { recapSceneAt, isRecapContentScene, recapSceneElapsed } from "../../../../shared/tryout/recap.js";
import { recapRequiredIds, renderRecapFrame, releaseRecapRenderer, type RecapVisual } from "./render";
import { recapSize, type RecapMoment, type RecapPlan, type RecapSettings } from "./model";

type Cached = { visual: RecapVisual; source?: Source; bitmap?: ImageBitmap; canvas?: HTMLCanvasElement; edge?: number; poster?: boolean };
export class RecapSourcePool {
  private entries = new Map<string, Cached>();
  constructor(private moments: Map<string, RecapMoment>, private longEdge: number) {}
  private release(entry: Cached) { if (entry.source) releaseSources([entry.source]); entry.bitmap?.close(); if (entry.canvas) entry.canvas.width = entry.canvas.height = 0; }
  async prepare(plan: RecapPlan, time: number, signal: AbortSignal) {
    const ids = recapRequiredIds(plan, time), { scene, index } = recapSceneAt(plan, time);
    const fullFrames = new Set([scene, plan.scenes[index + 1]].filter(isRecapContentScene).flatMap(value => value.assetIds));
    for (const [id, entry] of this.entries) if (!ids.includes(id)) { this.release(entry); this.entries.delete(id); }
    for (const id of ids) {
      signal.throwIfAborted();
      const moment = this.moments.get(id); if (!moment) continue;
      const entry = this.entries.get(id), originalEdge = Math.max(moment.descriptor.width, moment.descriptor.height);
      const edge = Math.min(originalEdge, fullFrames.has(id) ? this.longEdge : Math.ceil(this.longEdge * .5));
      if (moment.item.kind === "video" && !fullFrames.has(id)) {
        if (entry && !entry.poster) this.release(entry);
        this.entries.set(id, { poster: true, visual: { node: moment.thumbnail, width: moment.descriptor.width, height: moment.descriptor.height } });
        continue;
      }
      if (entry && !entry.poster && (entry.source || (entry.edge || 0) >= edge)) continue;
      if (entry) { this.release(entry); this.entries.delete(id); }
      if (moment.item.kind === "image") {
        const scale = Math.min(1, edge / originalEdge), width = Math.max(1, Math.round(moment.descriptor.width * scale)), height = Math.max(1, Math.round(moment.descriptor.height * scale));
        if (typeof createImageBitmap !== "undefined") try {
          const bitmap = await createImageBitmap(moment.item.file, { resizeWidth: width, resizeHeight: height, resizeQuality: "high", imageOrientation: "from-image" });
          if (signal.aborted) { bitmap.close(); signal.throwIfAborted(); }
          this.entries.set(id, { bitmap, edge, visual: { node: bitmap, width: bitmap.width, height: bitmap.height } });
          continue;
        } catch (error) { if (signal.aborted) throw error; /* DOM decoding is the portable path for unsupported bitmap options. */ }
        const [source] = await loadSources([moment.item], signal);
        try {
          const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
          const ctx = canvas.getContext("2d")!; ctx.imageSmoothingQuality = "high"; ctx.drawImage(source.node, 0, 0, width, height);
          this.entries.set(id, { canvas, edge, visual: { node: canvas, width, height } });
        } finally { releaseSources([source]); }
      } else {
        const [source] = await loadSources([moment.item], signal);
        this.entries.set(id, { source, visual: { node: source.node, width: source.width, height: source.height } });
      }
    }
    return this.visuals();
  }
  visuals() { return new Map([...this.entries].map(([id, entry]) => [id, entry.visual])); }
  async seek(plan: RecapPlan, time: number, signal: AbortSignal) {
    const { scene, index } = recapSceneAt(plan, time);
    for (const [id, entry] of this.entries) if (entry.source?.node instanceof HTMLVideoElement) {
      const moment = this.moments.get(id)!, video = entry.source.node;
      video.pause();
      const activeIndex = isRecapContentScene(scene) && scene.assetIds.includes(id) ? index : index + 1;
      const active = plan.scenes[activeIndex];
      const elapsed = isRecapContentScene(active) ? recapSceneElapsed(plan, activeIndex, time) : 0;
      const duration = Number.isFinite(video.duration) ? video.duration : moment.duration;
      const start = Math.max(0, Math.min(moment.clipStart, duration - .05)), remaining = Math.max(.05, duration - start - .03);
      await seekVideoFrame(video, Math.min(Math.max(0, duration - .03), start + elapsed % remaining), signal);
    }
  }
  dispose() { for (const entry of this.entries.values()) this.release(entry); this.entries.clear(); }
}

export async function readRecapSoundtrack(file: File, signal: AbortSignal) {
  const context = new OfflineAudioContext(2, 1, 48000);
  const buffer = await context.decodeAudioData(await file.arrayBuffer());
  signal.throwIfAborted();
  if (!buffer.length || !Number.isFinite(buffer.duration)) throw new Error("Couldn't read this soundtrack. Try an MP3, M4A or WAV file.");
  return buffer;
}

async function soundtrackForDuration(buffer: AudioBuffer, duration: number, signal: AbortSignal) {
  const context = new OfflineAudioContext(2, Math.ceil(duration * 48000), 48000), source = context.createBufferSource(), gain = context.createGain();
  source.buffer = buffer; source.loop = true;
  source.connect(gain); gain.connect(context.destination);
  gain.gain.setValueAtTime(0, 0); gain.gain.linearRampToValueAtTime(.92, .16);
  gain.gain.setValueAtTime(.92, Math.max(.2, duration - .6)); gain.gain.linearRampToValueAtTime(0, duration);
  source.start(); const result = await context.startRendering(); signal.throwIfAborted(); return result;
}

async function recordCompatible(canvas: HTMLCanvasElement, plan: RecapPlan, moments: Map<string, RecapMoment>, settings: RecapSettings, pool: RecapSourcePool, audio: AudioBuffer | null, signal: AbortSignal, progress: (fraction: number) => void) {
  const mime = typeof MediaRecorder !== "undefined" && ["video/mp4;codecs=avc1.640033,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp8", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
  if (!mime || !canvas.captureStream) throw new Error("Video export isn't available in this browser. Try a current Chrome or Safari browser.");
  await pool.prepare(plan, 0, signal); await pool.seek(plan, 0, signal);
  renderRecapFrame(canvas, plan, moments, pool.visuals(), 0, settings.motion);
  const stream = canvas.captureStream(24), context = audio ? new AudioContext() : null;
  const capture = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  let source: AudioBufferSourceNode;
  if (context && audio) {
    await context.resume(); const destination = context.createMediaStreamDestination();
    source = context.createBufferSource(); source.buffer = audio; source.connect(destination);
    destination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
  }
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: settings.resolution === "4k" ? 26000000 : 10000000 }), chunks: Blob[] = [];
  let frame = 0, ended = false, interrupted = false;
  const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
  const hidden = () => { if (document.hidden) { interrupted = true; stop(); } };
  try {
    return await new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { reject(new Error("Couldn't encode the recap. Try again with 1080p or fewer moments.")); stop(); };
      recorder.onstop = () => { ended = true; if (signal.aborted) reject(new DOMException("Cancelled", "AbortError")); else if (interrupted) reject(new Error("Keep this tab open while creating the video.")); else if (!chunks.length) reject(new Error("The browser didn't produce a video. Try 1080p or another device.")); else resolve(new Blob(chunks, { type: recorder.mimeType.includes("mp4") ? "video/mp4" : "video/webm" })); };
      signal.addEventListener("abort", stop, { once: true }); document.addEventListener("visibilitychange", hidden);
      const paint = async (start: number) => {
        if (ended) return;
        try {
          signal.throwIfAborted(); const time = Math.min(plan.duration, (performance.now() - start) / 1000);
          await pool.prepare(plan, time, signal); await pool.seek(plan, time, signal);
          if (ended) return;
          renderRecapFrame(canvas, plan, moments, pool.visuals(), time, settings.motion); progress(time / plan.duration);
          capture.requestFrame?.();
          if (time >= plan.duration) {
            // Allow the capture track to submit the closing frame before stopping.
            await new Promise(resolve => setTimeout(resolve, 150)); stop();
          } else frame = requestAnimationFrame(() => void paint(start));
        } catch (error) { reject(error); stop(); }
      };
      recorder.onstart = () => { source?.start(); void paint(performance.now()); };
      recorder.start(200);
    });
  } finally { ended = true; cancelAnimationFrame(frame); stop(); signal.removeEventListener("abort", stop); document.removeEventListener("visibilitychange", hidden); try { source?.stop(); } catch { /* Already stopped. */ } stream.getTracks().forEach(track => track.stop()); await context?.close(); }
}

async function verifyEncodedSize(blob: Blob, width: number, height: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const { Input, BlobSource, ALL_FORMATS } = await import("mediabunny"), input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || await track.getDisplayWidth() !== width || await track.getDisplayHeight() !== height) throw new Error(`The browser couldn't preserve ${width} × ${height}. Try 1080p or export on another device.`);
  } finally { input.dispose(); }
  signal.throwIfAborted(); return blob;
}

export async function exportRecap(plan: RecapPlan, list: RecapMoment[], settings: RecapSettings, soundtrack: AudioBuffer | null, signal: AbortSignal, progress: (fraction: number) => void, coverTime?: number) {
  const moments = new Map(list.map(moment => [moment.item.id, moment])), size = recapSize(settings.resolution), canvas = document.createElement("canvas");
  canvas.width = size.width; canvas.height = size.height;
  const pool = new RecapSourcePool(moments, size.height);
  let cancelOutput: (() => void) | undefined;
  try {
    await document.fonts.ready; signal.throwIfAborted();
    if (coverTime !== undefined) {
      await pool.prepare(plan, coverTime, signal); await pool.seek(plan, coverTime, signal);
      renderRecapFrame(canvas, plan, moments, pool.visuals(), coverTime, settings.motion);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Couldn't create the cover.")), "image/png"));
      return { blob, filename: `tryout-${plan.year}-cover-${settings.resolution}.png` };
    }
    const audio = soundtrack ? await soundtrackForDuration(soundtrack, plan.duration, signal) : null;
    const bunny = await import("mediabunny");
    const codec = typeof VideoEncoder !== "undefined" && await bunny.getFirstEncodableVideoCodec(["avc"], { width: size.width, height: size.height, frameRate: 24 });
    if (!codec) {
      const blob = await verifyEncodedSize(await recordCompatible(canvas, plan, moments, settings, pool, audio, signal, progress), size.width, size.height, signal);
      return { blob, filename: `tryout-${plan.year}-recap-${settings.resolution}.${blob.type.includes("mp4") ? "mp4" : "webm"}` };
    }
    if (audio && !(await bunny.canEncodeAudio("aac", { sampleRate: 48000, numberOfChannels: 2 }))) throw new Error("This browser can't encode the soundtrack. Export without audio or use another browser.");
    const target = new bunny.BufferTarget(), output = new bunny.Output({ format: new bunny.Mp4OutputFormat(), target });
    const video = new bunny.CanvasSource(canvas, { codec: "avc", quality: new bunny.Quality("high") });
    output.addVideoTrack(video, { frameRate: 24 });
    const audioSource = audio ? new bunny.AudioBufferSource({ codec: "aac", quality: new bunny.Quality("high") }) : null;
    if (audioSource) output.addAudioTrack(audioSource);
    output.setMetadataTags({ title: `${plan.year} recap`, description: plan.title || undefined });
    cancelOutput = () => { void output.cancel().catch(() => undefined); };
    signal.addEventListener("abort", cancelOutput, { once: true });
    try {
      await output.start();
      const frames = Math.ceil(plan.duration * 24);
      for (let frame = 0; frame < frames; frame++) {
        signal.throwIfAborted(); const time = frame / 24;
        await pool.prepare(plan, time, signal); await pool.seek(plan, time, signal);
        renderRecapFrame(canvas, plan, moments, pool.visuals(), time, settings.motion);
        await video.add(time, 1 / 24, { keyFrame: frame % 48 === 0 });
        progress((frame + 1) / frames * (audio ? .9 : 1));
        if (frame % 3 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      }
      video.close();
      if (audio && audioSource) {
        for (let offset = 0; offset < audio.length; offset += 48000) {
          signal.throwIfAborted(); const length = Math.min(48000, audio.length - offset), chunk = new AudioBuffer({ length, sampleRate: 48000, numberOfChannels: 2 });
          for (let channel = 0; channel < 2; channel++) chunk.copyToChannel(audio.getChannelData(channel).subarray(offset, offset + length), channel);
          await audioSource.add(chunk); progress(.9 + (offset + length) / audio.length * .1);
        }
        audioSource.close();
      }
      await output.finalize(); signal.throwIfAborted();
      const blob = await verifyEncodedSize(new Blob([target.buffer], { type: "video/mp4" }), size.width, size.height, signal);
      return { blob, filename: `tryout-${plan.year}-recap-${settings.resolution}.mp4` };
    } catch (error) { await output.cancel().catch(() => undefined); throw error; }
  } finally { if (cancelOutput) signal.removeEventListener("abort", cancelOutput); pool.dispose(); releaseRecapRenderer(canvas); canvas.width = canvas.height = 0; }
}

export function canShareRecap(file: File) { try { return Boolean(navigator.share && navigator.canShare?.({ files: [file] })); } catch { return false; } }
export async function shareRecap(file: File, year: number) {
  if (!canShareRecap(file)) return false;
  await navigator.share({ files: [file], title: `${year} recap` }); return true;
}
