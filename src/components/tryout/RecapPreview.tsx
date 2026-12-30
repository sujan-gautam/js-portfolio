import { useEffect, useRef, useState } from "react";
import { loadSources, releaseSources, type Source } from "@/lib/tryout/renderer";
import { recapSceneAt, isRecapContentScene, recapLeadIn, recapSceneElapsed } from "../../../shared/tryout/recap.js";
import { resolveCrop } from "@/lib/tryout/crop";
import { useMediaGestures } from "./useMediaGestures";
import { renderRecapFrame, releaseRecapRenderer, type RecapVisual } from "@/lib/tryout/recap/render";
import type { MediaCrop } from "@/lib/tryout/model";
import type { RecapMoment, RecapPlan, RecapSettings } from "@/lib/tryout/recap/model";

type Props = { plan: RecapPlan; moments: RecapMoment[]; settings: RecapSettings; time: number; onTime: (time: number) => void; playing: boolean; onPlaying: (playing: boolean) => void; selected: string; onSelect: (id: string) => void; onCrop: (id: string, crop: MediaCrop) => void; locked: boolean };
export default function RecapPreview(props: Props) {
  const slot = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props); latest.current = props;
  const [width, setWidth] = useState(300), [cropping, setCropping] = useState(false);
  const videos = useRef<Source[]>([]), position = useRef(props.time), reported = useRef(props.time), dirty = useRef(true);
  const { index } = recapSceneAt(props.plan, props.time);
  const videoKey = [...new Set([props.plan.scenes[index], props.plan.scenes[index + 1]].filter(isRecapContentScene).flatMap(scene => scene.assetIds))].filter(id => props.moments.find(m => m.item.id === id)?.item.kind === "video").sort().join(":");
  useEffect(() => {
    const measure = () => { if (slot.current) setWidth(Math.max(1, Math.min(slot.current.clientWidth, slot.current.clientHeight * 9 / 16))); };
    const observer = new ResizeObserver(measure); observer.observe(slot.current!); measure();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const target = canvas.current!; target.width = Math.max(216, Math.min(864, Math.round(width * (devicePixelRatio || 1)))); target.height = Math.round(target.width * 16 / 9); dirty.current = true;
  }, [width]);
  useEffect(() => { if (Math.abs(props.time - reported.current) > .13 || !props.playing) { position.current = props.time; dirty.current = true; } }, [props.time, props.playing]);
  useEffect(() => { dirty.current = true; }, [props.plan, props.moments, props.settings, props.selected, cropping]);
  useEffect(() => {
    const controller = new AbortController(); let owned: Source[] = [];
    const ids = videoKey ? videoKey.split(":") : [];
    const items = latest.current.moments.filter(moment => ids.includes(moment.item.id)).map(moment => moment.item);
    if (items.length) void loadSources(items, controller.signal).then(sources => {
      owned = sources;
      if (controller.signal.aborted) releaseSources(sources);
      else { videos.current = sources; sources.forEach(source => source.node.addEventListener("seeked", () => { dirty.current = true; })); dirty.current = true; }
    }).catch(() => { /* The analyzed thumbnail remains visible if live preview decoding fails. */ });
    return () => { controller.abort(); videos.current = []; releaseSources(owned); };
  }, [videoKey]);
  useEffect(() => {
    const target = canvas.current;
    let request = 0, previous = performance.now(), lastPaint = 0, lastReport = 0;
    const paint = (now: number) => {
      const state = latest.current, delta = Math.min(.2, (now - previous) / 1000); previous = now;
      if (state.playing && !state.locked) position.current = Math.min(state.plan.duration, position.current + delta);
      if ((dirty.current || state.playing) && now - lastPaint >= 1000 / 24 && canvas.current) {
        const moments = new Map(state.moments.map(moment => [moment.item.id, moment])), visuals = new Map<string, RecapVisual>();
        const { scene, index } = recapSceneAt(state.plan, position.current);
        for (const source of videos.current) if (source.node instanceof HTMLVideoElement) {
          const video = source.node, moment = moments.get(source.item.id)!;
          const sceneIndex = isRecapContentScene(scene) && scene.assetIds.includes(source.item.id) ? index : index + 1;
          const videoScene = state.plan.scenes[sceneIndex];
          const active = isRecapContentScene(videoScene) && videoScene.assetIds.includes(source.item.id) && position.current >= videoScene.start - recapLeadIn(state.plan, sceneIndex);
          const start = Math.max(0, Math.min(moment.clipStart, moment.duration - .04));
          const desired = start + (active ? recapSceneElapsed(state.plan, sceneIndex, position.current) % Math.max(.04, moment.duration - start - .03) : 0);
          if (!video.seeking && Math.abs(video.currentTime - desired) > (state.playing ? .3 : .025)) video.currentTime = Math.min(Math.max(0, moment.duration - .03), desired);
          if (state.playing && active) { if (video.paused) void video.play().catch(() => undefined); } else video.pause();
          if (video.readyState >= 2) visuals.set(source.item.id, { node: video, width: source.width, height: source.height });
        }
        renderRecapFrame(canvas.current, state.plan, moments, visuals, position.current, state.settings.motion, !state.playing && state.selected ? `${state.selected}:clean:0` : undefined);
        canvas.current.dataset.frameTime = String(position.current);
        dirty.current = false; lastPaint = now;
      }
      if (state.playing && now - lastReport > 100) { reported.current = position.current; state.onTime(position.current); lastReport = now; }
      if (state.playing && position.current >= state.plan.duration) state.onPlaying(false);
      request = requestAnimationFrame(paint);
    };
    request = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(request); if (target) releaseRecapRenderer(target); };
  }, []);
  const gestures = useMediaGestures({ canvas, enabled: !props.locked && !props.playing, epoch: `${props.plan.style}:${index}:${Math.round(width)}`, selection: `${props.selected}:clean:0`, read: frame => {
    const moment = latest.current.moments.find(moment => moment.item.id === frame.itemId);
    return moment ? resolveCrop(moment.item, frame.key, frame.kind, true, { focusX: moment.descriptor.focusX ?? .5, focusY: moment.descriptor.focusY ?? .5 }) : frame.crop;
  }, select: frame => latest.current.onSelect(frame.itemId), change: (frame, crop) => latest.current.onCrop(frame.itemId, crop), interacting: setCropping });
  return <div ref={slot} className="recap-canvas-slot"><div className="tryout-artboard" style={{ width, height: width * 16 / 9 }}><canvas ref={canvas} role="img" tabIndex={0} aria-label="Year recap preview" aria-description="Pause the recap, then drag a photo or pinch to frame it." data-cropping={cropping} {...gestures} /></div></div>;
}

export function RecapStylePreview({ plan, moments, style }: { plan: RecapPlan; moments: RecapMoment[]; style: RecapPlan["style"] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current; if (!target) return;
    renderRecapFrame(target, { ...plan, style }, new Map(moments.map(moment => [moment.item.id, moment])), new Map(), plan.scenes[1]?.start + .4 || 0, false);
    return () => releaseRecapRenderer(target);
  }, [plan, moments, style]);
  return <canvas ref={canvas} width={144} height={256} aria-hidden="true" />;
}
