export const RECAP_SCHEMA = "tryout.recap.v1";
export const RECAP_ENGINE = "tryout.recap.canvas.v2";
export const RECAP_STYLES = [
  { id: "archive", name: "The Archive", description: "Kinetic photo walls, split screens and full-bleed cinema." },
  { id: "nocturne", name: "After Hours", description: "Film windows, shifting triptychs and soft light reveals." },
  { id: "postcards", name: "Postcards", description: "Layered prints, floating photo stacks and warm paper." },
];

/** @typedef {{id:string,kind:'image'|'video',width:number,height:number,duration?:number,capturedAt?:string,dateSource?:string,quality?:number,hash?:string,color?:number[],focusX?:number,focusY?:number,personCoverage?:number,labels?:string[],category?:string,selected?:boolean,caption?:string}} RecapAsset */
/** @typedef {{year:number,style?:string,targetLength?:number,order?:string,title?:string}} RecapOptions */
const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v));
const number = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;

export function recapCategory(labels = [], personCoverage = 0) {
  if (personCoverage > .07) return "People";
  const text = labels.join(" ").toLowerCase();
  if (/beach|seashore|mountain|valley|forest|lakeside|volcano|cliff|coral|garden|rapeseed|daisy|rose|flower|alp|promontory|geyser/.test(text)) return "Outside";
  if (/coffee|espresso|pizza|plate|soup|bread|bakery|restaurant|ice cream|chocolate|strawberry|orange|lemon|fruit|wine|dining|cup|food/.test(text)) return "At the table";
  if (/retriever|terrier|spaniel|dog|cat|kitten|bird|horse|fox|tiger|lion|panda|rabbit|monkey|butterfly|penguin|elephant|zebra|macaw/.test(text)) return "Animals";
  if (/palace|church|monastery|castle|mosque|bridge|building|street|airliner|train|boat|car|bus|harbor|library|bookshop|theater|fountain/.test(text)) return "Places";
  return "Everyday";
}

export function hashDistance(a, b) {
  if (!/^[0-9a-f]{16}$/i.test(a || "") || !/^[0-9a-f]{16}$/i.test(b || "")) return 64;
  let count = 0;
  for (let i = 0; i < 16; i++) { let v = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (v) { count++; v &= v - 1; } }
  return count;
}
const dateValue = asset => asset.capturedAt ? Date.parse(asset.capturedAt) : NaN;
const monthKey = asset => Number.isFinite(dateValue(asset)) ? new Date(dateValue(asset)).toISOString().slice(0, 7) : "undated";
const rank = asset => number(asset.quality, .5) * .65 + clamp(Math.log2(Math.max(1, asset.width * asset.height / 100000)) / 7) * .2 + (asset.kind === "video" ? .1 : 0) + Math.min(.05, number(asset.personCoverage) * .2);
function duplicate(a, b) {
  return a.kind === "image" && b.kind === "image" && hashDistance(a.hash, b.hash) <= 5 && Math.abs(a.width / a.height - b.width / b.height) < .15 && a.color?.length === 3 && b.color?.length === 3 && a.color.reduce((sum, value, i) => sum + Math.abs(value - b.color[i]), 0) < 54;
}

/** Plans a reproducible edit from measured metadata. Neural inference runs in
 * the renderer adapter; selection, dates and pacing remain inspectable rules.
 * @param {RecapAsset[]} input @param {RecapOptions} options */
export function planRecap(input, options) {
  if (!Array.isArray(input) || !input.length) throw new Error("Choose at least one photo or video.");
  if (!options || !Number.isInteger(options.year) || options.year < 1900 || options.year > 2200) throw new Error("Choose a valid recap year.");
  const style = options.style || "archive", targetLength = options.targetLength ?? 30, order = options.order || "date";
  if (!RECAP_STYLES.some(s => s.id === style) || ![15, 30, 60].includes(targetLength) || !["date", "flow", "manual"].includes(order)) throw new Error("Invalid recap settings.");
  if (typeof options.title !== "undefined" && (typeof options.title !== "string" || options.title.length > 100)) throw new Error("Keep the title within 100 characters.");
  const seen = new Set();
  const assets = input.map((asset, index) => {
    if (!asset || typeof asset.id !== "string" || !/^[\w-]{1,96}$/.test(asset.id) || seen.has(asset.id) || !["image", "video"].includes(asset.kind) || !Number.isFinite(asset.width) || !Number.isFinite(asset.height) || asset.width < 1 || asset.height < 1 || asset.width > 100000 || asset.height > 100000) throw new Error("Provide unique media IDs and valid dimensions.");
    seen.add(asset.id);
    for (const key of ["quality", "personCoverage", "focusX", "focusY"]) if (asset[key] !== undefined && (!Number.isFinite(asset[key]) || asset[key] < 0 || asset[key] > 1)) throw new Error("Analysis values must be between 0 and 1.");
    if (asset.capturedAt && (!Number.isFinite(dateValue(asset)) || new Date(dateValue(asset)).getUTCFullYear() < 1900 || new Date(dateValue(asset)).getUTCFullYear() > 2200)) throw new Error("Use a valid capture date.");
    if (asset.duration !== undefined && (!Number.isFinite(asset.duration) || asset.duration < 0)) throw new Error("Use a valid video duration.");
    if (asset.labels !== undefined && (!Array.isArray(asset.labels) || asset.labels.length > 20 || asset.labels.some(label => typeof label !== "string" || label.length > 200))) throw new Error("Use a short array of scene labels.");
    if (asset.category !== undefined && (typeof asset.category !== "string" || asset.category.length > 80)) throw new Error("Use a valid category.");
    if (asset.selected !== undefined && typeof asset.selected !== "boolean") throw new Error("Selection overrides must be true or false.");
    if (asset.hash !== undefined && (typeof asset.hash !== "string" || !/^[0-9a-f]{16}$/i.test(asset.hash))) throw new Error("Use a 64-bit hexadecimal perceptual hash.");
    if (asset.color !== undefined && (!Array.isArray(asset.color) || asset.color.length !== 3 || asset.color.some(value => !Number.isFinite(value) || value < 0 || value > 255))) throw new Error("Use a valid RGB color summary.");
    return { ...asset, category: asset.category || recapCategory(asset.labels, asset.personCoverage), index };
  });
  const excluded = [];
  const candidates = [];
  for (const asset of [...assets].sort((a, b) => rank(b) - rank(a) || a.index - b.index)) {
    if (asset.selected === false) { excluded.push({ id: asset.id, reason: "Hidden by you" }); continue; }
    const similar = candidates.find(other => duplicate(asset, other));
    if (similar && asset.selected !== true) { excluded.push({ id: asset.id, reason: "Similar photograph", similarTo: similar.id }); continue; }
    candidates.push(asset);
  }
  if (!candidates.length) throw new Error("Keep at least one moment in your recap.");
  const slots = Math.max(1, Math.floor((targetLength - 3) / 1.6));
  const chosen = candidates.filter(asset => asset.selected === true);
  const counts = new Map();
  const months = new Set(chosen.map(monthKey));
  chosen.forEach(a => counts.set(a.category, (counts.get(a.category) || 0) + 1));
  while (chosen.length < Math.min(slots, candidates.length)) {
    const remaining = candidates.filter(a => !chosen.includes(a));
    remaining.sort((a, b) => {
      const score = item => rank(item) + (!months.has(monthKey(item)) ? .35 : 0) + (!(counts.get(item.category) || 0) ? .18 : 0) - (counts.get(item.category) || 0) * .035;
      return score(b) - score(a) || a.index - b.index;
    });
    const item = remaining[0]; chosen.push(item); months.add(monthKey(item)); counts.set(item.category, (counts.get(item.category) || 0) + 1);
  }
  for (const asset of candidates) if (!chosen.includes(asset)) excluded.push({ id: asset.id, reason: "Outside selected highlights" });
  if (order === "date") chosen.sort((a, b) => (Number.isFinite(dateValue(a)) ? dateValue(a) : Infinity) - (Number.isFinite(dateValue(b)) ? dateValue(b) : Infinity) || a.index - b.index);
  else if (order === "manual") chosen.sort((a, b) => a.index - b.index);
  else {
    chosen.sort((a, b) => rank(b) - rank(a) || a.index - b.index);
    for (let i = 1; i < chosen.length - 1; i++) if (chosen[i].category === chosen[i - 1].category) {
      const alternate = chosen.findIndex((asset, index) => index > i && asset.category !== chosen[i - 1].category);
      if (alternate > i) [chosen[i], chosen[alternate]] = [chosen[alternate], chosen[i]];
    }
  }
  const intro = 1.8, outro = 1.8;
  const duration = Math.round(Math.max(Math.min(targetLength, Math.max(6, chosen.length * 2.15 + intro + outro)), chosen.length * .65 + intro + outro) * 1000) / 1000;
  const groups = [];
  const rhythm = [1, 3, 2, 4, 1, 3, 2];
  for (let i = 0; i < chosen.length;) {
    const count = chosen[i].kind === "video" ? 1 : rhythm[groups.length % rhythm.length];
    const items = [chosen[i++]];
    while (items.length < count && i < chosen.length && chosen[i].kind !== "video") items.push(chosen[i++]);
    const layout = items.length === 4 ? "mosaic" : items.length === 3 ? (groups.length < 4 ? "triptych" : "stack") : items.length === 2 ? (groups.length < 4 ? "duet" : "split") : items[0].width / items[0].height > 1.25 ? "panorama" : "hero";
    groups.push({ items, layout, weight: items.length === 4 ? 1.9 : items.length === 3 ? 1.65 : items.length === 2 ? 1.4 : items[0].kind === "video" ? 1.35 : 1 });
  }
  const weight = groups.reduce((sum, group) => sum + group.weight, 0);
  let time = intro;
  const scenes = [{ id: "opening", kind: "opening", layout: "opening", assetIds: chosen.slice(0, 6).map(a => a.id), start: 0, duration: intro, month: "", transition: "zoom", transitionDuration: .55 }];
  groups.forEach((group, i) => {
    const length = (duration - intro - outro) * group.weight / weight;
    scenes.push({ id: `moment-${i}`, kind: group.items.length > 2 ? "montage" : group.items.length === 2 ? "pair" : "moment", layout: group.layout, assetIds: group.items.map(a => a.id), start: time, duration: length, month: monthKey(group.items[0]) === "undated" ? "" : monthKey(group.items[0]), transition: ["push", "reveal", "zoom", "dissolve"][i % 4], transitionDuration: Math.min(.72, length * .24) });
    time += length;
  });
  scenes.push({ id: "closing", kind: "closing", layout: "closing", assetIds: chosen.slice(-6).map(a => a.id), start: duration - outro, duration: outro, month: "", transition: "dissolve", transitionDuration: 0 });
  return { schema: RECAP_SCHEMA, engine: RECAP_ENGINE, year: options.year, style, title: options.title || "", order, targetLength, duration, fps: 24, width: 1080, height: 1920, assetIds: chosen.map(a => a.id), scenes, excluded, datedCount: chosen.filter(a => a.capturedAt).length, categories: [...new Set(chosen.map(a => a.category))] };
}

export function recapSceneAt(plan, time) {
  const stamp = clamp(number(time), 0, Math.max(0, plan.duration - .00001));
  let index = 0;
  for (let i = 1; i < plan.scenes.length; i++) if (plan.scenes[i].start <= stamp + .000001) index = i;
  const scene = plan.scenes[index];
  return { scene, index, progress: clamp((stamp - scene.start) / scene.duration), time: stamp };
}

export function isRecapContentScene(scene) { return Boolean(scene && ["moment", "pair", "montage"].includes(scene.kind)); }
export function recapLeadIn(plan, index) { const previous = plan.scenes[index - 1]; return previous ? previous.transitionDuration ?? previous.duration * .1 : 0; }
export function recapSceneElapsed(plan, index, time) { return Math.max(0, time - plan.scenes[index].start + recapLeadIn(plan, index)); }
export function recapVisualProgress(plan, index, time) { return clamp(recapSceneElapsed(plan, index, time) / (plan.scenes[index].duration + recapLeadIn(plan, index))); }
