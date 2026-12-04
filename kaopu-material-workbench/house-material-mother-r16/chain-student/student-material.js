export const TENSION_MATERIAL_FIELDS = Object.freeze({
  rust: Object.freeze({ label: "氧化覆盖", minimum: 0, maximum: 1, initial: 0.18 }),
  relief: Object.freeze({ label: "表面起伏", minimum: 0, maximum: 2, initial: 0.65 }),
  steelRoughness: Object.freeze({ label: "裸钢粗糙度", minimum: 0.14, maximum: 0.76, initial: 0.38 }),
  rustTone: Object.freeze({ label: "锈色暖度", minimum: 0, maximum: 1, initial: 0.5 }),
  mountAge: Object.freeze({ label: "螺栓与座板氧化差", minimum: -0.25, maximum: 0.5, initial: 0 }),
});

export const defaultTensionMaterial = () =>
  Object.fromEntries(Object.entries(TENSION_MATERIAL_FIELDS).map(([key, field]) => [key, field.initial]));

export function readTensionMaterial(settings) {
  return Object.fromEntries(Object.keys(TENSION_MATERIAL_FIELDS).map((key) => [key, settings[key]]));
}

export function updateTensionMaterial(settings, patch) {
  if (patch && typeof patch === "object") {
    for (const [key, { minimum, maximum }] of Object.entries(TENSION_MATERIAL_FIELDS)) {
      const value = patch[key];
      if (Number.isFinite(value)) settings[key] = Math.min(maximum, Math.max(minimum, value));
    }
  }
  return readTensionMaterial(settings);
}
