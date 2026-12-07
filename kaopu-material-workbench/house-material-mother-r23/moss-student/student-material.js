export const MOSS_PARAMETERS = Object.freeze({
  mossWetness: Object.freeze({ label: '苔叶湿润', min: 0, max: 1, step: .01, default: .3 }),
  stoneWetness: Object.freeze({ label: '岩面湿润', min: 0, max: 1, step: .01, default: .3 }),
  pigmentGain: Object.freeze({ label: '苔叶色素', min: .55, max: 1.45, step: .01, default: 1 }),
  roughnessGain: Object.freeze({ label: '苔叶粗糙', min: .45, max: 1.45, step: .01, default: 1 }),
  coatGain: Object.freeze({ label: '水膜高光', min: 0, max: 2, step: .01, default: 1 }),
});

const NEUTRAL = Object.fromEntries(
  Object.entries(MOSS_PARAMETERS).map(([key, definition]) => [key, definition.default])
);

export function validateMossMaterial(patch) {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    throw new TypeError('Moss material settings must be an object.');
  }
  const result = {};
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(MOSS_PARAMETERS, key)) throw new RangeError('Unknown moss material control: ' + key);
    if (!Number.isFinite(value)) throw new TypeError('Invalid moss material value: ' + key);
    const { min, max } = MOSS_PARAMETERS[key];
    result[key] = Math.max(min, Math.min(max, value));
  }
  return result;
}

export function resolveMossMaterial(sourceWetness, overrides) {
  return { ...NEUTRAL, mossWetness: sourceWetness, stoneWetness: sourceWetness, ...overrides };
}

export function evaluateLeafOptics(profile) {
  const moisture = profile.mossWetness;
  const roughness = (.76 + (.38 - .76) * moisture) * profile.roughnessGain;
  return {
    reflectedPigment: (1 + (.67 - 1) * moisture) * profile.pigmentGain,
    transmittedPigment: profile.pigmentGain,
    roughness: Math.min(1, Math.max(.045, roughness)),
    waterFilm: .35 * moisture * profile.coatGain,
  };
}
