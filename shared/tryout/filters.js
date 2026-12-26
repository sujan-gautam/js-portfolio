export const FILTER_SCHEMA = "tryout.filter.v1";
export const FILTER_ENGINE = "tryout.optics.v1";

const number = (label, min, max, value, step = 1) => ({ label, min, max, value, step, kind: "number" });
const color = (label, value) => ({ label, value, kind: "color" });
const select = (label, options, value) => ({ label, options, value, kind: "select" });

/** Portable effect definitions shared by the editor and planning API. */
export const FILTER_EFFECTS = Object.freeze({
  tone: { name: "Tone & color", params: { exposure: number("Exposure · stops", -1.5, 1.5, 0, 0.05), contrast: number("Contrast", -40, 50, 0), shadows: number("Shadows", -50, 50, 0), highlights: number("Highlights", -50, 30, 0), warmth: number("Temperature", -40, 40, 0), tint: number("Tint", -30, 30, 0), saturation: number("Saturation", -100, 50, 0), fade: number("Black lift", 0, 30, 0) } },
  grade: { name: "Color grade", params: { look: select("Palette", ["porcelain", "umber", "juniper", "bluehour", "rose", "carbon"], "porcelain"), amount: number("Mix", 0, 100, 65) } },
  bloom: { name: "Highlight bloom", params: { amount: number("Glow", 0, 100, 45), threshold: number("Highlight threshold", 35, 98, 72), radius: number("Diffusion", 2, 60, 24), color: color("Glow color", "#ffe7c2"), tint: number("Color blend", 0, 100, 15) } },
  halation: { name: "Film halation", params: { amount: number("Red halo", 0, 100, 50), threshold: number("Highlight threshold", 45, 98, 78), radius: number("Spread", 2, 35, 12), color: color("Halo color", "#ff6339") } },
  diffusion: { name: "Soft diffusion", params: { amount: number("Softness", 0, 75, 28), radius: number("Diffusion", 2, 40, 13) } },
  darkbloom: { name: "Dark bloom", params: { amount: number("Shadow bloom", 0, 80, 30), threshold: number("Shadow threshold", 10, 65, 35), radius: number("Spread", 2, 45, 15), color: color("Shadow color", "#17212c") } },
  streak: { name: "Anamorphic streak", params: { amount: number("Light streak", 0, 100, 50), threshold: number("Highlight threshold", 45, 98, 76), length: number("Length", 10, 100, 58), angle: number("Angle", -90, 90, 0), color: color("Streak color", "#9cbcff") } },
  chromatic: { name: "Spectral edges", params: { amount: number("Channel separation", 0, 100, 35), spread: number("Spread", 1, 18, 4), angle: number("Angle", -180, 180, 0), radial: number("Edge bias", 0, 100, 65) } },
  gradientmap: { name: "Gradient map", params: { amount: number("Map mix", 0, 100, 65), shadows: color("Shadows", "#16283e"), midtones: color("Midtones", "#a18092"), highlights: color("Highlights", "#fff0d5") } },
  colorfield: { name: "Four-color light", params: { amount: number("Light mix", 0, 80, 30), topLeft: color("Top left", "#ffb695"), topRight: color("Top right", "#b5a0ef"), bottomLeft: color("Bottom left", "#82d5c5"), bottomRight: color("Bottom right", "#b2bde9"), mode: select("Blend", ["soft-light", "screen", "overlay"], "soft-light") } },
  grain: { name: "Film grain", params: { amount: number("Grain", 0, 50, 15), size: number("Grain size", 1, 4, 1, 0.25) } },
  vignette: { name: "Lens vignette", params: { amount: number("Darkening", 0, 70, 25), roundness: number("Roundness", 20, 100, 65) } },
  glints: { name: "Highlight glints", params: { amount: number("Sparkle", 0, 100, 50), threshold: number("Highlight threshold", 60, 99, 86), size: number("Ray size", 8, 70, 30), count: number("Maximum lights", 1, 16, 7), angle: number("Angle", -90, 90, 20) } },
  channels: { name: "Channel remap", params: { amount: number("Mix", 0, 100, 80), red: select("Red from", ["red", "green", "blue", "luma"], "green"), green: select("Green from", ["red", "green", "blue", "luma"], "red"), blue: select("Blue from", ["red", "green", "blue", "luma"], "blue") } },
});

const effect = (type, params) => ({ type, params });
export const FILTER_PRESETS = Object.freeze([
  { id: "pearl", name: "Pearl Mist", group: "Soft", description: "Soft highlight bloom with a gentle diffused finish.", effects: [effect("tone", { highlights: -18, shadows: 12, saturation: -8 }), effect("diffusion", { amount: 28, radius: 16 }), effect("bloom", { amount: 48, threshold: 67, radius: 30, tint: 12 })] },
  { id: "halation", name: "Amber Film", group: "Film", description: "Amber color, warm highlight halos and fine grain.", effects: [effect("grade", { look: "umber", amount: 65 }), effect("halation", { amount: 82, threshold: 70, radius: 16 }), effect("grain", { amount: 16 })] },
  { id: "silver", name: "Silver Screen", group: "Film", description: "Silver monochrome with soft light and textured blacks.", effects: [effect("grade", { look: "carbon", amount: 100 }), effect("diffusion", { amount: 18, radius: 9 }), effect("darkbloom", { amount: 23, threshold: 35, color: "#181a1e" }), effect("grain", { amount: 20 })] },
  { id: "noir", name: "Noir Glass", group: "Night", description: "Deep ink shadows and light that stays luminous.", effects: [effect("tone", { exposure: -0.2, contrast: 15, saturation: -28 }), effect("darkbloom", { amount: 62, threshold: 46, radius: 22 }), effect("bloom", { amount: 28, threshold: 82, radius: 12, tint: 0 }), effect("vignette", { amount: 28 })] },
  { id: "prism", name: "Night Prism", group: "Night", description: "Blue light streaks and separated spectral edges.", effects: [effect("grade", { look: "bluehour", amount: 72 }), effect("chromatic", { amount: 75, spread: 6 }), effect("streak", { amount: 65, threshold: 70, length: 80 }), effect("bloom", { amount: 25, threshold: 78, color: "#b8baff", tint: 65 })] },
  { id: "chrome", name: "Soft Chrome", group: "Soft", description: "Cool silver midtones with pale, creamy highlights.", effects: [effect("gradientmap", { amount: 62, shadows: "#142439", midtones: "#929ead", highlights: "#fff3d8" }), effect("bloom", { amount: 32, threshold: 72, radius: 15, tint: 0 }), effect("grain", { amount: 8 })] },
  { id: "citrus", name: "Citrus Slide", group: "Film", description: "Olive greens, golden light and warm film edges.", effects: [effect("grade", { look: "juniper", amount: 65 }), effect("tone", { warmth: 11, highlights: -12, saturation: 9 }), effect("halation", { amount: 55, threshold: 74, radius: 10, color: "#ffb14a" }), effect("vignette", { amount: 12 })] },
  { id: "velvet", name: "Rose Velvet", group: "Soft", description: "Dusty rose tones with soft edges and tinted shadows.", effects: [effect("gradientmap", { amount: 56, shadows: "#263044", midtones: "#b67f91", highlights: "#fff1df" }), effect("diffusion", { amount: 25, radius: 15 }), effect("darkbloom", { amount: 20, color: "#483144" })] },
  { id: "cyanotype", name: "Cyanotype", group: "Color", description: "A blue pigment print with warm paper whites.", effects: [effect("gradientmap", { amount: 100, shadows: "#041b3b", midtones: "#1c86a5", highlights: "#f5eedc" }), effect("grain", { amount: 15 }), effect("vignette", { amount: 16 })] },
  { id: "infrared", name: "Infrared Dusk", group: "Experimental", description: "Remapped channels for unexpected foliage and skies.", effects: [effect("channels", { amount: 85, red: "green", green: "blue", blue: "red" }), effect("gradientmap", { amount: 34, shadows: "#2e2447", midtones: "#c38bb5", highlights: "#ffe8c9" }), effect("bloom", { amount: 20, threshold: 80 })] },
  { id: "flash", name: "Crystal Flash", group: "Light", description: "Small star glints drawn from the image’s brightest details.", effects: [effect("tone", { exposure: 0.1, highlights: -15, shadows: 8 }), effect("glints", { amount: 80, threshold: 80, size: 32, count: 9 }), effect("halation", { amount: 24, radius: 6 }), effect("grain", { amount: 9 })] },
  { id: "aurora", name: "Aurora Wash", group: "Color", description: "Four softly blended colors over a luminous image.", effects: [effect("colorfield", { amount: 48 }), effect("diffusion", { amount: 18, radius: 12 }), effect("bloom", { amount: 25, threshold: 74, radius: 18, tint: 0 })] },
  { id: "anamorphic", name: "Blue Anamorphic", group: "Night", description: "Horizontal highlight streaks with a cool cinematic cast.", effects: [effect("tone", { warmth: -14, contrast: 10, shadows: -8 }), effect("streak", { amount: 95, threshold: 64, length: 95, color: "#8aafff" }), effect("bloom", { amount: 30, threshold: 79, radius: 12, color: "#aabfff", tint: 70 }), effect("vignette", { amount: 24 })] },
  { id: "print", name: "Dusty Print", group: "Film", description: "Lifted black tones and a quiet, tactile print texture.", effects: [effect("grade", { look: "porcelain", amount: 70 }), effect("tone", { fade: 17, shadows: 9, saturation: -15 }), effect("grain", { amount: 29, size: 1.5 }), effect("darkbloom", { amount: 14, radius: 8, color: "#4d3f32" })] },
]);

/** @typedef {{id: string, type: string, enabled: boolean, params: Record<string, number|string>}} FilterEffect */
/** @typedef {{schema: string, engine: string, presetId: string, strength: number, effects: FilterEffect[]}} FilterConfig */

/** @returns {FilterEffect} */
export function createEffect(type, params = {}, id = type) {
  if (!Object.prototype.hasOwnProperty.call(FILTER_EFFECTS, type)) throw new Error("Unknown filter effect.");
  if (!params || typeof params !== "object" || Array.isArray(params)) throw new Error("Effect settings must be an object.");
  const definition = FILTER_EFFECTS[type];
  if (!definition) throw new Error("Unknown filter effect.");
  const normalized = {};
  for (const [key, control] of Object.entries(definition.params)) {
    const value = params[key] ?? control.value;
    if (control.kind === "number") {
      if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${control.label} must be a number.`);
      normalized[key] = Math.max(control.min, Math.min(control.max, value));
    } else if (control.kind === "color") {
      if (typeof value !== "string" || !/^#[\da-f]{6}$/i.test(value)) throw new Error(`${control.label} must be a six-digit color.`);
      normalized[key] = value.toLowerCase();
    } else {
      if (!control.options.includes(value)) throw new Error(`Choose a valid ${control.label.toLowerCase()}.`);
      normalized[key] = value;
    }
  }
  return { id, type, enabled: true, params: normalized };
}

/** @returns {FilterConfig} */
export function createFilter(presetId = "original") {
  const preset = FILTER_PRESETS.find(item => item.id === presetId);
  if (!preset && presetId !== "original") throw new Error("Unknown filter preset.");
  return { schema: FILTER_SCHEMA, engine: FILTER_ENGINE, presetId, strength: 100, effects: (preset?.effects || []).map((effect, index) => createEffect(effect.type, effect.params, `${effect.type}-${index}`)) };
}

/** Validates portable presets without evaluating expressions or loading assets.
 * @returns {FilterConfig} */
export function normalizeFilter(input) {
  if (!input || input.schema !== FILTER_SCHEMA || input.engine !== FILTER_ENGINE) throw new Error("Choose a Tryout filter preset (.json).");
  if (!Array.isArray(input.effects) || input.effects.length > 16) throw new Error("A filter can contain up to 16 effects.");
  if (typeof input.strength !== "number" || !Number.isFinite(input.strength)) throw new Error("Filter strength must be a number.");
  const ids = new Set();
  const effects = input.effects.map((effect, index) => {
    if (!effect || typeof effect !== "object" || typeof effect.enabled !== "boolean") throw new Error("This preset contains an invalid effect.");
    let id = typeof effect.id === "string" && /^[\w-]{1,80}$/.test(effect.id) ? effect.id : `effect-${index}`;
    let suffix = 0;
    while (ids.has(id)) id = `effect-${index}-${suffix++}`;
    ids.add(id);
    return { ...createEffect(effect.type, effect.params, id), enabled: effect.enabled };
  });
  return { schema: FILTER_SCHEMA, engine: FILTER_ENGINE, presetId: FILTER_PRESETS.some(preset => preset.id === input.presetId) ? input.presetId : effects.length ? "custom" : "original", strength: Math.max(0, Math.min(100, input.strength)), effects };
}
