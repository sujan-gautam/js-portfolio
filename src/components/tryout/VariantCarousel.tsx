import { useEffect, useRef, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { drawPage, type Source } from "@/lib/tryout/renderer";
import { formats, pageSize, type Settings } from "@/lib/tryout/model";

export type Recipe = { schema: string; engine: string; presetId: string; name: string; description: string; collection?: string; settings: Partial<Settings>; assetIds: string[]; analysis: Record<string, string>; score: number };
function Variant({ recipe, sources, settings, ready, revision }: { recipe: Recipe; sources: Source[]; settings: Settings; ready: boolean; revision: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const format = formats[recipe.settings.format || settings.format];
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout>;
    const paint = () => { timer = setTimeout(() => {
      if (!canvas.current || sources.some(source => source.disposed)) return;
      const applied = { ...settings, ...recipe.settings };
      const format = formats[applied.format];
      canvas.current.width = 216; canvas.current.height = Math.round(216 * format.height / format.width);
      drawPage(canvas.current, sources.slice(0, pageSize(applied.layout, applied.composition)), applied);
    }, 160); };
    // Only paint visible cards; expanding the catalog should not stall phones.
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); paint(); }
    });
    if (observer && canvas.current) observer.observe(canvas.current); else paint();
    return () => { observer?.disconnect(); clearTimeout(timer); };
  }, [recipe, sources, settings, ready, revision]);
  return <canvas ref={canvas} width={216} height={Math.round(216 * format.height / format.width)} aria-label={`${recipe.name} generated preview`} role="img" className="block w-full bg-neutral-900" />;
}

export default function VariantCarousel({ recipes, sources, settings, active, onApply, ready, onAdjust, onSuggest, revision }: { recipes: Recipe[]; sources: Source[]; settings: Settings; active: string; ready: boolean; onApply: (recipe: Recipe) => void; onAdjust: () => void; onSuggest: () => void; revision: string }) {
  const [collection, setCollection] = useState("All");
  const groups = ["All", ...new Set(recipes.map(recipe => recipe.collection || "Other"))];
  const visible = collection === "All" ? recipes : recipes.filter(recipe => recipe.collection === collection);
  return <div className="tryout-tray-inner" aria-label="Layout collections">
    <div className="tryout-tray-header"><span className="tryout-tray-title">Layouts</span><span className="tryout-spacer" /><label className="tryout-category"><select aria-label="Layout category" value={collection} onChange={event => setCollection(event.target.value)}>{groups.map(group => <option key={group} value={group}>{group}</option>)}</select><ChevronDown size={11} /></label><button type="button" className="tryout-small-button" onClick={onSuggest}>Suggest</button><button type="button" className="tryout-small-button" aria-label="Adjust layout" onClick={onAdjust}><SlidersHorizontal size={13} />Adjust</button></div>
    <div className="tryout-strip" aria-label="Layout presets">{visible.map(recipe => <button type="button" className="tryout-layout-card" key={recipe.presetId} title={recipe.description} aria-label={`Use ${recipe.name}`} aria-pressed={active === recipe.presetId} onClick={event => { onApply(recipe); event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); }}><span className="tryout-layout-visual"><Variant recipe={recipe} sources={sources} settings={settings} ready={ready} revision={revision} /></span><span>{recipe.name}</span></button>)}</div>
  </div>;
}
