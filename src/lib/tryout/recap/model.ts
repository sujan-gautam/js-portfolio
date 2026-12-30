import { planRecap } from "../../../../shared/tryout/recap.js";
import type { MediaItem } from "../model";

export type RecapDescriptor = Parameters<typeof planRecap>[0][number];
export type RecapOptions = Parameters<typeof planRecap>[1];
export type RecapPlan = ReturnType<typeof planRecap>;
export type RecapImportFailure = { id: string; name: string; message: string };
export type RecapMoment = {
  item: MediaItem; descriptor: RecapDescriptor;
  thumbnailUrl: string; thumbnail: HTMLImageElement;
  clipStart: number; duration: number; caption: string; ai: boolean;
};
export type RecapStyle = "archive" | "nocturne" | "postcards";
export type RecapSettings = { year: number; style: RecapStyle; targetLength: 15 | 30 | 60; order: "date" | "flow" | "manual"; title: string; resolution: "hd" | "4k"; motion: boolean; highlights: boolean };
export const recapDefaults = (): RecapSettings => ({ year: new Date().getFullYear(), style: "archive", targetLength: 30, order: "date", title: "", resolution: "hd", motion: true, highlights: false });
export function recapSize(resolution: RecapSettings["resolution"]) { return resolution === "4k" ? { width: 2160, height: 3840 } : { width: 1080, height: 1920 }; }
export function releaseMoments(moments: RecapMoment[]) { for (const moment of moments) { URL.revokeObjectURL(moment.thumbnailUrl); moment.thumbnail.src = ""; } }

let transfer: MediaItem[] = [];
export function transferRecapMedia(items: MediaItem[]) { transfer = items.map(item => ({ ...item })); }
export function takeRecapMedia() { const items = transfer; transfer = []; return items; }
export function clockLabel(seconds: number) { return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`; }
