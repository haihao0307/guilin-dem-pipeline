import { mix, mx_noise_float, uniform } from 'three/tsl';
import { normalizeWaterFilm } from '../water-film.mjs';

export function applyRockWaterFilm(material, film, point, baseColor, baseRoughness) {
  const water = film.amount(point,'rockFilm');
  material.colorNode = mix(baseColor,baseColor.mul(.81),water);
  material.roughnessNode = baseRoughness;
  // Three's clearcoat has a fixed dielectric F0 of .04. Reduce its strength
  // for water's lower reflectance without changing the underlying mineral.
  material.clearcoatNode = water.mul(.54);
  material.clearcoatRoughnessNode = film.filmRoughness.add(baseRoughness.mul(.048)).clamp(.062,.76);
}

export function createWaterFilmNodes() {
  let values = normalizeWaterFilm();
  const nodes = Object.fromEntries(Object.entries(values).map(([key,value]) => [key,uniform(value)]));
  return {
    filmRoughness:nodes.filmRoughness,
    getWaterFilm:() => ({ ...values }),
    setWaterFilm(patch) {
      values = normalizeWaterFilm({ ...values,...patch });
      for (const [key,value] of Object.entries(values)) nodes[key].value = value;
      return { ...values };
    },
    amount(point, layer) {
      const frequency = nodes.filmScale.mul(9);
      const broad = mx_noise_float(point.mul(frequency)).mul(.5).add(.5);
      const detail = mx_noise_float(point.mul(frequency.mul(3.3)).add(7.9)).mul(.5).add(.5);
      const pool = mix(broad,detail,.34);
      const patches = pool.smoothstep(nodes.filmBreakup.mul(.17).add(.22),nodes.filmBreakup.mul(.20).add(.60)).mul(.84).add(.16);
      return nodes[layer].mul(mix(1,patches,nodes.filmBreakup));
    },
  };
}
