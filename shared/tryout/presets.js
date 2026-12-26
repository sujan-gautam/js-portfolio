export const RECIPE_VERSION = "tryout.recipe.v1";
export const ENGINE_VERSION = "tryout.canvas.v1";
export const PRESETS = Object.freeze([
  { id: "daybreak", collection: "Minimal", name: "Daybreak", description: "Open light, layered distance, a full-frame composition.", composition: "clean", light: "dawn", background: "#ece6d9", look: "porcelain", intensity: 25 },
  { id: "fieldnotes", collection: "Paper", cutout: true, name: "Field Notes", description: "Torn paper, a film strip and a warm editorial palette.", composition: "journal", light: "softbox", background: "#cec6b6", look: "umber", intensity: 35 },
  { id: "bloom", collection: "Floral", name: "Bloom", description: "Floating white frames with original floral details.", composition: "botanical", light: "mist", background: "#ced6c5", look: "juniper", intensity: 22 },
  { id: "postcards", collection: "Prints", name: "Postcards", description: "Scalloped photo prints over a soft, full-bleed scene.", composition: "postcards", light: "dawn", background: "#c8b4a4", look: "rose", intensity: 20 },
  { id: "afterhours", collection: "Night", name: "After Hours", description: "Deep scene light, an orbital line and offset instant prints.", composition: "orbit", light: "nocturne", background: "#101b1d", look: "bluehour", intensity: 30 },
  { id: "panorama", collection: "Paper", name: "Panorama", description: "A layered panorama with torn edges and restrained light.", composition: "panorama", light: "mist", background: "#e4e0d6", look: "original", intensity: 0 },
  { id: "rosereel", collection: "Film", name: "Rose Reel", description: "A rose-and-espresso paper split, tilted film strip and round portrait window.", composition: "rosereel", light: "dawn", background: "#b9877f", look: "rose", intensity: 28 },
  { id: "cutandframe", collection: "Prints", cutout: true, name: "Cut & Frame", description: "A color cutout and crisp photo prints against a monochrome backdrop.", composition: "cutframe", light: "softbox", background: "#252823", look: "original", intensity: 0 },
  { id: "linenalbum", collection: "Paper", name: "Linen Album", description: "Warm linen, a generous main print and small taped memories.", composition: "linen", light: "softbox", background: "#ded6c4", look: "umber", intensity: 18 },
  { id: "midnightprints", collection: "Night", name: "Midnight Prints", description: "Overlapping instant prints on navy paper with fine gold flourishes.", composition: "midnight", light: "nocturne", background: "#17232c", look: "bluehour", intensity: 22 },
  { id: "vellum", collection: "Minimal", name: "Vellum", description: "Translucent paper, fine white borders and small circular details.", composition: "vellum", light: "softbox", background: "#e8e5dd", look: "porcelain", intensity: 20 },
  { id: "gallerywall", collection: "Prints", name: "Gallery Wall", description: "Walnut frames, warm paper mats and an asymmetric hanging arrangement.", composition: "gallery", light: "dawn", background: "#e2dbce", look: "umber", intensity: 20 },
  { id: "papertrail", collection: "Paper", name: "Paper Trail", description: "Ragged photo layers, coffee-toned paper and a small headphone illustration.", composition: "papertrail", light: "softbox", background: "#302721", look: "umber", intensity: 25 },
  { id: "pressedpetals", collection: "Floral", name: "Pressed Petals", description: "Two large prints, round insets and hand-drawn lily details.", composition: "petals", light: "mist", background: "#e5e5d8", look: "juniper", intensity: 18 },

  { id: "heartarchive", collection: "Stories", name: "Heart Archive", description: "A photo-built heart on deep charcoal, with room for fourteen moments.", composition: "heart", slots: 14, light: "softbox", background: "#090a0b", look: "original", intensity: 0, textFont: "hand", textColor: "#fff9ed" },
  { id: "citysnaps", collection: "Stories", cutout: true, name: "City Snaps", description: "Four full-bleed scenes, a central cutout and a curved handwritten heading.", composition: "citysnaps", light: "softbox", background: "#c9c1b2", look: "porcelain", intensity: 15, textFont: "hand", textStyle: "arc", textPosition: "center" },
  { id: "autumncamera", collection: "Camera", name: "Autumn Camera", description: "An amber camera frame, maple leaves and warm afternoon light.", composition: "autumncamera", light: "dawn", background: "#453126", look: "umber", intensity: 26, gradient: "amber", glowStrength: 22, textFont: "serif", textPosition: "top" },
  { id: "silverframe", collection: "Camera", cutout: true, name: "Silver Frame", description: "Brushed-metal camera details with a main scene and smaller photo inserts.", composition: "silvercamera", light: "softbox", background: "#cad0ce", look: "original", intensity: 0, textFont: "hand", textPosition: "top" },
  { id: "windowdiary", collection: "Film", cutout: true, name: "Window Diary", description: "Floating window frames, a perforated film strip and fine white doodles.", composition: "windows", light: "mist", background: "#c7b2bb", look: "rose", intensity: 16, textFont: "hand" },
  { id: "deskletters", collection: "Paper", name: "Desk Letters", description: "Coffee-toned torn pages, a personal note and cream headphone details.", composition: "desk", light: "dawn", background: "#4b382b", look: "umber", intensity: 22, gradient: "amber", glowStrength: 15, textFont: "hand", textColor: "#35281f", textStyle: "note", textPosition: "center" },
  { id: "dayinframes", collection: "Editorial", name: "Day in Frames", description: "A large rounded photo, sticker-like inserts and bold, two-part typography.", composition: "editorial", light: "softbox", background: "#e7e2d6", look: "original", intensity: 0, textFont: "modern", textStyle: "mixed", textPosition: "top", textSize: 76 },
  { id: "cafenotes", collection: "Editorial", name: "Café Notes", description: "Cream borders, warm light and caption labels written by you.", composition: "cafenotes", light: "dawn", background: "#eee7d7", look: "umber", intensity: 16, textFont: "serif", textPosition: "top", textColor: "#43372a" },
  { id: "auroraglass", collection: "Light", name: "Aurora Glass", description: "Soft peach-to-lilac light with translucent layers and round photo windows.", composition: "aurora", light: "mist", background: "#aaaec1", look: "original", intensity: 0, gradient: "aurora", glowStrength: 38, textFont: "modern" },
  { id: "photobooth", collection: "Film", name: "Photo Booth", description: "Two perforated photo strips with space for eight different moments.", composition: "booth", slots: 8, light: "softbox", background: "#1b1b20", look: "carbon", intensity: 55, textFont: "hand", textPosition: "top" },

]);

export function usesSubjectCutout(composition) {
  return PRESETS.some(preset => preset.composition === composition && preset.cutout === true);
}

export function compositionCapacity(composition) {
  return PRESETS.find(preset => preset.composition === composition)?.slots || 4;
}

export function planVariants(assets, format = "story") {
  if (!Array.isArray(assets) || !assets.length) throw new Error("Choose at least one media file.");
  if (!["post", "story", "square"].includes(format)) throw new Error("Unknown canvas format.");
  const ids = new Set();
  for (const asset of assets) {
    if (!asset || typeof asset.id !== "string" || !asset.id || asset.id.length > 128 || ids.has(asset.id)) throw new Error("Media IDs must be unique strings of up to 128 characters.");
    if (!["image", "video"].includes(asset.kind)) throw new Error("Media kind must be image or video.");
    if (!Number.isFinite(asset.width) || !Number.isFinite(asset.height) || asset.width <= 0 || asset.height <= 0 || asset.width > 100000 || asset.height > 100000) throw new Error("Media dimensions are invalid.");
    if (asset.analysis?.luminance != null && (!Number.isFinite(asset.analysis.luminance) || asset.analysis.luminance < 0 || asset.analysis.luminance > 1)) throw new Error("Luminance must be between 0 and 1.");
    for (const field of ["personCoverage", "depthVariation"]) if (asset.analysis?.[field] != null && (!Number.isFinite(asset.analysis[field]) || asset.analysis[field] < 0 || asset.analysis[field] > 1)) throw new Error(`${field} must be between 0 and 1.`);
    ids.add(asset.id);
  }
  const averageLight = assets.reduce((sum, asset) => sum + (asset.analysis?.luminance ?? 0.5), 0) / assets.length;
  const landscape = assets.filter(asset => asset.width > asset.height).length / assets.length;
  const people = assets.reduce((sum, asset) => sum + (asset.analysis?.personCoverage ?? 0), 0) / assets.length;
  const depth = assets.reduce((sum, asset) => sum + (asset.analysis?.depthVariation ?? 0), 0) / assets.length;
  // Transparent, deterministic ranking. This planner is not a learned model.
  return PRESETS.map((preset, index) => {
    const score = (preset.id === "daybreak" ? 0.7 + (1 - averageLight) * 0.2 : preset.id === "panorama" ? 0.55 + landscape * 0.4 + depth * 0.08 : preset.id === "afterhours" ? 0.5 + (1 - averageLight) * 0.25 : preset.id === "fieldnotes" ? 0.75 + people * 0.4 : 0.6) - index * 0.001;
    return {
      schema: RECIPE_VERSION, engine: ENGINE_VERSION, presetId: preset.id,
      name: preset.name, description: preset.description, collection: preset.collection, score,
      assetIds: assets.map(asset => asset.id),
      settings: { format, layout: "grid", composition: preset.composition, light: preset.light, background: preset.background, look: preset.look, intensity: preset.intensity, scene: "none", lightStrength: 70, enhance: 35, autoFrame: true, spacing: preset.composition === "clean" ? 0 : 22, gradient: preset.gradient || "none", glowStrength: preset.glowStrength || 0, textFont: preset.textFont || "modern", textStyle: preset.textStyle || "plain", textColor: preset.textColor || "#fff9ee", textPosition: preset.textPosition || "bottom", textSize: preset.textSize || 56, textAlign: "center" },
      analysis: { depth: "depth-anything-v2-small/q8", portrait: "mediapipe-selfie-segmenter/v1", ranking: assets.some(asset => asset.analysis?.personCoverage != null) ? "model-features+rules/v1" : "rules/v1" },
    };
  }).sort((a, b) => b.score - a.score);
}
