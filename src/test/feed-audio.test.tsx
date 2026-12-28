import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePostAudio, type PostAudioPlayer, type PostMusic } from "@/components/feed/usePostAudio";

const music: PostMusic = { id: "first-post", videoId: "track-a", startTime: 5, endTime: 20 };
function makePlayer() {
  let videoId = "";
  const iframe = document.createElement("iframe");
  return {
    getIframe: () => iframe,
    getVideoData: () => ({ video_id: videoId }),
    loadVideoById: vi.fn((options: { videoId: string }) => { videoId = options.videoId; }),
    playVideo: vi.fn(), stopVideo: vi.fn(), mute: vi.fn(), unMute: vi.fn(), setVolume: vi.fn(),
  } satisfies PostAudioPlayer;
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("keeps an unavailable track selected without reloading it on errors, buffering or mute changes", () => {
  const player = makePlayer();
  const hook = renderHook(({ track, muted }) => usePostAudio(track, muted), { initialProps: { track: music, muted: true } });
  act(() => hook.result.current.onReady({ target: player }));
  expect(player.loadVideoById).toHaveBeenCalledTimes(1);
  act(() => hook.result.current.onError({ target: player, data: 100 }));
  expect(hook.result.current.status).toBe("unavailable");
  act(() => hook.result.current.onStateChange({ target: player, data: 3 }));
  hook.rerender({ track: { ...music }, muted: false });
  act(() => vi.advanceTimersByTime(30000));
  expect(hook.result.current.status).toBe("unavailable");
  expect(player.loadVideoById).toHaveBeenCalledTimes(1);
  expect(player.unMute).toHaveBeenCalled();
});

it("times out stalled initialization once and cleans up the pending timeout", () => {
  const hook = renderHook(() => usePostAudio(music, true));
  expect(hook.result.current.status).toBe("loading");
  act(() => vi.advanceTimersByTime(12000));
  expect(hook.result.current.status).toBe("unavailable");
  act(() => vi.advanceTimersByTime(12000));
  expect(hook.result.current.status).toBe("unavailable");
  hook.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("retries failed audio only after an explicit user action and accepts playback again", () => {
  const player = makePlayer();
  const hook = renderHook(() => usePostAudio(music, true));
  act(() => hook.result.current.onReady({ target: player }));
  act(() => hook.result.current.onError({ target: player, data: 100 }));
  expect(player.loadVideoById).toHaveBeenCalledTimes(1);
  act(() => hook.result.current.retry());
  expect(player.loadVideoById).toHaveBeenCalledTimes(2);
  expect(player.unMute).toHaveBeenCalled();
  expect(hook.result.current.status).toBe("loading");
  act(() => hook.result.current.onStateChange({ target: player, data: 1 }));
  expect(hook.result.current.status).toBe("playing");
});

it("loads a different post's excerpt of the same song once and does not reload ended audio", () => {
  const player = makePlayer();
  const hook = renderHook(({ track }) => usePostAudio(track, true), { initialProps: { track: music } });
  act(() => hook.result.current.onReady({ target: player }));
  hook.rerender({ track: { ...music, id: "second-post", startTime: 25, endTime: 40 } });
  expect(player.loadVideoById).toHaveBeenCalledTimes(2);
  expect(player.loadVideoById).toHaveBeenLastCalledWith({ videoId: "track-a", startSeconds: 25, endSeconds: 40 });
  act(() => hook.result.current.onEnd({ target: player }));
  expect(hook.result.current.status).toBe("ended");
  expect(player.loadVideoById).toHaveBeenCalledTimes(2);
});

it("ignores events for a previous song and stops audio after leaving a music post", () => {
  const player = makePlayer();
  const hook = renderHook(({ track }: { track: PostMusic | null }) => usePostAudio(track, true), { initialProps: { track: music as PostMusic | null } });
  act(() => hook.result.current.onReady({ target: player }));
  const previous = makePlayer(); previous.loadVideoById({ videoId: "old-track" });
  act(() => hook.result.current.onError({ target: previous, data: 100 }));
  expect(hook.result.current.status).toBe("loading");
  act(() => hook.result.current.onStateChange({ target: player, data: 1 }));
  expect(hook.result.current.status).toBe("playing");
  hook.rerender({ track: null });
  expect(hook.result.current.status).toBe("idle");
  expect(player.stopVideo).toHaveBeenCalledTimes(1);
});
