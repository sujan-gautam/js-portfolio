import "@fontsource/caveat/latin-600.css";
import "@/components/tryout/editor.css";
import "@/components/tryout/recap.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowDownToLine, Check, CheckCircle2, Crop, Film, Images, Loader2, Music2, Pause, Play, Plus, Share2, SlidersHorizontal, Type, X } from "lucide-react";
import { planRecap, RECAP_STYLES, isRecapContentScene } from "../../shared/tryout/recap.js";
import RecapPreview, { RecapStylePreview } from "@/components/tryout/RecapPreview";
import { MediaControls } from "@/components/tryout/EditorControls";
import { analyzeRecap } from "@/lib/tryout/recap/analyze";
import { stopRecapClassifier } from "@/lib/tryout/recap/classify";
import { stopSubjectEngine } from "@/lib/tryout/subject";
import { exportRecap, readRecapSoundtrack, shareRecap } from "@/lib/tryout/recap/export";
import { recapDefaults, recapSize, releaseMoments, takeRecapMedia, transferRecapMedia, clockLabel, type RecapMoment, type RecapSettings, type RecapImportFailure } from "@/lib/tryout/recap/model";
import { fileKind, initialSettings, type MediaItem, type MediaCrop } from "@/lib/tryout/model";
import { prepareTypography } from "@/lib/tryout/typography";
import { resolveCrop } from "@/lib/tryout/crop";
import SEO from "@/components/SEO";

type Panel = "moments" | "style" | "pace" | "text" | "export" | "crop" | "imports";
const tabs = [{ id: "moments", label: "Moments", icon: Images }, { id: "style", label: "Look", icon: Film }, { id: "pace", label: "Pace", icon: SlidersHorizontal }, { id: "text", label: "Text", icon: Type }] as const;
const panelNames: Record<Panel, string> = { moments: "Your moments", style: "Recap look", pace: "Timing & sound", text: "Words", export: "Export recap", crop: "Frame this moment", imports: "Files to review" };

export default function YearRecap() {
  const [items, setItems] = useState<MediaItem[]>([]), [moments, setMoments] = useState<RecapMoment[]>([]);
  const [settings, setSettings] = useState<RecapSettings>(recapDefaults), [yearDraft, setYearDraft] = useState(String(new Date().getFullYear()));
  const [panel, setPanel] = useState<Panel | null>(null), [selected, setSelected] = useState("");
  const [time, setTime] = useState(0), [playing, setPlaying] = useState(false);
  const [processing, setProcessing] = useState(false), [busy, setBusy] = useState(false), [progress, setProgress] = useState(0);
  const [stage, setStage] = useState(""), [analysisError, setAnalysisError] = useState(false), [notice, setNotice] = useState("");
  const [failed, setFailed] = useState<RecapImportFailure[]>([]), [analysisWarnings, setAnalysisWarnings] = useState<string[]>([]);
  const [audioFile, setAudioFile] = useState<File | null>(null), [soundtrack, setSoundtrack] = useState<AudioBuffer | null>(null), [audioUrl, setAudioUrl] = useState("");
  const [output, setOutput] = useState<{ file: File; url: string } | null>(null);
  const [showOutput, setShowOutput] = useState(false);
  const files = useRef<HTMLInputElement>(null), audioFiles = useRef<HTMLInputElement>(null), root = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null), audio = useRef<HTMLAudioElement>(null);
  const controller = useRef<AbortController | null>(null), momentsRef = useRef(moments), itemsRef = useRef(items), urls = useRef(new Set<string>()), yearEdited = useRef(false);
  momentsRef.current = moments; itemsRef.current = items;
  const locked = processing || busy;
  const pending = items.filter(item => !moments.some(moment => moment.item.id === item.id));
  const planned = useMemo(() => {
    if (!moments.length) return { plan: null, error: "" };
    try { return { plan: planRecap(moments.map(moment => ({ ...moment.descriptor, selected: moment.descriptor.selected ?? (settings.highlights ? undefined : true) })), { year: settings.year, style: settings.style, targetLength: settings.targetLength, order: settings.order, title: settings.title }), error: "" }; }
    catch (error) { return { plan: null, error: error instanceof Error ? error.message : "Keep at least one moment." }; }
  }, [moments, settings.year, settings.style, settings.targetLength, settings.order, settings.title, settings.highlights]);
  const plan = planned.plan, selectedMoment = moments.find(moment => moment.item.id === selected), chosen = new Set(plan?.assetIds || []), size = recapSize(settings.resolution);
  const editKey = `${plan?.assetIds.join(":")}:${settings.year}:${settings.style}:${settings.targetLength}:${settings.order}`;
  const inspector = panel && !["moments", "style"].includes(panel);
  const update = (changes: Partial<RecapSettings>) => { setSettings(value => ({ ...value, ...changes })); setOutput(null); };
  const chooseHighlights = (highlights: boolean) => { update({ highlights }); setMoments(values => values.map(moment => ({ ...moment, descriptor: { ...moment.descriptor, selected: undefined } }))); };
  const updateCrop = (id: string, crop: MediaCrop) => { setMoments(values => values.map(moment => moment.item.id === id ? { ...moment, item: { ...moment.item, ...crop, manualCrop: true } } : moment)); setOutput(null); };
  const download = (file: File, url: string) => { const link = document.createElement("a"); link.href = url; link.download = file.name; document.body.appendChild(link); link.click(); link.remove(); };

  useEffect(() => {
    let frame = 0;
    const resize = () => { const height = `${Math.round(window.visualViewport?.height || innerHeight)}px`; root.current?.style.setProperty("--tryout-viewport-height", height); if (root.current) root.current.style.height = height; cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { const element = document.activeElement; if (element instanceof HTMLTextAreaElement && root.current?.contains(element)) element.scrollIntoView({ block: "nearest" }); }); };
    resize(); window.visualViewport?.addEventListener("resize", resize); window.addEventListener("resize", resize);
    return () => { cancelAnimationFrame(frame); window.visualViewport?.removeEventListener("resize", resize); window.removeEventListener("resize", resize); };
  }, []);
  useEffect(() => { const ownedUrls = urls.current; void prepareTypography(); return () => { controller.current?.abort(); stopRecapClassifier(); stopSubjectEngine(); releaseMoments(momentsRef.current); ownedUrls.forEach(url => URL.revokeObjectURL(url)); }; }, []);
  useEffect(() => { if (output) return () => URL.revokeObjectURL(output.url); }, [output]);
  useEffect(() => { if (audioUrl) return () => URL.revokeObjectURL(audioUrl); }, [audioUrl]);
  useEffect(() => { setTime(0); setPlaying(false); }, [editKey]);
  useEffect(() => { if (inspector) heading.current?.focus({ preventScroll: true }); }, [inspector, panel]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !locked) { setPanel(null); setShowOutput(false); } };
    const hidden = () => { if (document.hidden) setPlaying(false); };
    window.addEventListener("keydown", escape); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("keydown", escape); document.removeEventListener("visibilitychange", hidden); };
  }, [locked]);
  useEffect(() => {
    if (!items.length) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protect); return () => window.removeEventListener("beforeunload", protect);
  }, [items.length]);
  useEffect(() => { const node = audio.current; if (!node) return; if (playing) void node.play().catch(() => setNotice("Tap Play again to hear your soundtrack.")); else node.pause(); }, [playing, audioUrl]);
  useEffect(() => { const node = audio.current; if (node && Number.isFinite(node.duration) && node.duration > 0 && Math.abs(node.currentTime - time % node.duration) > .3) node.currentTime = time % node.duration; }, [time]);

  const runAnalysis = async (selection: MediaItem[], ai: boolean) => {
    if (!selection.length || controller.current) return;
    const abort = new AbortController(); controller.current = abort;
    setProcessing(true); setPlaying(false); setAnalysisError(false); setNotice(""); setOutput(null); setProgress(0);
    try {
      const result = await analyzeRecap(selection, ai, abort.signal, (done, total, label) => { setStage(`${label} · ${done} / ${total}`); setProgress(Math.round(done / total * 100)); });
      abort.signal.throwIfAborted();
      setMoments(values => [...values, ...result.moments]);
      setFailed(values => [...values.filter(value => !selection.some(item => item.id === value.id)), ...result.failures]);
      setAnalysisWarnings(values => [...new Set([...values, ...result.warnings])]);
      if (!yearEdited.current) {
        const years = new Map<number, number>();
        for (const moment of [...momentsRef.current, ...result.moments]) if (moment.descriptor.capturedAt) { const year = new Date(moment.descriptor.capturedAt).getUTCFullYear(); years.set(year, (years.get(year) || 0) + 1); }
        const year = [...years].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
        if (year) { setSettings(value => ({ ...value, year })); setYearDraft(String(year)); }
      }
      if (result.failures.length) { setNotice(`${result.moments.length} of ${selection.length} files added. ${result.failures.length} need attention — review or retry them below.`); setPanel("imports"); }
      else if (result.warnings.length) setNotice(`All ${result.moments.length} files added. Some AI analysis was unavailable; those files use quick framing.`);
    } catch (error) {
      if (abort.signal.aborted) setNotice("Analysis stopped. Your selected files are still here.");
      else { console.error("Recap analysis:", error); setAnalysisError(true); setNotice("AI analysis couldn't finish. Retry or choose Quick edit. Your files are still here."); }
    } finally { controller.current = null; setProcessing(false); setStage(""); }
  };
  const addFiles = (selection: FileList | File[] | null, incoming: MediaItem[] = []) => {
    if (!selection || locked) return;
    const added: MediaItem[] = []; let skipped = 0;
    for (const [index, file] of Array.from(selection).entries()) {
      const kind = fileKind(file); if (!kind) { skipped++; continue; }
      const url = URL.createObjectURL(file); urls.current.add(url);
      added.push({ ...incoming[index], id: crypto.randomUUID(), file, url, kind, fit: incoming[index]?.fit || "cover", zoom: incoming[index]?.zoom || 1, x: incoming[index]?.x ?? 50, y: incoming[index]?.y ?? 50 });
    }
    setItems(values => [...values, ...added]);
    if (added.length) void runAnalysis(added, true);
    if (skipped) setNotice(`${skipped} unsupported file${skipped === 1 ? " was" : "s were"} skipped.`);
  };
  useEffect(() => {
    const incoming = takeRecapMedia(); if (incoming.length) addFiles(incoming.map(item => item.file), incoming);
    // Consume the temporary handoff once; this editor owns its new object URLs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const seek = (value: number) => { setPlaying(false); setTime(value); };
  const selectMoment = (id: string) => {
    setSelected(id); setPlaying(false);
    const scene = plan?.scenes.find(scene => scene.assetIds.includes(id) && isRecapContentScene(scene));
    if (scene) setTime(scene.start + scene.duration * .35);
  };
  const include = (id: string, value: boolean | undefined) => { setMoments(values => values.map(moment => moment.item.id === id ? { ...moment, descriptor: { ...moment.descriptor, selected: value } } : moment)); setOutput(null); };
  const loadAudio = async (file?: File) => {
    if (!file || locked) return;
    if (file.size > 80 * 1024 * 1024) { setNotice("Choose a soundtrack smaller than 80 MB."); return; }
    const abort = new AbortController(); controller.current = abort; setBusy(true); setStage("Reading soundtrack");
    try { const buffer = await readRecapSoundtrack(file, abort.signal); setSoundtrack(buffer); setAudioFile(file); setAudioUrl(URL.createObjectURL(file)); setOutput(null); }
    catch (error) { if (!abort.signal.aborted) setNotice(error instanceof Error ? error.message : "Couldn't read this soundtrack."); }
    finally { setBusy(false); setStage(""); controller.current = null; }
  };
  const createExport = async (cover = false) => {
    if (!plan || locked) return;
    setPlaying(false); setBusy(true); setNotice(""); setProgress(0); setStage(cover ? "Creating cover" : "Creating your recap");
    const abort = new AbortController(); controller.current = abort;
    try {
      const result = await exportRecap(plan, moments, settings, soundtrack, abort.signal, fraction => setProgress(Math.round(fraction * 100)), cover ? time : undefined);
      abort.signal.throwIfAborted(); const file = new File([result.blob], result.filename, { type: result.blob.type }), url = URL.createObjectURL(file);
      if (cover) { urls.current.add(url); download(file, url); setNotice("Cover saved."); }
      else { setOutput({ file, url }); download(file, url); setPanel(null); }
    } catch (error) { setNotice(abort.signal.aborted ? "Export cancelled. Your edit is still here." : error instanceof Error ? error.message : "Couldn't export this recap."); }
    finally { controller.current = null; setBusy(false); setStage(""); }
  };
  const share = async () => {
    if (!output || !plan) return;
    try { if (!(await shareRecap(output.file, plan.year))) setNotice("Save the video, then share it from your device. File sharing isn't available in this browser."); }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setNotice("Sharing couldn't open. You can download the video and share it from your device."); }
  };
  const selectedCrop = selectedMoment && resolveCrop(selectedMoment.item, "clean:0", "photo", true, { focusX: selectedMoment.descriptor.focusX ?? .5, focusY: selectedMoment.descriptor.focusY ?? .5 });

  return <main ref={root} className="tryout-editor recap-editor" data-panel-open={Boolean(panel)} onDragOver={event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }} onDrop={event => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); addFiles(event.dataTransfer.files); } }}>
    <SEO title="Year Recap | Tryout" description="Turn your own photos and videos into an editable year recap. Arrange moments on your device, export in 4K, and share your video." url="https://www.sujan1919.com.np/tryout/recap/" />
    <input ref={files} type="file" multiple accept="image/*,video/*" aria-label="Choose recap photos and videos" className="sr-only" disabled={locked} onChange={event => { addFiles(event.target.files); event.target.value = ""; }} />
    <input ref={audioFiles} type="file" accept="audio/*" aria-label="Choose your soundtrack" className="sr-only" disabled={locked} onChange={event => { void loadAudio(event.target.files?.[0]); event.target.value = ""; }} />
    {audioUrl && <audio ref={audio} src={audioUrl} loop preload="metadata" />}
    <header className="tryout-header recap-header">
      <div className="tryout-brand"><Link to="/tryout/" onClick={event => { if (locked) event.preventDefault(); else transferRecapMedia(moments.length ? moments.map(moment => moment.item) : items); }} aria-label="Back to Tryout" className="tryout-icon"><ArrowLeft size={19} /></Link><h1>Tryout<span>.</span></h1><span className="recap-mode">Year recap</span></div>
      <input className="recap-year" aria-label="Recap year" type="text" inputMode="numeric" maxLength={4} value={yearDraft} disabled={locked} onChange={event => { yearEdited.current = true; setYearDraft(event.target.value); const year = Number(event.target.value); if (year >= 1900 && year <= 2200 && Number.isInteger(year)) update({ year }); }} onBlur={() => setYearDraft(String(settings.year))} />
      <button type="button" className="tryout-export" disabled={!plan || locked} onClick={() => { setPlaying(false); setPanel(panel === "export" ? null : "export"); }}><ArrowDownToLine size={15} /><span>Export</span></button>
    </header>
    <div className="tryout-workspace">
      <section className="recap-stage" aria-label="Recap preview">
        {plan ? <RecapPreview plan={plan} moments={moments} settings={settings} time={time} onTime={setTime} playing={playing} onPlaying={setPlaying} selected={selected} onSelect={setSelected} onCrop={updateCrop} locked={locked} /> : <div className="recap-intro">
          <div className="recap-year-art" aria-hidden="true"><span>{String(settings.year).slice(0, 2)}</span><span>{String(settings.year).slice(2)}</span><i /><i /><i /></div>
          <div><h2>Your year, in moments.</h2><p>Choose photos and clips.<br />Review the edit. Make it yours.</p></div>
          <button type="button" className="tryout-primary" disabled={locked} onClick={() => files.current?.click()}><Plus size={17} />Choose moments</button>
          <small>AI works on your device. Your files stay here.</small>
        </div>}
        {plan && <div className="recap-playback"><button type="button" className="tryout-icon" aria-label={playing ? "Pause recap" : "Play recap"} disabled={locked} onClick={() => { if (time >= plan.duration - .02) setTime(0); setPlaying(value => !value); }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button><span>{clockLabel(time)}</span><input type="range" aria-label="Recap position" min={0} max={plan.duration} step={.02} value={time} disabled={locked} onChange={event => seek(Number(event.target.value))} /><span>{clockLabel(plan.duration)}</span></div>}
        {plan && !locked && <div className="recap-edit-meta"><span>{plan.assetIds.length} of {moments.length} moments</span><span>{playing ? "Preview" : selected ? "Drag or pinch to frame" : "Pause to frame any photo"}</span></div>}
        {!locked && pending.length > 0 && <div className="recap-pending"><span>{pending.length} {failed.length ? "files to review" : analysisError ? "waiting" : "not analyzed"}</span><button type="button" className="tryout-small-button" onClick={() => void runAnalysis(pending, true)}>Retry files</button><button type="button" className="tryout-small-button" onClick={() => setPanel("imports")}>Review files</button>{analysisError && <button type="button" className="tryout-small-button" onClick={() => void runAnalysis(pending, false)}>Quick edit</button>}</div>}
        {planned.error && <p role="status" className="recap-plan-error">{planned.error}</p>}
      </section>
      {inspector && <aside className="tryout-inspector" aria-label={panelNames[panel!]}>
        <header className="tryout-inspector-header"><h2 ref={heading} tabIndex={-1}>{panelNames[panel!]}</h2><button type="button" className="tryout-small-button" disabled={locked} aria-label="Close recap settings" onClick={() => setPanel(null)}>Done<Check size={13} /></button></header>
        <div className="tryout-inspector-body"><fieldset className="tryout-inspector-fields tryout-controls" disabled={locked}>
          {panel === "imports" && <>
            <p className="tryout-note">{moments.length} of {items.length} files read. Unread files stay here until you retry or remove them.</p>
            <div className="recap-file-issues" role="list" aria-label="Unread recap files">{pending.map(item => <div role="listitem" key={item.id}><strong>{item.file.name}</strong><p>{failed.find(value => value.id === item.id)?.message || "This file has not been analyzed yet."}</p><button type="button" className="tryout-small-button" onClick={() => void runAnalysis([item], true)}>Retry</button><button type="button" className="tryout-small-button" aria-label={`Remove unread ${item.file.name}`} onClick={() => { setItems(values => values.filter(value => value.id !== item.id)); setFailed(values => values.filter(value => value.id !== item.id)); URL.revokeObjectURL(item.url); urls.current.delete(item.url); }}>Remove</button></div>)}</div>
            <button type="button" className="tryout-primary" disabled={!pending.length} onClick={() => void runAnalysis(pending, true)}>Retry unread files</button>
            <button type="button" className="tryout-button" onClick={() => files.current?.click()}>Choose more files</button>
          </>}
          {panel === "pace" && <>
            <div className="tryout-field"><span id="recap-target-length">Target length</span><div className="tryout-row" role="group" aria-labelledby="recap-target-length">{([15, 30, 60] as const).map(targetLength => <button type="button" key={targetLength} className="tryout-button" aria-pressed={settings.targetLength === targetLength} onClick={() => update({ targetLength })}>{targetLength}s</button>)}</div></div>
            <label className="tryout-field"><span>Order</span><select aria-label="Recap order" value={settings.order} onChange={event => update({ order: event.target.value as RecapSettings["order"] })}><option value="date">Date order</option><option value="flow">Visual flow</option><option value="manual">Your order</option></select></label>
            <label className="tryout-check"><span>Gentle camera movement</span><input type="checkbox" checked={settings.motion} onChange={event => update({ motion: event.target.checked })} /></label>
            <label className="tryout-check"><span>Suggested highlights</span><input type="checkbox" checked={settings.highlights} onChange={event => chooseHighlights(event.target.checked)} /></label>
            <p className="tryout-note">All photos and clips are included by default. Turn on highlights for a shorter selection.</p>
            {chosen.size < moments.length && <button type="button" className="tryout-button" onClick={() => chooseHighlights(false)}>Use all {moments.length} moments</button>}
            <div className="recap-soundtrack"><Music2 size={18} /><div><strong>{audioFile ? audioFile.name : "Soundtrack"}</strong><small>{audioFile ? "From your uploaded file" : "Add your own audio, or keep it silent."}</small></div><button type="button" className="tryout-button" aria-label="Add soundtrack" onClick={() => audioFiles.current?.click()}>{audioFile ? "Change" : "Add"}</button>{audioFile && <button type="button" className="tryout-icon" aria-label="Remove soundtrack" onClick={() => { setSoundtrack(null); setAudioFile(null); setAudioUrl(""); setOutput(null); }}><X size={15} /></button>}</div>
            <details className="tryout-details"><summary>How this edit is arranged</summary><p className="tryout-note">{moments.some(moment => moment.ai) ? "On-device models identify visual subjects and scenes. They guide framing and visual flow. Suggested highlights also balance dates, clarity, variety and similar photographs." : "Quick framing uses image clarity, dates and visual similarity. AI scene and subject analysis did not finish for these files."}</p>{analysisWarnings.map(value => <p key={value} className="tryout-note">{value}</p>)}<p className="tryout-note">{plan?.datedCount || 0} chosen moments have dates. Undated files keep their import order in Date order. Target length adjusts to your chosen moments.</p><button type="button" className="tryout-button" onClick={() => chooseHighlights(true)}>Restore suggested highlights</button></details>
          </>}
          {panel === "text" && <>
            <label className="tryout-field"><span>Opening title · optional</span><textarea aria-label="Recap title" rows={2} maxLength={100} placeholder="A title in your own words" value={settings.title} onChange={event => update({ title: event.target.value })} /></label>
            {selectedMoment ? <><label className="tryout-field"><span>This moment's caption</span><textarea aria-label="Moment caption" rows={3} maxLength={180} placeholder="Add a caption" value={selectedMoment.caption} onChange={event => { const caption = event.target.value; setMoments(values => values.map(moment => moment.item.id === selected ? { ...moment, caption } : moment)); setOutput(null); }} /></label><label className="tryout-field"><span>Moment date</span><input type="date" aria-label="Moment date" value={selectedMoment.descriptor.capturedAt?.slice(0, 10) || ""} onChange={event => { const date = event.target.value; setMoments(values => values.map(moment => moment.item.id === selected ? { ...moment, descriptor: { ...moment.descriptor, capturedAt: date ? `${date}T12:00:00.000Z` : undefined, dateSource: date ? "manual" : undefined } } : moment)); setOutput(null); }} /></label></> : <p className="tryout-note">Select a moment to add its caption or change its date.</p>}
          </>}
          {panel === "crop" && selectedMoment && selectedCrop && <MediaControls selected={{ ...selectedMoment.item, ...selectedCrop }} settings={{ ...initialSettings, autoFrame: true }} autoFrameControl={false} update={() => undefined} updateItem={changes => updateCrop(selected, { ...selectedCrop, ...changes })} onMove={direction => { const index = moments.findIndex(moment => moment.item.id === selected); const target = index + direction; if (target < 0 || target >= moments.length) return; const next = [...moments]; [next[index], next[target]] = [next[target], next[index]]; setMoments(next); update({ order: "manual" }); }} onRemove={() => { include(selected, false); setPanel("moments"); }} first={moments[0]?.item.id === selected} last={moments[moments.length - 1]?.item.id === selected} />}
          {panel === "export" && <>
            <p className="recap-export-size">{size.width} × {size.height}<small>{plan ? clockLabel(plan.duration) : ""} · {audioFile ? "Your soundtrack" : "Silent video"}</small></p>
            <label className="tryout-field"><span>Quality</span><select aria-label="Recap export quality" value={settings.resolution} onChange={event => update({ resolution: event.target.value as RecapSettings["resolution"] })}><option value="hd">1080p · 1080 × 1920</option><option value="4k">4K · 2160 × 3840</option></select></label>
            <button type="button" className="tryout-primary" disabled={!plan} onClick={() => void createExport()}><ArrowDownToLine size={16} />Create video</button>
            <button type="button" className="tryout-button" disabled={!plan} onClick={() => void createExport(true)}>Save this frame as cover</button>
            <p className="tryout-note">Files download to your device. Source detail determines the final image detail. Use Share after export to open your device's share sheet.</p>
          </>}
        </fieldset></div>
      </aside>}
    </div>
    {panel && !inspector && moments.length > 0 && <div className="tryout-tray recap-tray">
      <div className="tryout-tray-inner"><div className="tryout-tray-header"><span className="tryout-tray-title">{panelNames[panel]}</span><span className="tryout-spacer" />{panel === "moments" && <><button type="button" className="tryout-small-button" disabled={locked || !selectedMoment || !chosen.has(selected)} onClick={() => setPanel("crop")}><Crop size={13} />Frame</button><button type="button" className="tryout-small-button" disabled={locked} onClick={() => files.current?.click()}><Plus size={14} />Add</button></>}<button type="button" className="tryout-small-button" onClick={() => setPanel(null)} aria-label="Hide recap tray"><X size={14} /></button></div>
      {panel === "moments" ? <div className="tryout-strip" aria-label="Recap moments">{moments.map((moment, index) => <div key={moment.item.id} className="recap-moment" data-chosen={chosen.has(moment.item.id)} data-selected={selected === moment.item.id}><button type="button" className="recap-moment-preview" aria-label={`Preview moment ${index + 1}`} disabled={locked} onClick={() => selectMoment(moment.item.id)}><img src={moment.thumbnailUrl} alt="" loading="lazy" /><span>{index + 1}{moment.item.kind === "video" && <Film size={11} />}</span></button><button type="button" className="recap-moment-include" aria-label={`${chosen.has(moment.item.id) ? "Exclude" : "Include"} moment ${index + 1}`} aria-pressed={chosen.has(moment.item.id)} disabled={locked} onClick={() => include(moment.item.id, !chosen.has(moment.item.id))}>{chosen.has(moment.item.id) ? <Check size={15} /> : <Plus size={15} />}</button></div>)}</div> : <div className="tryout-strip recap-style-strip" aria-label="Recap styles">{RECAP_STYLES.map(style => <button type="button" key={style.id} className="recap-style" disabled={locked} aria-label={`Use ${style.name} recap`} aria-pressed={settings.style === style.id} onClick={() => update({ style: style.id as RecapSettings["style"] })}>{plan && <RecapStylePreview plan={plan} moments={moments} style={style.id} />}<span>{style.name}</span></button>)}</div>}
      </div>
    </div>}
    <nav className="tryout-toolbar" aria-label="Recap tools">{tabs.map(tab => <button type="button" key={tab.id} className="tryout-tool" aria-pressed={panel === tab.id} disabled={locked || !moments.length} onClick={() => { setPlaying(false); setPanel(value => value === tab.id ? null : tab.id); }}><tab.icon size={21} /><span>{tab.label}</span></button>)}<button type="button" className="tryout-tool" disabled={locked} onClick={() => files.current?.click()}><Plus size={21} /><span>Add</span></button></nav>
    {notice && <div role="status" className="tryout-notice"><span>{notice}</span><button type="button" aria-label="Dismiss recap message" className="tryout-icon" onClick={() => setNotice("")}><X size={14} /></button></div>}
    {locked && <div role="status" className="tryout-progress"><div><Loader2 size={16} className="animate-spin" /><span>{stage}{busy && !stage.includes("soundtrack") ? ` · ${progress}%` : ""}</span><button type="button" className="tryout-small-button" onClick={() => { controller.current?.abort(); stopRecapClassifier(); stopSubjectEngine(); }}>Cancel</button></div><progress max={100} value={progress} aria-label={processing ? "Recap analysis progress" : "Recap export progress"} />{processing && !moments.length && <small>First use loads the on-device models.</small>}</div>}
    {output && !locked && <div className="recap-ready" role="status"><CheckCircle2 size={17} /><span>Video ready</span><button type="button" className="tryout-small-button" onClick={() => setShowOutput(true)}>Preview</button><a href={output.url} download={output.file.name} className="tryout-small-button">Download</a><button type="button" className="recap-share" onClick={() => void share()}><Share2 size={15} />Share video</button><button type="button" className="tryout-icon" aria-label="Dismiss recap download" onClick={() => setOutput(null)}><X size={14} /></button></div>}
    {showOutput && output && <div className="recap-output" role="dialog" aria-modal="true" aria-label="Exported recap"><button type="button" className="tryout-icon" aria-label="Close exported recap" onClick={() => setShowOutput(false)}><X size={20} /></button><video src={output.url} playsInline controls autoPlay /></div>}
  </main>;
}
