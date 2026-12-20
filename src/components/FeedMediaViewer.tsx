import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import { playableSource, videoPoster, youtubeVideoId } from "@/lib/media";

export type FeedMedia = { url: string; type: "image" | "video" };

export function FeedMediaViewer({ items, index, caption, onIndexChange }: {
  items: FeedMedia[];
  index: number | null;
  caption?: string;
  onIndexChange: (index: number | null) => void;
}) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [playBlockedUrl, setPlayBlockedUrl] = useState<string | null>(null);
  const current = index === null ? undefined : items[index];
  const youtubeId = current ? youtubeVideoId(current.url) : undefined;
  useEffect(() => {
    const player = video.current;
    if (!player || !current) return;
    let active = true;
    player.muted = true;
    void player.play().catch(() => { if (active) setPlayBlockedUrl(current.url); });
    return () => { active = false; player.pause(); };
  }, [current?.url]);
  const move = (direction: number) => {
    if (index === null) return;
    video.current?.pause();
    onIndexChange((index + direction + items.length) % items.length);
  };

  return (
    <Dialog.Root open={Boolean(current)} onOpenChange={(open) => { if (!open) onIndexChange(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100000] bg-black" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[100001] flex h-dvh flex-col bg-black text-white focus:outline-none"
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") { event.preventDefault(); move(1); }
            if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); }
          }}
        >
          <Dialog.Title className="sr-only">Media viewer</Dialog.Title>
          <div className="flex shrink-0 items-center justify-between gap-3 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))]">
            <p className="text-sm tabular-nums text-white/70" aria-live="polite">{index === null ? "" : `${index + 1} / ${items.length}`}</p>
            <Dialog.Close aria-label="Close media" className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20">
              <X size={22} />
            </Dialog.Close>
          </div>
          <div
            className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
            onTouchStart={(event) => {
              touch.current = null;
              if ((event.target as HTMLElement).closest("button, input, iframe")) return;
              if (event.target instanceof HTMLVideoElement && event.touches[0].clientY > event.target.getBoundingClientRect().bottom - 48) return;
              const point = event.touches[0];
              touch.current = { x: point.clientX, y: point.clientY };
            }}
            onTouchEnd={(event) => {
              const start = touch.current;
              touch.current = null;
              if (!start) return;
              const point = event.changedTouches[0];
              const dx = point.clientX - start.x;
              const dy = point.clientY - start.y;
              if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) move(dx < 0 ? 1 : -1);
            }}
            onTouchCancel={() => { touch.current = null; }}
          >
            {current?.type === "image" ? (
              <img key={current.url} src={current.url} alt={caption || "Post image"} className="size-full object-contain" draggable={false} />
            ) : current && youtubeId ? (
              <iframe key={current.url} title={caption || "Post video"} src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&mute=1&playsinline=1`} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen className="aspect-video w-full max-h-full border-0" />
            ) : current ? (
              <video
                key={current.url}
                ref={video}
                src={playableSource(current.url)}
                poster={videoPoster(current.url)}
                autoPlay
                muted
                playsInline
                controls
                preload="auto"
                onError={() => setFailedUrl(current.url)}
                onPlay={() => setPlayBlockedUrl(null)}
                className="size-full object-contain"
              />
            ) : null}
            {current?.url === playBlockedUrl && current.url !== failedUrl && (
              <button type="button" aria-label="Play video" className="absolute grid size-16 place-items-center rounded-full bg-black/60 text-white" onClick={() => {
                void video.current?.play().catch(() => setPlayBlockedUrl(current.url));
              }}>
                <Play size={28} />
              </button>
            )}
            {current?.url === failedUrl && (
              <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80">
                <p className="text-sm">Couldn’t load this video.</p>
                <button type="button" className="min-h-11 rounded-md bg-white px-4 text-sm font-medium text-black" onClick={() => {
                  setFailedUrl(null);
                  video.current?.load();
                  void video.current?.play().catch(() => {});
                }}>Try again</button>
              </div>
            )}
            {items.length > 1 && (
              <>
                <button type="button" aria-label="Previous media" onClick={() => move(-1)} className="absolute left-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 hover:bg-black/60">
                  <ChevronLeft size={22} />
                </button>
                <button type="button" aria-label="Next media" onClick={() => move(1)} className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 hover:bg-black/60">
                  <ChevronRight size={22} />
                </button>
              </>
            )}
          </div>
          <div className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] pt-3">
            {caption && <p className="line-clamp-2 text-sm leading-relaxed text-white/80">{caption}</p>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
