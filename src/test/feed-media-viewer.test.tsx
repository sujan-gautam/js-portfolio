import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FeedMediaViewer, type FeedMedia } from "@/components/FeedMediaViewer";

const items: FeedMedia[] = [
  { type: "image", url: "https://media.example.com/photo.jpg" },
  { type: "video", url: "https://res.cloudinary.com/test/video/upload/v1/clip.mov?download=1" },
  { type: "image", url: "https://media.example.com/another.jpg" },
];

function Viewer() {
  const [index, setIndex] = useState<number | null>(0);
  return <FeedMediaViewer items={items} index={index} caption="A mixed gallery" onIndexChange={setIndex} />;
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("loads a video element when advancing from a fullscreen image and removes it on the next photo", () => {
  render(<Viewer />);
  expect(screen.getByRole("img")).toHaveAttribute("src", items[0].url);
  fireEvent.click(screen.getByRole("button", { name: "Next media" }));
  const video = document.querySelector("video");
  expect(video).toHaveAttribute("src", "https://res.cloudinary.com/test/video/upload/f_mp4/v1/clip.mp4?download=1");
  expect(video).toHaveAttribute("playsinline");
  expect(video).toHaveAttribute("controls");
  expect(video?.muted).toBe(true);
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next media" }));
  expect(document.querySelector("video")).toBeNull();
  expect(screen.getByRole("img")).toHaveAttribute("src", items[2].url);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowLeft" });
  expect(document.querySelector("video")).toHaveAttribute("src", "https://res.cloudinary.com/test/video/upload/f_mp4/v1/clip.mp4?download=1");
});

it("advances from an image to a video with a horizontal swipe and closes the viewer", () => {
  render(<Viewer />);
  const image = screen.getByRole("img");
  fireEvent.touchStart(image, { touches: [{ clientX: 300, clientY: 250 }], changedTouches: [{ clientX: 300, clientY: 250 }] });
  fireEvent.touchEnd(image, { changedTouches: [{ clientX: 80, clientY: 260 }] });
  expect(document.querySelector("video")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Close media" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(document.querySelector("video")).toBeNull();
});
