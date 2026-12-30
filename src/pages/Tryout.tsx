import "@fontsource/caveat/latin-600.css";
import "@/components/tryout/editor.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownToLine, ArrowLeft, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Columns2, Crop, ImagePlus, Images, LayoutGrid, Loader2, Pause, Play, Plus, SlidersHorizontal, SunMedium, Type, Video, X } from "lucide-react";
import { usesSubjectCutout, fileKind, formats, initialSettings, outputSize, makePages, pageSize, type MediaItem, type Settings, type MediaCrop } from "@/lib/tryout/model";
import { drawPage, loadSources, prepareSubjects, releaseSources, type Source } from "@/lib/tryout/renderer";
import { exportPages, exportVariants, videoExportType } from "@/lib/tryout/export";
import { stopSubjectEngine } from "@/lib/tryout/subject";
import { prepareScenes, prepareVideoMoments } from "@/lib/tryout/scene";
import { stopDepthEngine } from "@/lib/tryout/depth";
import { prepareTypography } from "@/lib/tryout/typography";
import { planVariants } from "../../shared/tryout/presets.js";
import VariantCarousel, { type Recipe } from "@/components/tryout/VariantCarousel";
import FilterPanel, { FilterTray } from "@/components/tryout/FilterPanel";
import { ExportControls, LayoutControls, LightControls, MediaControls, TextControls } from "@/components/tryout/EditorControls";
import { hasFilter } from "@/lib/tryout/filters";
import { createFilter } from "../../shared/tryout/filters.js";
import { mediaFrames, resolveCrop, setMediaCrop, type MediaFrame } from "@/lib/tryout/crop";
import { useMediaGestures } from "@/components/tryout/useMediaGestures";
import SEO from "@/components/SEO";
import { takeRecapMedia, transferRecapMedia } from "@/lib/tryout/recap/model";

type Tool = "media" | "layout" | "look" | "light" | "text";
type Inspector = "media" | "layout" | "filters" | "light" | "text" | "export";
const tools = [{ id: "media", label: "Media", icon: Images }, { id: "layout", label: "Layout", icon: LayoutGrid }, { id: "look", label: "Filters", icon: SlidersHorizontal }, { id: "light", label: "Light", icon: SunMedium }, { id: "text", label: "Text", icon: Type }] as const;
const inspectorTitles: Record<Inspector, string> = { media: "Crop & order", layout: "Layout settings", filters: "Filter effects", light: "Light", text: "Text", export: "Export" };
const emptyMedia: MediaItem[] = [];

export default function Tryout() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [variantBase, setVariantBase] = useState<Settings>(initialSettings);
  const [activeRecipe, setActiveRecipe] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generationMessage, setGenerationMessage] = useState("");
  const generationController = useRef<AbortController | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [panel, setPanel] = useState<Tool | null>(null);
  const [inspector, setInspector] = useState<Inspector | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [maskRevision, setMaskRevision] = useState(0);
  const [mlStatus, setMlStatus] = useState("off");
  const [mlError, setMlError] = useState("");
  const [mlAttempt, setMlAttempt] = useState(0);
  const [compare, setCompare] = useState(false);
  const [cropActive, setCropActive] = useState(false);
  const [selectedFrameId, setSelectedFrameId] = useState("");
  const [frameList, setFrameList] = useState<MediaFrame[]>([]);
  const [previewBounds, setPreviewBounds] = useState({ width: 358, height: 600 });
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [scope, setScope] = useState<"page" | "all">("page");
  const [download, setDownload] = useState<{ url: string; filename: string } | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLElement>(null);
  const canvasSlot = useRef<HTMLDivElement>(null);
  const inspectorHeading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const urls = useRef(new Set<string>());
  const exportController = useRef<AbortController | null>(null);
  const itemsRef = useRef(items); itemsRef.current = items;
  const frameLayout = useRef("");
  const pages = useMemo(() => makePages(items, settings.layout, settings.composition), [items, settings.layout, settings.composition]);
  const currentPage = Math.max(0, Math.min(page, pages.length - 1));
  const currentItems = pages[currentPage] || emptyMedia;
  const selected = currentItems.find(item => item.id === selectedId) || currentItems[0];
  const selectionKey = items.map(item => item.id).join(":");
  const pageKey = currentItems.map(item => item.id).join(":");
  const format = formats[settings.format];
  const targetSize = outputSize(settings);
  const outputHasVideo = (scope === "all" ? items : currentItems).some(item => item.kind === "video");
  const recorderType = videoExportType();
  const hasItems = items.length > 0;
  const pageReady = sources.length > 0 && sources.length === currentItems.length && sources.every((source, index) => !source.disposed && source.item.id === currentItems[index]?.id);

  const catalog = recipes.length ? recipes : sources.length && sources.every(source => !source.disposed) ? planVariants(sources.map(source => ({ id: source.item.id, kind: source.item.kind, width: source.width, height: source.height, analysis: { luminance: source.geometry?.luminance, depthVariation: source.geometry?.variation, personCoverage: source.matte?.found ? source.matte.coverage : 0 } })), settings.format) as Recipe[] : [];
  const locked = busy || generating;
  const canExport = pageReady && !loading && mlStatus !== "loading" && mlStatus !== "error" && !locked;
  const selectedSource = sources.find(source => source.item.id === selected?.id);
  const previewWidth = Math.max(1, Math.min(previewBounds.width, previewBounds.height * format.width / format.height));
  const activeFrame = frameList.find(frame => frame.id === selectedFrameId && frame.itemId === selected?.id) || frameList.find(frame => frame.itemId === selected?.id);
  const cropSelection = selectedFrameId || activeFrame?.id || selected?.id;
  const previewSettings = useMemo(() => ({ ...variantBase, text: settings.text, subtitle: settings.subtitle, filters: settings.filters, format: settings.format }), [variantBase, settings.text, settings.subtitle, settings.filters, settings.format]);
  const cropRevision = JSON.stringify(currentItems.map(item => [item.id, item.fit, item.zoom, item.x, item.y, item.manualCrop, item.frameCrops]));
  const selectedCrop = selected && activeFrame ? resolveCrop(selected, activeFrame.key, activeFrame.kind, settings.autoFrame, selectedSource?.geometry) : selected;
  const editableItem = selected && selectedCrop ? { ...selected, ...selectedCrop, manualCrop: selected.manualCrop || Boolean(activeFrame && selected.frameCrops?.[activeFrame.key]) } : selected;

  useEffect(() => {
    const slot = canvasSlot.current;
    if (!slot) return;
    const measure = () => setPreviewBounds({ width: slot.clientWidth, height: slot.clientHeight });
    const observer = new ResizeObserver(measure); observer.observe(slot); measure();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let frame = 0;
    const resize = () => {
      if (!root.current) return;
      const height = `${Math.round(window.visualViewport?.height || window.innerHeight)}px`;
      root.current.style.height = height; root.current.style.setProperty("--tryout-viewport-height", height);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { const focused = document.activeElement; if (focused instanceof HTMLTextAreaElement && root.current?.contains(focused)) focused.scrollIntoView({ block: "nearest", inline: "nearest" }); });
    };
    window.visualViewport?.addEventListener("resize", resize); window.addEventListener("resize", resize); resize();
    return () => { cancelAnimationFrame(frame); window.visualViewport?.removeEventListener("resize", resize); window.removeEventListener("resize", resize); };
  }, []);
  useEffect(() => { if (inspector) inspectorHeading.current?.focus({ preventScroll: true }); }, [inspector]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !locked) { if (inspector) setInspector(null); else setPanel(null); document.getElementById(`tryout-tool-${panel}`)?.focus({ preventScroll: true }); } };
    window.addEventListener("keydown", escape); return () => window.removeEventListener("keydown", escape);
  }, [inspector, panel, locked]);
  useEffect(() => { if (!hasItems) { setPanel(null); setInspector(null); } }, [hasItems]);

  useEffect(() => () => {
    exportController.current?.abort();
    stopSubjectEngine();
    stopDepthEngine();
    generationController.current?.abort();
    urls.current.forEach(url => URL.revokeObjectURL(url));
  }, []);
  useEffect(() => () => { if (download) URL.revokeObjectURL(download.url); }, [download]);
  useEffect(() => {
    if (!hasItems) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [hasItems]);

  useEffect(() => { setRecipes([]); setActiveRecipe(""); }, [selectionKey]);
  useEffect(() => { let mounted = true; void prepareTypography().then(() => { if (mounted) setMaskRevision(value => value + 1); }); return () => { mounted = false; }; }, []);

  useEffect(() => {
    const controller = new AbortController();
    let owned: Source[] = [];
    setSources([]);
    setLoading(Boolean(currentItems.length));
    setNotice("");
    if (currentItems.length) loadSources(currentItems, controller.signal).then(result => {
      owned = result;
      if (controller.signal.aborted) releaseSources(result);
      else { setSources(result); setLoading(false); }
    }).catch(error => {
      if (!controller.signal.aborted) { setNotice(error.message); setLoading(false); }
    });
    return () => { controller.abort(); releaseSources(owned); };
    // Crop changes reuse decoded media. Reload only when page membership or order changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  useEffect(() => {
    for (const source of sources) if (source.node instanceof HTMLVideoElement) {
      if (playing && !busy && !generating) void source.node.play().catch(() => setPlaying(false));
      else source.node.pause();
    }
  }, [sources, playing, busy, generating]);

  useEffect(() => {
    if ((settings.scene === "none" && settings.light === "off" && !settings.autoFrame && !usesSubjectCutout(settings.composition)) || !sources.length || busy || generating) { setMlStatus("off"); return; }
    const controller = new AbortController();
    let timer = 0;
    setMlError(""); setMlStatus("loading");
    const analyze = async () => {
      try {
        if (settings.light !== "off" || settings.autoFrame) await prepareScenes(sources, controller.signal);
        if (settings.composition !== "clean") await prepareVideoMoments(sources, controller.signal);
        if (settings.scene !== "none" || usesSubjectCutout(settings.composition) || recipes.length) await prepareSubjects(sources, controller.signal);
        if (controller.signal.aborted) return;
        setMaskRevision(value => value + 1);
        setMlStatus(settings.light !== "off" || sources.some(source => source.matte?.found) ? "ready" : "empty");
        if ((settings.scene !== "none" || usesSubjectCutout(settings.composition)) && playing && sources.some(source => source.node instanceof HTMLVideoElement)) timer = window.setTimeout(analyze, 120);
      } catch (error) {
        if (!controller.signal.aborted) { setMlError(error instanceof Error ? error.message : "Portrait analysis failed."); setMlStatus("error"); }
      }
    };
    void analyze();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [sources, settings.scene, settings.light, settings.composition, settings.autoFrame, busy, playing, mlAttempt, generating, recipes.length]);

  useEffect(() => {
    const target = canvas.current;
    if (!target || busy || sources.map(source => source.item.id).join(":") !== pageKey) return;
    const renderWidth = Math.min(864, Math.max(432, Math.round(previewWidth * (window.devicePixelRatio || 1))));
    target.width = renderWidth;
    target.height = Math.round(renderWidth * format.height / format.width);
    const updated = sources.map(source => {
      source.item = currentItems.find(item => item.id === source.item.id) || source.item;
      return source;
    });
    let frame = 0;
    let previous = 0;
    const animate = (time: number) => {
      if (time - previous > 80 || !previous) {
        drawPage(target, updated, compare ? { ...settings, filters: createFilter(), look: "original", scene: "none", light: "off", enhance: 0, gradient: "none", grain: false, vignette: false } : settings, panel === "media" || cropActive ? cropSelection : undefined);
        const frames = mediaFrames(target), signature = JSON.stringify(frames.map(frame => [frame.id, frame.kind, frame.shape, frame.x, frame.y, frame.width, frame.height, frame.sourceWidth, frame.sourceHeight, frame.matrix]));
        if (frameLayout.current !== signature) { frameLayout.current = signature; setFrameList(frames); }
        previous = time;
      }
      if (playing && updated.some(source => source.item.kind === "video")) frame = requestAnimationFrame(animate);
    };
    animate(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [sources, settings, currentItems, pageKey, format.height, format.width, selected?.id, playing, busy, compare, maskRevision, panel, previewWidth, cropActive, cropSelection]);

  const updateSettings = (changes: Partial<Settings>) => {
    setCompare(false);
    setSettings(value => ({ ...value, ...changes }));
    if (changes.format) {
      setVariantBase(value => ({ ...value, format: changes.format }));
      setRecipes(values => values.map(recipe => ({ ...recipe, settings: { ...recipe.settings, format: changes.format } })));
    }
  };
  const readCrop = (frame: MediaFrame) => {
    const item = itemsRef.current.find(item => item.id === frame.itemId);
    return item ? resolveCrop(item, frame.key, frame.kind, settings.autoFrame, sources.find(source => source.item.id === item.id)?.geometry) : frame.crop;
  };
  const changeCrop = (frame: MediaFrame, crop: MediaCrop) => {
    const repeated = canvas.current && mediaFrames(canvas.current).filter(item => item.itemId === frame.itemId).length > 1;
    const next = itemsRef.current.map(item => item.id !== frame.itemId ? item : setMediaCrop(item, frame.key, crop, repeated));
    itemsRef.current = next; setItems(next); setCompare(false);
  };
  const updateItem = (changes: Partial<MediaItem>) => {
    if (!selected) return;
    if (activeFrame) changeCrop(activeFrame, { ...readCrop(activeFrame), ...changes });
    else { const next = itemsRef.current.map(item => item.id === selected.id ? { ...item, ...changes, manualCrop: true } : item); itemsRef.current = next; setItems(next); }
  };
  const addFiles = (selection: FileList | File[] | null, incoming: MediaItem[] = []) => {
    if (!selection || busy || generating) return;
    const added: MediaItem[] = [];
    let skipped = 0;
    for (const [index, file] of Array.from(selection).entries()) {
      const kind = fileKind(file);
      if (!kind) { skipped++; continue; }
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      added.push({ ...incoming[index], id: crypto.randomUUID(), file, url, kind, fit: incoming[index]?.fit || "cover", zoom: incoming[index]?.zoom || 1, x: incoming[index]?.x ?? 50, y: incoming[index]?.y ?? 50 });
    }
    if (added.length) {
      setPage(Math.floor(items.length / pageSize(settings.layout, settings.composition)));
      setSelectedId(added[0].id);
      setItems(values => [...values, ...added]);
      setDownload(null);
    }
    if (skipped) setNotice(`${skipped} file${skipped === 1 ? " was" : "s were"} skipped. Choose photos or videos.`);
  };
  useEffect(() => {
    const incoming = takeRecapMedia(); if (incoming.length) addFiles(incoming.map(item => item.file), incoming);
    // A one-time handoff rebuilds this editor's own object URLs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const removeItem = (item: MediaItem) => {
    setItems(values => values.filter(value => value.id !== item.id));
    URL.revokeObjectURL(item.url);
    urls.current.delete(item.url);
    setDownload(null);
  };
  const moveItem = (direction: number) => {
    if (!selected) return;
    const index = items.findIndex(item => item.id === selected.id);
    const destination = index + direction;
    if (destination < 0 || destination >= items.length) return;
    const next = [...items];
    [next[index], next[destination]] = [next[destination], next[index]];
    setItems(next);
    setSelectedId(selected.id);
    setPage(Math.floor(destination / pageSize(settings.layout, settings.composition)));
  };
  const offerDownload = (result: { blob: Blob; filename: string }) => {
    const url = URL.createObjectURL(result.blob);
    setDownload({ url, filename: result.filename });
    const link = document.createElement("a"); link.href = url; link.download = result.filename;
    document.body.appendChild(link); link.click(); link.remove();
  };
  const downloadCollection = async () => {
    if (busy || generating || !pageReady || !catalog.length) return;
    const controller = new AbortController(); exportController.current = controller;
    setBusy(true); setProgress(0); setNotice(""); setDownload(null);
    try {
      offerDownload(await exportVariants(pages, catalog, settings, controller.signal, fraction => setProgress(Math.round(fraction * 100))));
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === "AbortError" ? "Export cancelled. Your collection is still here." : error instanceof Error ? error.message : "Couldn’t export the collection.");
    } finally { setBusy(false); exportController.current = null; }
  };
  const saveRecipe = () => {
    const recipe = catalog.find(recipe => recipe.presetId === activeRecipe);
    if (!recipe) return;
    const manifest = { ...recipe, settings, assetIds: items.map(item => item.id), assets: items.map(item => ({ id: item.id, name: item.file.name, type: item.kind, fit: item.fit, zoom: item.zoom, x: item.x, y: item.y, manualCrop: Boolean(item.manualCrop), frameCrops: item.frameCrops || {} })) };
    offerDownload({ blob: new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }), filename: `tryout-${recipe.presetId}.recipe.json` });
  };
  const startExport = async (still = false) => {
    if (busy || generating || !pageReady || loading || mlStatus === "loading" || mlStatus === "error") return;
    const controller = new AbortController();
    exportController.current = controller;
    setBusy(true); setProgress(0); setNotice(""); setDownload(null);
    try {
      const chosen = scope === "all" && !still ? pages : [currentItems];
      const result = await exportPages(chosen, settings, still, controller.signal,
        (index, fraction) => setProgress(Math.round((index + fraction) / chosen.length * 100)));
      offerDownload(result);
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === "AbortError" ? "Export cancelled. Your layout is still here." : error instanceof Error ? error.message : "Couldn’t export. Try again.");
    } finally { setBusy(false); exportController.current = null; }
  };

  const generateCollection = async () => {
    if (!pageReady || busy || generating) return;
    const controller = new AbortController();
    generationController.current = controller;
    setGenerating(true); setPlaying(false); setNotice("");
    try {
      setGenerationMessage("Reading scene depth. First use loads an on-device model…");
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      await prepareScenes(sources, controller.signal, (done, total) => setGenerationMessage(`Scene depth · ${done} of ${total} files`));
      setGenerationMessage("Collecting different moments from your clips…");
      await prepareVideoMoments(sources, controller.signal);
      setGenerationMessage("Separating people where present…");
      await prepareSubjects(sources, controller.signal);
      controller.signal.throwIfAborted();
      const plans = planVariants(sources.map(source => ({ id: source.item.id, kind: source.item.kind, width: source.width, height: source.height, analysis: { luminance: source.geometry?.luminance, depthVariation: source.geometry?.variation, personCoverage: source.matte?.found ? source.matte.coverage : 0 } })), settings.format) as Recipe[];
      setVariantBase(settings); setRecipes(plans); setActiveRecipe(plans[0].presetId);
      setSettings(value => ({ ...value, ...plans[0].settings }));
      setMaskRevision(value => value + 1);
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === "AbortError" ? "Generation cancelled. Your files are still here." : error instanceof Error ? error.message : "Couldn’t generate the collection.");
    } finally { setGenerating(false); setGenerationMessage(""); generationController.current = null; }
  };

  const changeTool = (tool: Tool) => {
    if (locked) return;
    if (panel === tool) { setPanel(null); setInspector(null); return; }
    setPanel(tool); setInspector(tool === "text" || tool === "light" ? tool : null);
  };
  const closeInspector = () => {
    setInspector(null);
    if (panel === "light" || panel === "text") setPanel(null);
    requestAnimationFrame(() => document.getElementById(`tryout-tool-${panel}`)?.focus({ preventScroll: true }));
  };
  const changeFilter = (filters: Settings["filters"], replaceColor = false) => updateSettings({ filters, ...(replaceColor ? { look: "original" as const, grain: false, vignette: false } : {}) });
  const applyLayout = (recipe: Recipe) => {
    if (!recipes.length) { setVariantBase(settings); setRecipes(catalog); }
    setActiveRecipe(recipe.presetId); setCompare(false); setPage(0);
    setSettings(value => ({ ...value, ...recipe.settings }));
  };
  const gestures = useMediaGestures({ canvas, enabled: pageReady && !locked && !loading && mlStatus !== "loading", epoch: `${pageKey}:${settings.format}:${settings.layout}:${settings.composition}:${Math.round(previewWidth)}`, selection: cropSelection, read: readCrop, select: frame => { setSelectedId(frame.itemId); setSelectedFrameId(frame.id); }, change: changeCrop, interacting: setCropActive });

  return (
    <main ref={root} className="tryout-editor" data-panel-open={Boolean(panel || inspector)} onDragOver={event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }} onDrop={event => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); addFiles(event.dataTransfer.files); } }}>
      <SEO title="Tryout | Sujan1919" description="Arrange your own photos and videos into post and story layouts." url="https://www.sujan1919.com.np/tryout/" />
      <input ref={files} type="file" accept="image/*,video/*" multiple aria-label="Choose photos and videos" tabIndex={-1} className="sr-only" disabled={locked} onChange={event => { addFiles(event.target.files); event.target.value = ""; }} />

      <header className="tryout-header">
        <div className="tryout-brand"><Link to="/feed/" aria-label="Back to feed" className="tryout-icon"><ArrowLeft size={19} /></Link><h1>Tryout<span>.</span></h1></div>
        <label className="tryout-format"><select aria-label="Canvas format" value={settings.format} disabled={locked} onChange={event => updateSettings({ format: event.target.value as Settings["format"] })}>{(Object.keys(formats) as Settings["format"][]).map(key => <option key={key} value={key}>{formats[key].label} {formats[key].ratio}</option>)}</select><ChevronDown size={12} /></label>
        <div className="tryout-header-actions"><button type="button" className="tryout-icon" aria-label={compare ? "Back to edited" : "View original"} title={compare ? "Back to edited" : "Compare with original"} aria-pressed={compare} disabled={!pageReady || locked || (!compare && !hasFilter(settings.filters) && settings.look === "original" && settings.light === "off" && settings.scene === "none" && !settings.enhance && settings.gradient === "none" && !settings.grain && !settings.vignette)} onClick={() => setCompare(value => !value)}><Columns2 size={18} /></button><button type="button" className="tryout-export" aria-label="Export" disabled={!hasItems || locked} onClick={() => { setInspector(inspector === "export" ? null : "export"); setPanel(null); }}><ArrowDownToLine size={15} /><span>Export</span></button></div>
      </header>

      <div className="tryout-workspace">
        <section className="tryout-stage" aria-label="Preview">
          <div className="tryout-canvas-slot" ref={canvasSlot}>
            <div className="tryout-artboard" style={{ width: previewWidth, height: previewWidth * format.height / format.width }}>
              <canvas ref={canvas} role="img" aria-label="Layout preview" aria-description="Drag a photo to reposition it. Pinch or scroll to zoom. Use arrow keys to move the selected photo and plus or minus to zoom." title="Drag to position · pinch or scroll to zoom" tabIndex={hasItems ? 0 : -1} data-cropping={cropActive} {...gestures} />
              {!hasItems && <div className="tryout-empty"><ImagePlus size={34} strokeWidth={1.2} /><div><h2>Start with your photos</h2><p style={{ marginTop: 9 }}>Photos, videos and PNGs.<br />One file or a whole collection.</p></div><button type="button" className="tryout-primary" onClick={() => files.current?.click()}><Plus size={16} />Choose files</button><small>Files stay on your device.</small></div>}
              {loading && <div role="status" className="tryout-loading"><Loader2 size={25} className="animate-spin" /><span className="sr-only">Loading media</span></div>}
              {compare && <span className="tryout-original">Original</span>}
            </div>
          </div>
          {hasItems && <div className="tryout-stage-meta">{currentItems.some(item => item.kind === "video") && <button type="button" className="tryout-icon" disabled={locked} aria-label={playing ? "Pause preview" : "Play preview"} onClick={() => setPlaying(value => !value)}>{playing ? <Pause size={13} /> : <Play size={13} />}</button>}{pages.length > 1 && <div className="tryout-page"><button type="button" className="tryout-icon" aria-label="Previous page" disabled={currentPage === 0 || locked} onClick={() => setPage(value => Math.max(0, value - 1))}><ChevronLeft size={14} /></button><span>{currentPage + 1} / {pages.length}</span><button type="button" className="tryout-icon" aria-label="Next page" disabled={currentPage === pages.length - 1 || locked} onClick={() => setPage(currentPage + 1)}><ChevronRight size={14} /></button></div>}<span>{format.width} × {format.height}</span></div>}
          {!generating && mlStatus === "loading" && <div role="status" className="tryout-ml"><Loader2 size={12} className="animate-spin" /><span>Preparing light & cutouts…</span></div>}
          {!generating && mlStatus === "error" && <div role="status" className="tryout-ml"><span>{mlError}</span><button type="button" onClick={() => { stopDepthEngine(); stopSubjectEngine(); setMlAttempt(value => value + 1); }}>Retry</button></div>}
        </section>

        {inspector && <aside className="tryout-inspector" aria-label={inspectorTitles[inspector]}>
          <header className="tryout-inspector-header"><h2 tabIndex={-1} ref={inspectorHeading}>{inspectorTitles[inspector]}</h2><button type="button" className="tryout-small-button" aria-label="Close settings" onClick={closeInspector}>Done<Check size={13} /></button></header>
          <div className="tryout-inspector-body" onFocusCapture={event => { const target = event.target; if (target instanceof HTMLTextAreaElement) requestAnimationFrame(() => { if (target.isConnected) target.scrollIntoView({ block: "nearest", inline: "nearest" }); }); }}><fieldset disabled={locked} className="tryout-inspector-fields">
            {inspector === "filters" && <FilterPanel value={settings.filters} onChange={changeFilter} onSave={() => offerDownload({ blob: new Blob([JSON.stringify(settings.filters, null, 2)], { type: "application/json" }), filename: `tryout-${settings.filters.presetId}.filter.json` })} />}
            {inspector === "layout" && <LayoutControls settings={settings} update={changes => { updateSettings(changes); setPage(0); setActiveRecipe(""); }} />}
            {inspector === "media" && <MediaControls selected={editableItem} settings={settings} update={updateSettings} updateItem={updateItem} onMove={moveItem} onRemove={() => selected && removeItem(selected)} first={items[0]?.id === selected?.id} last={items[items.length - 1]?.id === selected?.id} />}
            {inspector === "text" && <TextControls settings={settings} update={updateSettings} />}
            {inspector === "light" && <LightControls settings={settings} update={updateSettings} source={selectedSource} revision={maskRevision} />}
            {inspector === "export" && <ExportControls settings={settings} update={updateSettings} pages={pages.length} scope={scope} setScope={setScope} video={outputHasVideo} recorder={recorderType} size={targetSize} ready={canExport} exportPage={still => void startExport(still)} collectionCount={activeRecipe ? catalog.length : 0} exportCollection={() => void downloadCollection()} saveRecipe={saveRecipe} />}
          </fieldset></div>
        </aside>}
      </div>

      {hasItems && panel && !inspector && <fieldset disabled={locked} className="tryout-tray" aria-label="Active tool" style={{ borderLeft: 0, borderRight: 0, borderBottom: 0, margin: 0, padding: 0 }}>
        {panel === "look" && <FilterTray source={selectedSource} value={settings.filters} onChange={changeFilter} onAdjust={() => setInspector("filters")} />}
        {panel === "layout" && <VariantCarousel recipes={catalog} sources={sources} settings={previewSettings} revision={cropRevision} active={activeRecipe} ready={pageReady && !loading && mlStatus !== "loading"} onApply={applyLayout} onAdjust={() => setInspector("layout")} onSuggest={() => void generateCollection()} />}
        {panel === "media" && <div className="tryout-tray-inner"><div className="tryout-tray-header"><span className="tryout-tray-title">{items.length} {items.length === 1 ? "file" : "files"}</span><span className="tryout-spacer" /><button type="button" aria-label="Crop and arrange media" className="tryout-small-button" disabled={!selected} onClick={() => setInspector("media")}><Crop size={13} />Crop & order</button></div><div className="tryout-strip" aria-label="Your media"><button type="button" className="tryout-media-item tryout-media-add" onClick={() => files.current?.click()}><Plus size={20} /><span style={{ position: "static", background: "none", padding: 0 }}>Add</span></button>{items.map((item, index) => <button type="button" key={item.id} className="tryout-media-item" title={item.file.name} aria-label={`Select ${item.file.name}`} aria-pressed={selected?.id === item.id} onClick={() => { setSelectedId(item.id); setSelectedFrameId(""); setPage(Math.floor(index / pageSize(settings.layout, settings.composition))); }}>{item.kind === "image" ? <img src={item.url} alt="" loading="lazy" /> : <Video size={21} />}<span>{index + 1}</span></button>)}</div></div>}
      </fieldset>}

      <nav className="tryout-toolbar" aria-label="Editing tools">{tools.map(tool => <button type="button" id={`tryout-tool-${tool.id}`} key={tool.id} className="tryout-tool" aria-pressed={panel === tool.id} disabled={locked || (!hasItems && tool.id !== "media")} onClick={() => !hasItems && tool.id === "media" ? files.current?.click() : changeTool(tool.id)}><tool.icon size={21} /><span>{tool.label}</span></button>)}<Link to="/tryout/recap/" className="tryout-tool" aria-label="Year recap" aria-disabled={locked} onClick={event => { if (locked) event.preventDefault(); else transferRecapMedia(items); }}><CalendarDays size={21} /><span>Recap</span></Link></nav>

      {notice && <div role="status" className="tryout-notice"><span>{notice}</span><button type="button" className="tryout-icon" aria-label="Dismiss message" onClick={() => setNotice("")}><X size={14} /></button></div>}
      {(busy || generating) && <div role="status" className="tryout-progress"><div><Loader2 size={16} className="animate-spin" /><span>{generating ? generationMessage : `Creating download · ${progress}%`}</span><button type="button" className="tryout-small-button" onClick={() => { if (busy) exportController.current?.abort(); else { generationController.current?.abort(); stopDepthEngine(); stopSubjectEngine(); } }}>Cancel</button></div>{busy && <progress value={progress} max={100} aria-label="Export progress" />}</div>}
      {download && !busy && !generating && <div role="status" className="tryout-saved"><Check size={13} /><span>Download ready</span><a href={download.url} download={download.filename}>Save again</a><button type="button" aria-label="Dismiss download" className="tryout-icon" style={{ width: 28, height: 28 }} onClick={() => setDownload(null)}><X size={12} /></button></div>}
    </main>
  );
}
