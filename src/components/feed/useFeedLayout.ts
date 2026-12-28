import { useLayoutEffect, useState, type RefObject } from "react";

export function useFeedViewport(ref: RefObject<HTMLElement>) {
  useLayoutEffect(() => {
    let frame = 0;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => ref.current?.style.setProperty("--feed-viewport-height", `${Math.round(window.visualViewport?.height || window.innerHeight)}px`));
    };
    resize();
    window.visualViewport?.addEventListener("resize", resize);
    window.addEventListener("resize", resize);
    return () => { cancelAnimationFrame(frame); window.visualViewport?.removeEventListener("resize", resize); window.removeEventListener("resize", resize); };
  }, [ref]);
}

// A single observer chooses the page at the viewport's centre. Playback state
// never recreates observers or changes which post owns the shared player.
export function useActiveFeedPost(ref: RefObject<HTMLElement>, postKey: string) {
  const [activeId, setActiveId] = useState<string | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const pages = Array.from(root.querySelectorAll<HTMLElement>("[data-feed-post-id]"));
    if (!pages.length) { setActiveId(null); return; }
    let observer: IntersectionObserver;
    const observe = () => {
      observer?.disconnect();
      const visible = new Set<HTMLElement>();
      const inset = Math.max(0, (root.clientHeight - 2) / 2);
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRect.height > 0) visible.add(entry.target as HTMLElement);
          else visible.delete(entry.target as HTMLElement);
        }
        const rect = root.getBoundingClientRect(), centre = rect.top + rect.height / 2;
        const current = [...visible].sort((a, b) => {
          const ar = a.getBoundingClientRect(), br = b.getBoundingClientRect();
          return Math.abs((ar.top + ar.bottom) / 2 - centre) - Math.abs((br.top + br.bottom) / 2 - centre);
        })[0];
        if (current) setActiveId(current.dataset.feedPostId!);
      }, { root, rootMargin: `-${inset}px 0px -${inset}px 0px`, threshold: 0 });
      pages.forEach(page => observer.observe(page));
    };
    setActiveId(pages[0].dataset.feedPostId!);
    observe();
    const resize = new ResizeObserver(observe); resize.observe(root);
    return () => { observer.disconnect(); resize.disconnect(); };
  }, [ref, postKey]);
  return activeId;
}

export function usePostMediaSize(ref: RefObject<HTMLElement>, enabled: boolean) {
  useLayoutEffect(() => {
    const post = ref.current, page = post?.closest<HTMLElement>("[data-feed-page]"), root = page?.parentElement;
    if (!post || !page || !root || !enabled) return;
    const coarse = window.matchMedia("(pointer: coarse)");
    let pending = 0;
    const measure = () => {
      const media = Array.from(post.querySelectorAll<HTMLElement>(".feed-fit-media"));
      if (!coarse.matches) { media.forEach(node => node.style.removeProperty("--feed-media-height")); return; }
      const wrapper = post.parentElement!, style = getComputedStyle(wrapper);
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth);
      const stories = page.querySelector<HTMLElement>(":scope > header")?.getBoundingClientRect().height || 0;
      const used = post.getBoundingClientRect().height - media.reduce((height, node) => height + node.getBoundingClientRect().height, 0);
      const available = Math.max(0, root.clientHeight - stories - padding - used - 8);
      const desired = media.map(node => Math.min(node.clientWidth * Number(node.dataset.feedRatio || 1.25), innerWidth < 640 ? 640 : 342));
      const total = desired.reduce((sum, height) => sum + height, 0);
      media.forEach((node, index) => {
        const height = `${Math.floor(Math.max(72, Math.min(desired[index], available * desired[index] / Math.max(1, total))))}px`;
        if (node.style.getPropertyValue("--feed-media-height") !== height) node.style.setProperty("--feed-media-height", height);
      });
    };
    const schedule = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(measure); };
    measure();
    const resize = new ResizeObserver(schedule); resize.observe(root); resize.observe(post);
    const header = page.querySelector(":scope > header"); if (header) resize.observe(header);
    coarse.addEventListener("change", schedule);
    return () => { cancelAnimationFrame(pending); resize.disconnect(); coarse.removeEventListener("change", schedule); };
  }, [ref, enabled]);
}
