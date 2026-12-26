import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { framePoint, hitMediaFrame, mediaFrames, panCrop, zoomCrop, type MediaFrame, type Point } from "@/lib/tryout/crop";
import type { MediaCrop } from "@/lib/tryout/model";

type Options = {
  canvas: RefObject<HTMLCanvasElement>; enabled: boolean; epoch: string; selection: string;
  read: (frame: MediaFrame) => MediaCrop; select: (frame: MediaFrame) => void;
  change: (frame: MediaFrame, crop: MediaCrop) => void; interacting: (value: boolean) => void;
};
type Gesture = { frame: MediaFrame; points: Map<number, Point>; start: Map<number, Point>; base: MediaCrop; last: MediaCrop };
const midpoint = (points: Point[]) => ({ x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 });
const distance = (points: Point[]) => Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);

export function useMediaGestures(options: Options) {
  const latest = useRef(options); latest.current = options;
  const gesture = useRef<Gesture | null>(null), timer = useRef<ReturnType<typeof setTimeout>>();
  const point = (clientX: number, clientY: number) => {
    const canvas = latest.current.canvas.current!, rect = canvas.getBoundingClientRect();
    return { x: (clientX - rect.left) / rect.width * canvas.width, y: (clientY - rect.top) / rect.height * canvas.height };
  };
  const commit = (frame: MediaFrame, crop: MediaCrop) => { if (gesture.current) gesture.current.last = crop; latest.current.change(frame, crop); };
  const finishSoon = () => { clearTimeout(timer.current); timer.current = setTimeout(() => latest.current.interacting(false), 250); };
  const cancel = () => {
    const active = gesture.current, canvas = latest.current.canvas.current;
    gesture.current = null;
    for (const id of active?.points.keys() || []) try { if (canvas?.hasPointerCapture(id)) canvas.releasePointerCapture(id); } catch { /* Pointer may already have ended. */ }
    latest.current.interacting(false);
  };
  useEffect(() => { cancel(); return () => { clearTimeout(timer.current); cancel(); }; /* Membership changes invalidate captured geometry. */
  }, [options.epoch, options.enabled]);

  useEffect(() => {
    const canvas = options.canvas.current;
    if (!canvas) return;
    const wheel = (event: WheelEvent) => {
      if (!latest.current.enabled) return;
      const position = point(event.clientX, event.clientY), frame = hitMediaFrame(canvas, position);
      if (!frame) return;
      event.preventDefault();
      latest.current.select(frame); latest.current.interacting(true);
      const crop = latest.current.read(frame), delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1);
      commit(frame, zoomCrop(crop, frame, crop.zoom * Math.exp(-Math.max(-350, Math.min(350, delta)) * 0.002), framePoint(frame, position)));
      finishSoon();
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
    // The ref always points at current callbacks; the native listener must remain non-passive.
  }, [options.canvas]);

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!latest.current.enabled || (event.pointerType === "mouse" && event.button !== 0)) return;
    const position = point(event.clientX, event.clientY);
    if (!gesture.current) {
      const frame = hitMediaFrame(event.currentTarget, position); if (!frame) return;
      const crop = latest.current.read(frame);
      gesture.current = { frame, points: new Map(), start: new Map(), base: crop, last: crop };
      latest.current.select(frame); event.currentTarget.focus({ preventScroll: true });
    }
    const active = gesture.current;
    if (active.points.size >= 2) return;
    event.preventDefault(); clearTimeout(timer.current); latest.current.interacting(true);
    active.points.set(event.pointerId, framePoint(active.frame, position)); active.start = new Map(active.points); active.base = active.last;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic events and unsupported capture retain local dragging. */ }
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const active = gesture.current;
    if (!active || !active.points.has(event.pointerId)) return;
    event.preventDefault(); active.points.set(event.pointerId, framePoint(active.frame, point(event.clientX, event.clientY)));
    const current = [...active.points.values()], start = [...active.start.values()];
    if (current.length === 1) commit(active.frame, panCrop(active.base, active.frame, { x: current[0].x - start[0].x, y: current[0].y - start[0].y }));
    else {
      const initialMid = midpoint(start), nextMid = midpoint(current);
      const zoom = active.base.zoom * distance(current) / Math.max(1, distance(start));
      const cropped = zoomCrop(active.base, active.frame, zoom, initialMid);
      commit(active.frame, panCrop(cropped, active.frame, { x: nextMid.x - initialMid.x, y: nextMid.y - initialMid.y }));
    }
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const active = gesture.current;
    if (!active || !active.points.has(event.pointerId)) return;
    active.points.delete(event.pointerId);
    try { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Capture has already ended. */ }
    if (active.points.size) { active.start = new Map(active.points); active.base = active.last; }
    else { gesture.current = null; finishSoon(); }
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (!latest.current.enabled || event.ctrlKey || event.metaKey || event.altKey) return;
    const canvas = latest.current.canvas.current!, frames = mediaFrames(canvas), frame = frames.find(frame => frame.id === latest.current.selection) || frames[0];
    if (!frame) return;
    const crop = latest.current.read(frame), amount = event.shiftKey ? .1 : .02;
    let next: MediaCrop;
    if (event.key.startsWith("Arrow")) {
      const delta = { x: event.key === "ArrowLeft" ? -frame.width * amount : event.key === "ArrowRight" ? frame.width * amount : 0, y: event.key === "ArrowUp" ? -frame.height * amount : event.key === "ArrowDown" ? frame.height * amount : 0 };
      next = panCrop(crop, frame, delta);
    } else if (["+", "=", "-", "_"].includes(event.key)) next = zoomCrop(crop, frame, crop.zoom * (["-", "_"].includes(event.key) ? 1 / 1.1 : 1.1), { x: frame.width / 2, y: frame.height / 2 });
    else return;
    event.preventDefault(); latest.current.select(frame); latest.current.interacting(true); commit(frame, next); finishSoon();
  };
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: cancel, onLostPointerCapture: (event: ReactPointerEvent<HTMLCanvasElement>) => { if (gesture.current?.points.has(event.pointerId)) cancel(); }, onKeyDown };
}
