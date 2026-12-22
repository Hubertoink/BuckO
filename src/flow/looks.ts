export const looks = [
  { id: "silver", name: "Silber", colors: ["#131a23","#495b70","#839ab0","#b1acd2","#f7f6f4"] },
  { id: "tidal", name: "Tiefsee", colors: ["#010c24","#01385f","#0c587a","#435692","#98b1c2"] },
  { id: "rouge", name: "Karmin", colors: ["#060107","#520000","#951143","#c45e8b","#e66023"] },
  { id: "opal", name: "Opal", colors: ["#0b3836","#277465","#a6cbbc","#dce4a6","#fff9e6"] },
  { id: "flare", name: "Sonnenwind", colors: ["#47112f","#cc352d","#ff8051","#f7b49b","#fff2ac"] },
  { id: "iris", name: "Iris", colors: ["#100927","#4228ac","#6e75ed","#dda6ea","#f8efdc"] },
] as const;

// Numeric IDs are shared with finish.glsl. Persist names in settings files.
export const grainModes = [
  { value: "soft-light", label: "Weiches Licht", id: 1 },
  { value: "multiply", label: "Multiplizieren", id: 2 },
  { value: "rgb", label: "RGB-abhängig", id: 3 },
  { value: "additive", label: "Additiv", id: 0 },
] as const;
export const defaultGrainMode = grainModes[0];

export const controls = {
  blur: ["Gaußscher Blur", 36, 0, 100],
  grain: ["Körnung", 28, 0, 100],
  response: ["Farbreaktion", 100, 0, 100],
  size: ["Korngröße", 1, 0.5, 6, "px", 0.1],
  flecks: ["Sprenkel", 21, 0, 100],
  scale: ["Größe", 100, 30, 250],
  bend: ["Verformung", 44, 0, 120],
  angle: ["Drehung", 0, -180, 180, "°"],
  x: ["Horizontal", 0, -100, 100],
  y: ["Vertikal", 0, -100, 100],
  motion: ["Bewegung", 38, 0, 100],
  contrast: ["Kontrast", 100, 20, 200],
  saturation: ["Sättigung", 100, 0, 200],
  opacity: ["Deckkraft", 100, 0, 100],
  seed: ["Variante", 0, 0, 999, ""],
} as const;

export type Property = keyof typeof controls;
export type Values = Readonly<Record<string, unknown>>;
export function lookIndex(values: Values) {
  return Math.max(0, looks.findIndex(item => item.id === values["flow.look"]));
}
export function readSettings(values: Values) {
  const index = lookIndex(values);
  const look = looks[index];
  const settings = {} as Record<Property, number>;
  for (const key of Object.keys(controls) as Property[]) {
    const [,fallback,min,max] = controls[key];
    const raw = Number(values["flow." + key] ?? fallback);
    settings[key] = Number.isFinite(raw) ? Math.min(max, Math.max(min,raw)) : fallback;
  }
  const palette = look.colors.flatMap((color, i) => {
    const hex = String(values[look.id + ".color" + i] ?? color);
    const n = parseInt((/^#[a-f0-9]{6}$/i.test(hex) ? hex : color).slice(1),16);
    return [(n >> 16)/255, ((n >> 8) & 255)/255, (n & 255)/255];
  });
  const blend = grainModes.find(mode => mode.value === values["flow.blend"]) ?? defaultGrainMode;
  return { ...settings, index, palette, blend: blend.id };
}
export type Settings = ReturnType<typeof readSettings>;
