import { useEffect, useRef, type ReactNode } from "react";
import { ArrowDownToLine, ChevronLeft, ChevronRight, RotateCcw, Trash2 } from "lucide-react";
import { applyLook, type Source } from "@/lib/tryout/renderer";
import { portraitTreatment } from "@/lib/tryout/lighting";
import { layouts, looks, scenes, pageSize, type Settings, type MediaItem } from "@/lib/tryout/model";

export type UpdateSettings = (settings: Partial<Settings>) => void;
export function Range({ label, value, min = 0, max = 100, step = 1, suffix = "", onChange }: { label: string; value: number; min?: number; max?: number; step?: number; suffix?: string; onChange: (value: number) => void }) {
  return <label className="tryout-range"><span><span>{label}</span><span aria-hidden="true" className="tryout-range-value">{Math.round(value * 100) / 100}{suffix}</span></span><input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={event => onChange(Number(event.target.value))} /></label>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="tryout-field"><span>{label}</span>{children}</label>; }
export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="tryout-check"><span>{label}</span><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /></label>; }

export function LayoutControls({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  return <div className="tryout-controls">
    <div className="tryout-grid">{layouts.map(layout => <button type="button" key={layout.id} className="tryout-button" aria-pressed={settings.composition === "clean" && settings.layout === layout.id} onClick={() => update({ layout: layout.id, composition: "clean" })}>{layout.label}</button>)}</div>
    {settings.composition === "clean" && <Range label="Spacing" max={60} value={settings.spacing} onChange={spacing => update({ spacing })} />}
    <Field label="Background"><div className="tryout-swatches">{["#f2eee7", "#ffffff", "#171717", "#c9c9b9", "#d7b4a3", "#a9bac5"].map(color => <button type="button" key={color} aria-label={`Background ${color}`} aria-pressed={settings.background === color} style={{ background: color }} onClick={() => update({ background: color })} />)}<span className="tryout-color-swatch" style={{ background: settings.background }}><input aria-label="Custom background" type="color" value={settings.background} onChange={event => update({ background: event.target.value })} /></span></div></Field>
    <p className="tryout-note">Up to {pageSize(settings.layout, settings.composition)} files per page. Extra files continue on the next page.</p>
  </div>;
}

export function MediaControls({ selected, settings, update, updateItem, onMove, onRemove, first, last, autoFrameControl = true }: { selected?: MediaItem; settings: Settings; update: UpdateSettings; updateItem: (changes: Partial<MediaItem>) => void; onMove: (direction: number) => void; onRemove: () => void; first: boolean; last: boolean; autoFrameControl?: boolean }) {
  if (!selected) return null;
  return <div className="tryout-controls">
    <div className="tryout-row"><p className="tryout-note" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selected.file.name}</p><button type="button" aria-label="Reset crop" className="tryout-icon" style={{ flex: "none" }} onClick={() => updateItem({ zoom: 1, x: 50, y: 50, fit: "cover" })}><RotateCcw size={15} /></button></div>
    <div className="tryout-row">{(["cover", "contain"] as const).map(fit => <button type="button" key={fit} className="tryout-button" aria-pressed={selected.fit === fit} onClick={() => updateItem({ fit, zoom: 1 })}>{fit === "cover" ? "Fill frame" : "Fit image"}</button>)}</div>
    <p className="tryout-note">Drag the photo to position it. Pinch or scroll to zoom.</p>
    <div className="tryout-row">{[["Top", 0], ["Center", 50], ["Bottom", 100]].map(([label, y]) => <button type="button" key={label} className="tryout-button" aria-label={`Show ${String(label).toLowerCase()} of photo`} aria-pressed={selected.y === y} onClick={() => updateItem({ y: Number(y) })}>{label}</button>)}</div>
    <Range label="Zoom" min={100} max={500} suffix="%" value={Math.round(selected.zoom * 100)} onChange={zoom => updateItem({ zoom: zoom / 100 })} />
    <details className="tryout-details"><summary>Fine position</summary><div className="tryout-controls"><Range label="Horizontal position" value={selected.x} onChange={x => updateItem({ x })} /><Range label="Vertical position" value={selected.y} onChange={y => updateItem({ y })} />{autoFrameControl && <CheckField label={selected.manualCrop ? "Auto frame other photos" : "Auto frame"} checked={settings.autoFrame} onChange={autoFrame => update({ autoFrame })} />}</div></details>
    <div className="tryout-row"><button type="button" aria-label="Move selected media earlier" className="tryout-button" disabled={first} onClick={() => onMove(-1)}><ChevronLeft size={14} />Earlier</button><button type="button" aria-label="Move selected media later" className="tryout-button" disabled={last} onClick={() => onMove(1)}>Later<ChevronRight size={14} /></button><button type="button" aria-label="Remove selected media" className="tryout-button" onClick={onRemove}><Trash2 size={14} /></button></div>
  </div>;
}

export function TextControls({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  return <div className="tryout-controls">
    <Field label="Heading"><textarea aria-label="Heading" spellCheck maxLength={180} placeholder="Write something…" rows={2} value={settings.text} onChange={event => update({ text: event.target.value })} /></Field>
    <div className="tryout-row">{(["modern", "serif", "hand"] as const).map((font, index) => <button type="button" key={font} aria-label={["Modern", "Serif", "Handwritten"][index]} aria-pressed={settings.textFont === font} className="tryout-button" style={{ fontFamily: index === 1 ? "Georgia, serif" : index === 2 ? "Caveat, cursive" : "Inter, sans-serif", fontSize: index === 2 ? 19 : 13 }} onClick={() => update({ textFont: font })}>{["Modern", "Serif", "Hand"][index]}</button>)}</div>
    <Field label={settings.composition === "cafenotes" ? "Photo labels · one per line" : "Caption"}><textarea aria-label={settings.composition === "cafenotes" ? "Photo labels" : "Caption"} spellCheck maxLength={240} placeholder="Add a caption" rows={2} value={settings.subtitle} onChange={event => update({ subtitle: event.target.value })} /></Field>
    <details className="tryout-details"><summary>Typography</summary><div className="tryout-controls">
      <Field label="Heading style"><select aria-label="Heading style" value={settings.textStyle} onChange={event => update({ textStyle: event.target.value as Settings["textStyle"] })}><option value="plain">Straight</option><option value="mixed">Bold + handwritten</option><option value="arc">Curved</option><option value="note">Paper note</option></select></Field>
      <Range label="Heading size" min={24} max={140} value={settings.textSize} onChange={textSize => update({ textSize })} />
      <label className="tryout-color-field">Text color<span className="tryout-color-swatch" style={{ background: settings.textColor }}><input aria-label="Text color" type="color" value={settings.textColor} onChange={event => update({ textColor: event.target.value })} /></span></label>
      <Field label="Position"><div className="tryout-row">{(["top", "center", "bottom"] as const).map(position => <button type="button" key={position} className="tryout-button" aria-pressed={settings.textPosition === position} onClick={() => update({ textPosition: position })}>{position[0].toUpperCase() + position.slice(1)}</button>)}</div></Field>
      <Field label="Alignment"><div className="tryout-row">{(["left", "center", "right"] as const).map(textAlign => <button type="button" key={textAlign} className="tryout-button" aria-label={`Align ${textAlign}`} aria-pressed={settings.textAlign === textAlign} onClick={() => update({ textAlign })}>{textAlign[0].toUpperCase() + textAlign.slice(1)}</button>)}</div></Field>
      <CheckField label="Text backdrop" checked={settings.textBackdrop} onChange={textBackdrop => update({ textBackdrop })} />
      {settings.textStyle === "arc" && <p className="tryout-note">Short headings curve. Longer headings wrap to stay readable.</p>}
    </div></details>
  </div>;
}

function LookPreview({ source, look, intensity }: { source?: Source; look: Settings["look"]; intensity: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!source || source.disposed || !canvas.current) return;
    const ctx = canvas.current.getContext("2d", { willReadFrequently: true })!, scale = Math.max(144 / source.width, 180 / source.height);
    ctx.drawImage(source.node, (144 - source.width * scale) / 2, (180 - source.height * scale) / 2, source.width * scale, source.height * scale); applyLook(ctx, { look, intensity });
  }, [source, look, intensity]);
  return <canvas ref={canvas} width={144} height={180} aria-hidden="true" />;
}
function ScenePreview({ source, scene, settings, revision }: { source?: Source; scene: Settings["scene"]; settings: Settings; revision: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!source || source.disposed || !canvas.current) return;
    const ctx = canvas.current.getContext("2d")!; ctx.clearRect(0, 0, 144, 180);
    const image = portraitTreatment({ ...source, treatment: undefined }, scene, settings.sceneStrength, settings.lightPosition, 180);
    const scale = Math.max(144 / source.width, 180 / source.height);
    ctx.drawImage(image, (144 - source.width * scale) / 2, (180 - source.height * scale) / 2, source.width * scale, source.height * scale);
  }, [source, scene, settings.sceneStrength, settings.lightPosition, revision]);
  return <canvas ref={canvas} width={144} height={180} aria-hidden="true" />;
}

export function LightControls({ settings, update, source, revision }: { settings: Settings; update: UpdateSettings; source?: Source; revision: number }) {
  return <div className="tryout-controls">
    <div className="tryout-grid">{([['off', 'Original'], ['softbox', 'Soft light'], ['dawn', 'Daybreak'], ['mist', 'Mist'], ['nocturne', 'After dark']] as const).map(([light, label]) => <button key={light} type="button" className="tryout-button" aria-pressed={settings.light === light} onClick={() => update({ light })}>{label}</button>)}</div>
    {settings.light !== "off" && <Range label="Scene light strength" suffix="%" value={settings.lightStrength} onChange={lightStrength => update({ lightStrength })} />}
    <Field label="Gradient light"><select aria-label="Gradient light" value={settings.gradient} onChange={event => update({ gradient: event.target.value as Settings["gradient"], glowStrength: settings.glowStrength || 35 })}><option value="none">None</option><option value="amber">Amber</option><option value="peach">Peach + lilac</option><option value="aurora">Aurora</option><option value="blue">Blue hour</option></select></Field>
    {settings.gradient !== "none" && <Range label="Glow strength" suffix="%" value={settings.glowStrength} onChange={glowStrength => update({ glowStrength })} />}
    <Range label="Detail" value={settings.enhance} onChange={enhance => update({ enhance })} />
    <details className="tryout-details"><summary>Portrait effects</summary><div className="tryout-controls">
      <div className="tryout-mini-previews">{scenes.map(scene => <button type="button" key={scene.id} aria-label={`${scene.label} portrait effect`} aria-pressed={settings.scene === scene.id} onClick={() => update({ scene: scene.id })}><span style={{ background: `linear-gradient(135deg,${scene.colors})` }}><ScenePreview source={source} scene={scene.id} settings={settings} revision={revision} /></span><span>{scene.label}</span></button>)}</div>
      {settings.scene !== "none" && <><Range label="Effect strength" suffix="%" value={settings.sceneStrength} onChange={sceneStrength => update({ sceneStrength })} /><Range label={settings.scene === "paper" ? "Shadow offset" : "Light position"} value={settings.lightPosition} onChange={lightPosition => update({ lightPosition })} /></>}
      <p className="tryout-note">Portrait effects use detected people. Other scenes keep their photo.</p>
    </div></details>
    <details className="tryout-details"><summary>Color finish</summary><div className="tryout-controls">
      <div className="tryout-mini-previews">{looks.map(look => <button key={look.id} type="button" aria-label={`${look.label} color finish`} aria-pressed={settings.look === look.id} onClick={() => update({ look: look.id })}><span><LookPreview source={source} look={look.id} intensity={settings.intensity} /></span><span>{look.label}</span></button>)}</div>
      <Range label="Color intensity" suffix="%" value={settings.intensity} onChange={intensity => update({ intensity })} />
      <CheckField label="Film grain" checked={settings.grain} onChange={grain => update({ grain })} />
      <CheckField label="Vignette" checked={settings.vignette} onChange={vignette => update({ vignette })} />
    </div></details>
  </div>;
}

export function ExportControls({ settings, update, pages, scope, setScope, video, recorder, size, ready, exportPage, collectionCount, exportCollection, saveRecipe }: { settings: Settings; update: UpdateSettings; pages: number; scope: "page" | "all"; setScope: (scope: "page" | "all") => void; video: boolean; recorder: string | null; size: { width: number; height: number }; ready: boolean; exportPage: (still?: boolean) => void; collectionCount: number; exportCollection: () => void; saveRecipe: () => void }) {
  return <div className="tryout-controls">
    <p style={{ fontSize: 15, color: "#eeeef2", fontWeight: 500 }}>{size.width} × {size.height}<span className="tryout-note" style={{ marginLeft: 10 }}>{video ? "Video" : "PNG"}</span></p>
    <Field label="Resolution"><select aria-label="Export resolution" value={settings.resolution} onChange={event => update({ resolution: event.target.value as Settings["resolution"] })}><option value="standard">Standard</option><option value="large">Large · 3840px long edge</option></select></Field>
    {pages > 1 && <Field label="Pages"><select aria-label="Download pages" value={scope} onChange={event => setScope(event.target.value as "page" | "all")}><option value="page">Current page</option><option value="all">All {pages} pages · ZIP</option></select></Field>}
    {video && <><Field label="Video length"><select aria-label="Video length" value={settings.duration} onChange={event => update({ duration: Number(event.target.value) })}>{[6, 10, 15].map(seconds => <option key={seconds} value={seconds}>{seconds} seconds</option>)}</select></Field><CheckField label="Keep the first clip’s audio" checked={settings.audio} onChange={audio => update({ audio })} /></>}
    <button type="button" className="tryout-primary" disabled={!ready || (video && !recorder)} onClick={() => exportPage()}><ArrowDownToLine size={16} />{video ? "Download video" : "Download image"}</button>
    {video && <button type="button" className="tryout-button" disabled={!ready} onClick={() => exportPage(true)}>Save current frame as PNG</button>}
    <p className="tryout-note">{video && !recorder ? "Video export isn’t available in this browser. You can save a still image." : "Files download to your device. Image detail depends on your originals."}</p>
    {collectionCount > 0 && <details className="tryout-details"><summary>Collection & recipe</summary><div className="tryout-controls"><button type="button" className="tryout-button" disabled={!ready} onClick={exportCollection}>Download {collectionCount} layouts · ZIP</button><button type="button" className="tryout-button" onClick={saveRecipe}>Save recipe</button><p className="tryout-note">The collection includes every page in the selection.</p></div></details>}
  </div>;
}
