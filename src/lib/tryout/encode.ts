import { drawPage, prepareSubjects, type Source } from "./renderer";
import { seekVideoFrame } from "./scene";
import { usesSubjectCutout, type Settings } from "./model";

/** Returns null when WebCodecs cannot support the requested tracks. In that
 * case the caller can use the existing MediaRecorder compatibility path. */
export async function encodeOffline(canvas: HTMLCanvasElement, sources: Source[], settings: Settings, signal: AbortSignal, progress: (fraction: number) => void): Promise<Blob | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  const { Output, BufferTarget, CanvasSource, Mp4OutputFormat, Quality, getFirstEncodableVideoCodec, canEncodeAudio, Input, ALL_FORMATS, BlobSource, AudioBufferSink, AudioBufferSource } = await import("mediabunny");
  const codec = await getFirstEncodableVideoCodec(["avc"], { width: canvas.width, height: canvas.height, frameRate: 24 });
  signal.throwIfAborted();
  if (!codec) return null;
  const videos = sources.filter(source => source.node instanceof HTMLVideoElement);
  let audioInput: InstanceType<typeof Input> | null = null;
  let output: InstanceType<typeof Output> | null = null;
  let abortOutput: () => void;
  try {
    let audioTrack: Awaited<ReturnType<InstanceType<typeof Input>["getPrimaryAudioTrack"]>> = null;
    if (settings.audio && videos[0]) {
      audioInput = new Input({ source: new BlobSource(videos[0].item.file), formats: ALL_FORMATS });
      audioTrack = await audioInput.getPrimaryAudioTrack();
      if (audioTrack && (!(await audioTrack.canDecode()) || !(await canEncodeAudio("aac", { sampleRate: await audioTrack.getSampleRate(), numberOfChannels: await audioTrack.getNumberOfChannels() })))) return null;
    }
    signal.throwIfAborted();
    const target = new BufferTarget();
    output = new Output({ format: new Mp4OutputFormat(), target });
    const videoSource = new CanvasSource(canvas, { codec: "avc", quality: new Quality("high") });
    output.addVideoTrack(videoSource, { frameRate: 24 });
    const audioSource = audioTrack ? new AudioBufferSource({ codec: "aac", quality: new Quality("high") }) : null;
    if (audioSource) output.addAudioTrack(audioSource);
    abortOutput = () => { void output.cancel().catch(() => undefined); };
    signal.addEventListener("abort", abortOutput, { once: true });
    await output.start();
    const frameCount = settings.duration * 24;
    for (let frame = 0; frame < frameCount; frame++) {
      signal.throwIfAborted();
      const timestamp = frame / 24;
      for (const source of videos) {
        const video = source.node as HTMLVideoElement;
        video.pause();
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : settings.duration;
        await seekVideoFrame(video, Math.min(duration - 0.001, timestamp % duration), signal);
      }
      if (settings.scene !== "none" || usesSubjectCutout(settings.composition)) await prepareSubjects(sources, signal, true);
      drawPage(canvas, sources, settings);
      await videoSource.add(timestamp, 1 / 24, { keyFrame: frame % 48 === 0 });
      progress((frame + 1) / frameCount * (audioSource ? 0.9 : 1));
      if (frame % 3 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    videoSource.close();
    if (audioTrack && audioSource) {
      const sink = new AudioBufferSink(audioTrack);
      let written = 0;
      while (written < settings.duration - 0.0001) {
        const before = written;
        for await (const { buffer } of sink.buffers(0, settings.duration - written)) {
          signal.throwIfAborted();
          const frames = Math.min(buffer.length, Math.round((settings.duration - written) * buffer.sampleRate));
          if (frames <= 0) break;
          let audio = buffer;
          if (frames !== buffer.length) {
            audio = new AudioBuffer({ length: frames, numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate });
            for (let channel = 0; channel < buffer.numberOfChannels; channel++) audio.copyToChannel(buffer.getChannelData(channel).subarray(0, frames), channel);
          }
          await audioSource.add(audio);
          written += audio.duration;
          progress(0.9 + Math.min(1, written / settings.duration) * 0.1);
          if (written >= settings.duration - 0.0001) break;
        }
        if (written === before) break;
      }
      audioSource.close();
    }
    signal.throwIfAborted();
    await output.finalize();
    return new Blob([target.buffer], { type: "video/mp4" });
  } catch (error) {
    if (output) await output.cancel().catch(() => undefined);
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    throw error;
  } finally {
    signal.removeEventListener("abort", abortOutput);
    audioInput?.dispose();
    videos.forEach(source => (source.node as HTMLVideoElement).pause());
  }
}
