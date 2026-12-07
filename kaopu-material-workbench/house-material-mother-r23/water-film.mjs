export const WATER_FILM_PARAMETERS = Object.freeze({
  rockFilm: Object.freeze({ label:'岩面水膜', min:0, max:1, step:.01, initial:0 }),
  leafFilm: Object.freeze({ label:'苔叶水膜', min:0, max:1, step:.01, initial:0 }),
  filmRoughness: Object.freeze({ label:'水膜粗糙度', min:.035, max:.66, step:.005, initial:.24 }),
  filmBreakup: Object.freeze({ label:'水膜断续', min:0, max:1, step:.01, initial:.55 }),
  filmScale: Object.freeze({ label:'水膜斑纹尺度', min:.1, max:2, step:.01, initial:.50 }),
});

export const WATER_FILM_PARAMS = Object.freeze(Object.fromEntries(
  Object.entries(WATER_FILM_PARAMETERS).map(([key,{initial}]) => [key,initial]),
));

export function normalizeWaterFilm(values = {}) {
  return Object.fromEntries(Object.entries(WATER_FILM_PARAMETERS).map(([key,{min,max,initial}]) => {
    const value = values[key];
    return [key,Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : initial];
  }));
}

export function waterFilmUniforms(values = {}) {
  const {rockFilm,leafFilm,filmRoughness,filmBreakup,filmScale} = normalizeWaterFilm(values);
  return {
    uKaopuRockFilm:rockFilm, uKaopuLeafFilm:leafFilm, uKaopuFilmRoughness:filmRoughness,
    uKaopuFilmBreakup:filmBreakup, uKaopuFilmScale:filmScale,
  };
}
