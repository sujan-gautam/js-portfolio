import { useCallback, useEffect, useRef, useState } from "react";

export type PostMusic = { id: string; videoId: string; startTime: number; endTime?: number };
export type PostAudioState = "idle" | "loading" | "playing" | "paused" | "ended" | "unavailable";
export type PostAudioPlayer = {
  getIframe: () => HTMLIFrameElement;
  getVideoData?: () => { video_id?: string };
  loadVideoById: (options: { videoId: string; startSeconds: number; endSeconds?: number }) => void;
  playVideo: () => void; stopVideo: () => void; mute: () => void; unMute: () => void; setVolume: (volume: number) => void;
};
type PlayerEvent = { target: PostAudioPlayer; data?: number };

export function usePostAudio(music: PostMusic | null, muted: boolean) {
  const [player, setPlayer] = useState<PostAudioPlayer | null>(null);
  const [state, setState] = useState<{ key: string; status: PostAudioState }>({ key: "", status: "idle" });
  const key = music ? JSON.stringify([music.id, music.videoId, music.startTime, music.endTime]) : "";
  const current = useRef({ music, key, muted }); current.current = { music, key, muted };
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const failed = useRef("");
  const update = useCallback((status: PostAudioState) => setState(previous => previous.key === current.current.key && previous.status === status ? previous : { key: current.current.key, status }), []);
  const fail = useCallback(() => { clearTimeout(timer.current); failed.current = current.current.key; update("unavailable"); }, [update]);

  const start = useCallback((userRequested = false) => {
    clearTimeout(timer.current); failed.current = "";
    const track = current.current.music;
    if (!track) { try { player?.stopVideo(); } catch { /* Player may be unmounted. */ } update("idle"); return; }
    update("loading");
    timer.current = setTimeout(fail, 12000);
    if (player) try {
      player.loadVideoById({ videoId: track.videoId, startSeconds: track.startTime, endSeconds: track.endTime });
      if (current.current.muted && !userRequested) player.mute(); else { player.unMute(); player.setVolume(100); }
      player.playVideo();
    } catch { fail(); }
  }, [player, fail, update]);
  useEffect(() => { start(); return () => clearTimeout(timer.current); }, [key, start]);

  useEffect(() => {
    try { if (muted) player?.mute(); else player?.unMute(); } catch { /* Player is not ready. */ }
  }, [muted, player]);
  useEffect(() => () => { clearTimeout(timer.current); try { player?.stopVideo(); } catch { /* Player has already been disposed. */ } }, [player]);

  const matches = (event: PlayerEvent) => {
    if (!current.current.music) return false;
    try { const id = event.target.getVideoData?.()?.video_id; return !id || id === current.current.music.videoId; } catch { return true; }
  };
  return {
    player, status: state.key === key ? state.status : music ? "loading" as const : "idle" as const,
    retry: () => start(true),
    onReady: (event: PlayerEvent) => { event.target.getIframe()?.setAttribute("tabindex", "-1"); setPlayer(event.target); },
    onStateChange: (event: PlayerEvent) => {
      if (!matches(event) || failed.current === current.current.key) return;
      if (event.data === 1 || event.data === 2 || event.data === 5) { clearTimeout(timer.current); update(event.data === 1 ? "playing" : "paused"); }
      // Buffering does not add/remove header elements or restart this track.
    },
    onEnd: (event: PlayerEvent) => { if (matches(event)) { clearTimeout(timer.current); update("ended"); } },
    onError: (event: PlayerEvent) => { if (matches(event)) fail(); },
  };
}
