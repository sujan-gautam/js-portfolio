import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Download, RotateCcw, SlidersHorizontal, Trash2, Upload } from "lucide-react";
import { FILTER_EFFECTS, FILTER_PRESETS, createEffect, createFilter, normalizeFilter } from "../../../shared/tryout/filters.js";
import { applyFilterPixels, type FilterConfig, type FilterEffect } from "@/lib/tryout/filters";
import type { Source } from "@/lib/tryout/renderer";
import { Field, Range } from "./EditorControls";

type Control = { kind: string; label: string; min?: number; max?: number; step?: number; options?: string[]; value: number | string };
const definitions = FILTER_EFFECTS as Record<string, { name: string; params: Record<string, Control> }>;
const presets = [{ id: "original", name: "Natural", group: "All" }, ...FILTER_PRESETS];

function Preview({ source, presetId }: { source?: Source; presetId: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!source || source.disposed || !canvas.current) return;
    let timer: ReturnType<typeof setTimeout>;
    const paint = () => { timer = setTimeout(() => {
      if (!canvas.current || source.disposed) return;
      const ctx = canvas.current.getContext("2d", { willReadFrequently: true })!, size = 112, scale = Math.max(size / source.width, size / source.height);
      ctx.clearRect(0, 0, size, size); ctx.drawImage(source.node, (size - source.width * scale) / 2, (size - source.height * scale) / 2, source.width * scale, source.height * scale);
      const pixels = ctx.getImageData(0, 0, size, size); applyFilterPixels(pixels.data, size, size, createFilter(presetId)); ctx.putImageData(pixels, 0, 0);
    }, 16); };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); paint(); } });
    if (observer) observer.observe(canvas.current); else paint();
    return () => { observer?.disconnect(); clearTimeout(timer); };
  }, [source, presetId]);
  return <canvas ref={canvas} width={112} height={112} aria-hidden="true" />;
}

export function FilterTray({ source, value, onChange, onAdjust }: { source?: Source; value: FilterConfig; onChange: (value: FilterConfig, replaceColor?: boolean) => void; onAdjust: () => void }) {
  const [group, setGroup] = useState("All");
  const groups = ["All", ...new Set<string>(FILTER_PRESETS.map(preset => String(preset.group)))];
  const name = presets.find(preset => preset.id === value.presetId)?.name || "Custom filter";
  return <div className="tryout-tray-inner">
    <div className="tryout-tray-header"><span className="tryout-tray-title">{name}</span><span className="tryout-spacer" /><label className="tryout-category"><select aria-label="Filter category" value={group} onChange={event => setGroup(event.target.value)}>{groups.map(category => <option key={category} value={category}>{category}</option>)}</select><ChevronDown size={11} /></label><button type="button" className="tryout-small-button" onClick={onAdjust} aria-label="Adjust filter"><SlidersHorizontal size={13} />Adjust</button></div>
    <div className="tryout-strip" aria-label="Filter presets">{presets.filter(preset => group === "All" || preset.group === group || preset.id === "original").map(preset => <button type="button" className="tryout-preset" key={preset.id} title={preset.name} aria-label={`Apply ${preset.name} filter`} aria-pressed={value.presetId === preset.id} onClick={event => { onChange(createFilter(preset.id), true); event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); }}><span className="tryout-preset-visual"><Preview source={source} presetId={preset.id} /></span><span>{preset.name}</span></button>)}</div>
    <label className="tryout-filter-strength"><span>Mix</span><input aria-label="Filter strength" type="range" min={0} max={100} value={value.strength} onChange={event => onChange({ ...value, strength: Number(event.target.value) })} /><span>{value.strength}%</span></label>
  </div>;
}

export default function FilterPanel({ value, onChange, onSave }: { value: FilterConfig; onChange: (value: FilterConfig, replaceColor?: boolean) => void; onSave: () => void }) {
  const [notice, setNotice] = useState("");
  const files = useRef<HTMLInputElement>(null);
  const edit = (effects: FilterEffect[]) => onChange({ ...value, presetId: "custom", effects });
  const update = (id: string, params: Record<string, number | string>) => edit(value.effects.map(effect => effect.id === id ? { ...effect, params: { ...effect.params, ...params } } : effect));
  const move = (index: number, direction: number) => {
    const effects = [...value.effects], target = index + direction;
    if (target < 0 || target >= effects.length) return;
    [effects[index], effects[target]] = [effects[target], effects[index]]; edit(effects);
  };
  const load = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 65536) throw new Error("Choose a filter preset smaller than 64 KB.");
      onChange(normalizeFilter(JSON.parse(await file.text())), true); setNotice("Preset loaded.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Couldn’t read this preset."); }
  };
  return <div className="tryout-controls" aria-label="Filter effects">
    <Range label="Filter strength" value={value.strength} suffix="%" onChange={strength => onChange({ ...value, strength })} />
    {value.effects.length === 0 && <p className="tryout-note">Choose a preset or add an effect below.</p>}
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{value.effects.map((effect, index) => <details key={effect.id} className="tryout-effect" style={{ opacity: effect.enabled ? 1 : .55 }}>
      <summary><input type="checkbox" aria-label={`Enable ${definitions[effect.type].name}`} checked={effect.enabled} onClick={event => event.stopPropagation()} onChange={event => edit(value.effects.map(item => item.id === effect.id ? { ...item, enabled: event.target.checked } : item))} /><span>{definitions[effect.type].name}</span><ChevronDown size={13} /></summary>
      <div className="tryout-controls">{Object.entries(definitions[effect.type].params).map(([key, control]) => control.kind === "number" ? <Range key={key} label={`${definitions[effect.type].name} · ${control.label}`} min={control.min} max={control.max} step={control.step} value={Number(effect.params[key])} onChange={number => update(effect.id, { [key]: number })} /> : control.kind === "color" ? <label key={key} className="tryout-color-field">{control.label}<span className="tryout-color-swatch" style={{ background: effect.params[key] }}><input aria-label={`${definitions[effect.type].name} ${control.label}`} type="color" value={effect.params[key]} onChange={event => update(effect.id, { [key]: event.target.value })} /></span></label> : <Field key={key} label={control.label}><select aria-label={`${definitions[effect.type].name} ${control.label}`} value={effect.params[key]} onChange={event => update(effect.id, { [key]: event.target.value })}>{control.options?.map(option => <option key={option} value={option}>{option}</option>)}</select></Field>)}
        <div className="tryout-effect-actions">{[-1, 1].map(direction => <button type="button" key={direction} aria-label={`Move ${definitions[effect.type].name} ${direction === -1 ? "up" : "down"}`} disabled={direction === -1 ? index === 0 : index === value.effects.length - 1} onClick={() => move(index, direction)} className="tryout-button">{direction === -1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />}</button>)}<button type="button" aria-label={`Remove ${definitions[effect.type].name}`} className="tryout-button" onClick={() => edit(value.effects.filter(item => item.id !== effect.id))}><Trash2 size={13} /></button></div>
      </div>
    </details>)}</div>
    <Field label="Add effect"><select aria-label="Add filter effect" value="" disabled={value.effects.length >= 16} onChange={event => { if (event.target.value) edit([...value.effects, createEffect(event.target.value, {}, crypto.randomUUID())]); }}><option value="">Choose an effect…</option>{Object.entries(definitions).map(([id, definition]) => <option key={id} value={id}>{definition.name}</option>)}</select></Field>
    <details className="tryout-details"><summary>Save & load presets</summary><div className="tryout-controls"><div className="tryout-row"><button type="button" className="tryout-button" onClick={onSave}><Download size={13} />Save preset</button><button type="button" className="tryout-button" onClick={() => files.current?.click()}><Upload size={13} />Load preset</button></div><button type="button" className="tryout-button" aria-label="Reset filter" onClick={() => onChange(createFilter(), true)}><RotateCcw size={13} />Reset to Natural</button></div></details>
    <input ref={files} aria-label="Load Tryout filter preset" type="file" accept="application/json,.json" className="sr-only" onChange={event => { void load(event.target.files?.[0]); event.target.value = ""; }} />
    {notice && <p role="status" className="tryout-note">{notice}</p>}
  </div>;
}
