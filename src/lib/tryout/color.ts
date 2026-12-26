import type { Look } from "./model";

type RGB = [number, number, number];
type Profile = {
  curve: number[];
  shadows: RGB;
  highlights: RGB;
  middle: RGB;
  saturation: number;
  greens: number;
  blues: number;
  skin: number;
};

// Seven luminance anchors form a soft toe and shoulder instead of clipping
// shadows and highlights with a single contrast multiplier.
const profiles: Record<Exclude<Look, "original">, Profile> = {
  porcelain: { curve: [9, 35, 71, 133, 193, 230, 250], shadows: [1, 2, 5], highlights: [5, 2, -5], middle: [3, 0, -1], saturation: 0.84, greens: 0.78, blues: 0.76, skin: 0.6 },
  umber: { curve: [6, 26, 59, 125, 192, 230, 249], shadows: [7, 2, -5], highlights: [9, 3, -10], middle: [4, 0, -4], saturation: 0.86, greens: 0.62, blues: 0.7, skin: 0.55 },
  juniper: { curve: [3, 22, 54, 122, 194, 233, 252], shadows: [-5, 5, 1], highlights: [7, 4, -6], middle: [-2, 2, 0], saturation: 0.91, greens: 0.79, blues: 0.83, skin: 0.7 },
  bluehour: { curve: [5, 24, 55, 124, 195, 232, 251], shadows: [-5, 0, 12], highlights: [9, 2, -4], middle: [1, -2, 3], saturation: 0.85, greens: 0.7, blues: 0.94, skin: 0.65 },
  rose: { curve: [7, 29, 64, 129, 190, 229, 249], shadows: [1, 4, -4], highlights: [7, -1, 1], middle: [6, -3, 2], saturation: 0.82, greens: 0.72, blues: 0.77, skin: 0.5 },
  carbon: { curve: [4, 20, 53, 125, 199, 237, 253], shadows: [1, 0, -1], highlights: [4, 3, 0], middle: [0, 0, 0], saturation: 0, greens: 1, blues: 1, skin: 0 },
};

const anchors = [0, 32, 64, 128, 192, 224, 255];
const curves = Object.fromEntries(Object.entries(profiles).map(([name, profile]) => [name,
  Float32Array.from({ length: 256 }, (_, value) => {
    const segment = Math.min(anchors.findIndex(anchor => anchor >= value), 6);
    if (!segment) return profile.curve[0];
    const t = (value - anchors[segment - 1]) / (anchors[segment] - anchors[segment - 1]);
    return profile.curve[segment - 1] + (profile.curve[segment] - profile.curve[segment - 1]) * t;
  }),
])) as Record<Exclude<Look, "original">, Float32Array>;

/** In-place grade. Alpha is preserved, and 0% strength is an exact bypass. */
function gradeDirect(data: Uint8ClampedArray, look: Look, intensity: number) {
  if (look === "original" || intensity <= 0) return;
  const profile = profiles[look];
  const curve = curves[look];
  const strength = Math.min(intensity, 100) / 100;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const luminance = r * 0.2126 + g * 0.7152 + b * 0.0722;
    const shadow = (1 - luminance / 255) ** 3;
    const highlight = (luminance / 255) ** 3;
    const middle = 1 - shadow - highlight;
    const green = Math.max(0, g - Math.max(r, b)) / 128;
    const blue = Math.max(0, b - Math.max(r, g)) / 128;
    // A gradual warm-color mask keeps portraits from inheriting strong shadow
    // casts without detecting, storing, or changing anyone's face geometry.
    const skin = Math.max(0, Math.min(1, (r - b) / 64)) * Math.max(0, 1 - Math.abs(r - g - 25) / 75) * profile.skin;
    const saturation = profile.saturation * (1 - green * (1 - profile.greens)) * (1 - blue * (1 - profile.blues));
    const grey = curve[Math.round(luminance)];
    for (let channel = 0; channel < 3; channel++) {
      const original = data[i + channel];
      const color = grey + (curve[original] - grey) * saturation;
      const tint = (profile.shadows[channel] * shadow + profile.highlights[channel] * highlight + profile.middle[channel] * middle) * (1 - skin);
      data[i + channel] = original + (color + tint - original) * strength;
    }
  }
}

// Cache a compact 33³ color cube per look. Tetrahedral interpolation keeps
// smooth gradients while avoiding expensive per-pixel grading math on video.
const cubes = new Map<Look, Uint8ClampedArray>();
function colorCube(look: Look) {
  let cube = cubes.get(look);
  if (cube) return cube;
  cube = new Uint8ClampedArray(33 * 33 * 33 * 4);
  let index = 0;
  for (let r = 0; r < 33; r++) for (let g = 0; g < 33; g++) for (let b = 0; b < 33; b++) {
    cube.set([r * 255 / 32, g * 255 / 32, b * 255 / 32, 255], index);
    index += 4;
  }
  gradeDirect(cube, look, 100);
  cubes.set(look, cube);
  return cube;
}

export function gradePixels(data: Uint8ClampedArray, look: Look, intensity: number) {
  if (look === "original" || intensity <= 0) return;
  const cube = colorCube(look);
  const strength = Math.min(intensity, 100) / 100;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] * 32 / 255, g = data[i + 1] * 32 / 255, b = data[i + 2] * 32 / 255;
    const ri = Math.min(r | 0, 31), gi = Math.min(g | 0, 31), bi = Math.min(b | 0, 31);
    const fr = r - ri, fg = g - gi, fb = b - bi;
    let first: number, second: number, high: number, mid: number, low: number;
    if (fr >= fg) {
      if (fg >= fb) { first = 4356; second = 132; high = fr; mid = fg; low = fb; }
      else if (fr >= fb) { first = 4356; second = 4; high = fr; mid = fb; low = fg; }
      else { first = 4; second = 4356; high = fb; mid = fr; low = fg; }
    } else {
      if (fr >= fb) { first = 132; second = 4356; high = fg; mid = fr; low = fb; }
      else if (fg >= fb) { first = 132; second = 4; high = fg; mid = fb; low = fr; }
      else { first = 4; second = 132; high = fb; mid = fg; low = fr; }
    }
    const p0 = (ri * 1089 + gi * 33 + bi) * 4;
    const p1 = p0 + first, p2 = p1 + second, p3 = p0 + 4492;
    for (let channel = 0; channel < 3; channel++) {
      const value = cube[p0 + channel] + high * (cube[p1 + channel] - cube[p0 + channel])
        + mid * (cube[p2 + channel] - cube[p1 + channel]) + low * (cube[p3 + channel] - cube[p2 + channel]);
      data[i + channel] += (value - data[i + channel]) * strength;
    }
  }
}

const videoCubes = new Map<Look, Uint8ClampedArray>();
/** A finer nearest-color cube keeps live grading cheap. Photo exports retain
 * tetrahedral interpolation. At typical strengths the difference is sub-LSB. */
export function gradeVideoPixels(data: Uint8ClampedArray, look: Look, intensity: number) {
  if (look === "original" || intensity <= 0) return;
  let cube = videoCubes.get(look);
  if (!cube) {
    cube = new Uint8ClampedArray(65 * 65 * 65 * 4);
    let index = 0;
    for (let r = 0; r < 65; r++) for (let g = 0; g < 65; g++) for (let b = 0; b < 65; b++) {
      cube[index] = r * 4; cube[index + 1] = g * 4; cube[index + 2] = b * 4; index += 4;
    }
    gradeDirect(cube, look, 100); videoCubes.set(look, cube);
  }
  const strength = Math.min(100, intensity) / 100;
  for (let i = 0; i < data.length; i += 4) {
    const p = (((data[i] + 2) >> 2) * 4225 + ((data[i + 1] + 2) >> 2) * 65 + ((data[i + 2] + 2) >> 2)) * 4;
    data[i] += (cube[p] - data[i]) * strength;
    data[i + 1] += (cube[p + 1] - data[i + 1]) * strength;
    data[i + 2] += (cube[p + 2] - data[i + 2]) * strength;
  }
}
