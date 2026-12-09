// Faithful ES-module port of SmartWorld (SamG-Coder/SmartCore, MIT License)
// Source: https://github.com/SamG-Coder/SmartCore/tree/main/src/SmartWorld
// Coordinate reference frame: X = East (m), Y = Elevation above sea level (m, sea = 0.0 m), Z = South (m).

const TAU = Math.PI * 2;

export const DEFAULT_SETTINGS = Object.freeze({
  continentSize: 7000,
  seaShare: 0.8,
  rangeSize: 2600,
  mountainHeight: 520,
  uplandHeight: 110,
  seaDepth: 45,
  valleySpacing: 300,
  streamFrom: 3,
  riverFull: 9,
  riverHalfWidth: 11,
  climateSize: 9000,
  colderPerMetre: 0.028,
});

// ---- Layer 0: Noise (src/SmartWorld/Generation/Noise.cs) ----

const DIR_X = new Float32Array(256);
const DIR_Y = new Float32Array(256);
for (let n = 0; n < 256; n++) {
  const turn = (n + 0.5) * TAU / 256;
  DIR_X[n] = Math.cos(turn);
  DIR_Y[n] = Math.sin(turn);
}

export function hash(x, y, seed) {
  let h = ((seed >>> 0) ^ Math.imul(x | 0, 0x9E3779B1) ^ Math.imul(y | 0, 0x85EBCA77)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2C1B3C6D) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  h = Math.imul(h, 0x297A2D39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h;
}

export function chance(x, y, seed) {
  return (hash(x, y, seed) >>> 8) * (1 / 16777216);
}

export function smooth(from, to, x) {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

const _slopeOut = new Float32Array(3);

export function noiseWithSlope(x, y, seed, out = _slopeOut) {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const ix = fx | 0;
  const iy = fy | 0;
  const u = x - fx;
  const v = y - fy;

  const ia = hash(ix, iy, seed) & 255;
  const ib = hash(ix + 1, iy, seed) & 255;
  const ic = hash(ix, iy + 1, seed) & 255;
  const id = hash(ix + 1, iy + 1, seed) & 255;

  const gax = DIR_X[ia], gay = DIR_Y[ia];
  const gbx = DIR_X[ib], gby = DIR_Y[ib];
  const gcx = DIR_X[ic], gcy = DIR_Y[ic];
  const gdx = DIR_X[id], gdy = DIR_Y[id];

  const va = gax * u + gay * v;
  const vb = gbx * (u - 1) + gby * v;
  const vc = gcx * u + gcy * (v - 1);
  const vd = gdx * (u - 1) + gdy * (v - 1);

  const su = u * u * u * (u * (u * 6 - 15) + 10);
  const sv = v * v * v * (v * (v * 6 - 15) + 10);
  const du = 30 * u * u * (u * (u - 2) + 1);
  const dv = 30 * v * v * (v * (v - 2) + 1);

  const cross = va - vb - vc + vd;
  const value = va + su * (vb - va) + sv * (vc - va) + su * sv * cross;
  const dx = gax + su * (gbx - gax) + sv * (gcx - gax) + su * sv * (gax - gbx - gcx + gdx) + du * (vb - va + sv * cross);
  const dy = gay + su * (gby - gay) + sv * (gcy - gay) + su * sv * (gay - gby - gcy + gdy) + dv * (vc - va + su * cross);

  out[0] = value * 1.41;
  out[1] = dx * 1.41;
  out[2] = dy * 1.41;
  return out;
}

export function noiseAt(x, y, seed) {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const ix = fx | 0;
  const iy = fy | 0;
  const u = x - fx;
  const v = y - fy;

  const ia = hash(ix, iy, seed) & 255;
  const ib = hash(ix + 1, iy, seed) & 255;
  const ic = hash(ix, iy + 1, seed) & 255;
  const id = hash(ix + 1, iy + 1, seed) & 255;

  const va = DIR_X[ia] * u + DIR_Y[ia] * v;
  const vb = DIR_X[ib] * (u - 1) + DIR_Y[ib] * v;
  const vc = DIR_X[ic] * u + DIR_Y[ic] * (v - 1);
  const vd = DIR_X[id] * (u - 1) + DIR_Y[id] * (v - 1);

  const su = u * u * u * (u * (u * 6 - 15) + 10);
  const sv = v * v * v * (v * (v * 6 - 15) + 10);
  const cross = va - vb - vc + vd;
  return (va + su * (vb - va) + sv * (vc - va) + su * sv * cross) * 1.41;
}

export function layered(x, y, size, layers, seed) {
  let sum = 0, strength = 1, total = 0, scale = 1 / size;
  for (let layer = 0; layer < layers; layer++) {
    sum += strength * noiseAt(x * scale, y * scale, (seed + Math.imul(layer, 0x9E3779B9)) >>> 0);
    total += strength;
    strength *= 0.5;
    scale *= 2.03;
  }
  return sum / total;
}

export function worn(x, y, size, layers, wornStrength, seed) {
  let sum = 0, strength = 1, total = 0, scale = 1 / size;
  let sx = 0, sy = 0;
  for (let layer = 0; layer < layers; layer++) {
    noiseWithSlope(x * scale, y * scale, (seed + Math.imul(layer, 0x9E3779B9)) >>> 0, _slopeOut);
    sx += _slopeOut[1];
    sy += _slopeOut[2];
    sum += strength * (0.5 + 0.5 * _slopeOut[0]) / (1 + wornStrength * (sx * sx + sy * sy));
    total += strength;
    strength *= 0.5;
    scale *= 2.03;
  }
  return sum / total;
}

export function ridged(x, y, size, layers, seed) {
  let sum = 0, strength = 1, total = 0, scale = 1 / size;
  for (let layer = 0; layer < layers; layer++) {
    const crest = 1 - Math.abs(noiseAt(x * scale, y * scale, (seed + Math.imul(layer, 0x9E3779B9)) >>> 0));
    sum += strength * crest * crest;
    total += strength;
    strength *= 0.5;
    scale *= 2.03;
  }
  return sum / total;
}

// ---- Layer 4: Biomes (src/SmartWorld/Biomes/Biome.cs) ----

export const BIOMES = Object.freeze([
  // 0..10 Climatic Whittaker biomes
  { id: 0,  name: 'Ice cap',              zh: '冰盖',     w0: -60, w1: -9, r0: 0,    r1: 9000, col: [0.80, 0.84, 0.88], rough: 0.5,  lush: 0.00 },
  { id: 1,  name: 'Tundra',               zh: '苔原',     w0: -9,  w1: -1, r0: 0,    r1: 9000, col: [0.42, 0.42, 0.30], rough: 0.9,  lush: 0.25 },
  { id: 2,  name: 'Taiga',                zh: '针叶林',   w0: -1,  w1: 6,  r0: 300,  r1: 9000, col: [0.10, 0.22, 0.13], rough: 1.4,  lush: 0.80 },
  { id: 3,  name: 'Cold steppe',          zh: '寒漠草原', w0: -1,  w1: 9,  r0: 0,    r1: 300,  col: [0.48, 0.42, 0.27], rough: 0.8,  lush: 0.30 },
  { id: 4,  name: 'Grassland',            zh: '温带草地', w0: 6,   w1: 21, r0: 300,  r1: 700,  col: [0.34, 0.42, 0.14], rough: 1.0,  lush: 0.55 },
  { id: 5,  name: 'Woodland',             zh: '林地',     w0: 6,   w1: 21, r0: 700,  r1: 1500, col: [0.13, 0.30, 0.09], rough: 1.6,  lush: 0.85 },
  { id: 6,  name: 'Temperate rainforest', zh: '温带雨林', w0: 6,   w1: 21, r0: 1500, r1: 9000, col: [0.05, 0.21, 0.10], rough: 1.8,  lush: 1.00 },
  { id: 7,  name: 'Desert',               zh: '荒漠',     w0: 9,   w1: 60, r0: 0,    r1: 300,  col: [0.66, 0.50, 0.28], rough: 2.2,  lush: 0.05 },
  { id: 8,  name: 'Savanna',              zh: '稀树草原', w0: 21,  w1: 60, r0: 300,  r1: 1100, col: [0.52, 0.46, 0.17], rough: 0.9,  lush: 0.40 },
  { id: 9,  name: 'Monsoon forest',       zh: '季雨林',   w0: 21,  w1: 60, r0: 1100, r1: 2200, col: [0.17, 0.34, 0.07], rough: 1.5,  lush: 0.90 },
  { id: 10, name: 'Jungle',               zh: '热带雨林', w0: 21,  w1: 60, r0: 2200, r1: 9000, col: [0.03, 0.25, 0.05], rough: 1.9,  lush: 1.00 },
  // 11..15 Ground-driven biomes
  { id: 11, name: 'Sea',                  zh: '海洋',     w0: 0,   w1: 0,  r0: 0,    r1: 0,    col: [0.03, 0.10, 0.22], rough: 0.3,  lush: 0.00 },
  { id: 12, name: 'Beach',                zh: '海滩',     w0: 0,   w1: 0,  r0: 0,    r1: 0,    col: [0.70, 0.62, 0.42], rough: 0.25, lush: 0.05 },
  { id: 13, name: 'Marsh',                zh: '湿地沼泽', w0: 0,   w1: 0,  r0: 0,    r1: 0,    col: [0.16, 0.26, 0.12], rough: 0.2,  lush: 0.90 },
  { id: 14, name: 'Rock',                 zh: '裸岩',     w0: 0,   w1: 0,  r0: 0,    r1: 0,    col: [0.33, 0.31, 0.29], rough: 3.5,  lush: 0.05 },
  { id: 15, name: 'Snow',                 zh: '积雪',     w0: 0,   w1: 0,  r0: 0,    r1: 0,    col: [0.88, 0.90, 0.93], rough: 1.2,  lush: 0.00 },
]);

const BIOME_SEA = 11;
const BIOME_BEACH = 12;
const BIOME_MARSH = 13;
const BIOME_ROCK = 14;
const BIOME_SNOW = 15;

function biomeMixFor(warmth, rain, out) {
  let best = 4, next = 4;
  let bestSuits = -1, nextSuits = -1;
  const margin = 60 + 0.12 * rain;
  for (let i = 0; i < 11; i++) {
    const b = BIOMES[i];
    const warm = Math.min(warmth - b.w0, b.w1 - warmth) / 2.5;
    const wet = Math.min(rain - b.r0, b.r1 - rain) / margin;
    const suits = clamp(0.5 + 0.5 * warm, 0, 1) * clamp(0.5 + 0.5 * wet, 0, 1);
    if (suits > bestSuits) {
      next = best;
      nextSuits = bestSuits;
      best = i;
      bestSuits = suits;
    } else if (suits > nextSuits) {
      next = i;
      nextSuits = suits;
    }
  }
  const share = nextSuits <= 0 ? 0 : nextSuits / (bestSuits + nextSuits);
  out.main = best;
  out.other = share > 0 ? next : best;
  out.share = share;
}

function giveBiome(mix, to, share) {
  if (share <= 0) return;
  if (share >= 0.5) {
    mix.other = mix.main;
    mix.main = to;
    mix.share = 1 - share;
  } else {
    mix.other = to;
    mix.share = share;
  }
}

// ---- Layer 1: Continents (src/SmartWorld/Generation/Continents.cs) ----

const FLATS_WIDTH = 240;
const FLATS_HEIGHT = 5;
const RISEN = 3400;
const MASS_SHARE = 0.55;
const ROUND = 3;
const BAYS = 4;
const ROUNDED = 520;
const PIECES = 8;

class Continents {
  constructor(seed, settings) {
    this.seed = seed >>> 0;
    this.settings = settings;
    this.furthest = 1.1 * settings.continentSize;
    const maxSeas = (2 * ROUND + 1) * (2 * ROUND + 1) * (1 + BAYS);
    // Flat Float64/Float32 buffers for fast sea distance queries
    this.seas = new Float32Array(maxSeas * 6); // fx, fy, ax, ay, lenSq, radius
    this.close = new Float32Array(maxSeas * 6);
    this.away = new Float32Array(maxSeas);
    this.any = false;
    this.cellX = 0;
    this.cellZ = 0;
    this.count = 0;
    this.pieceX = 0;
    this.pieceZ = 0;
    this.closeCount = 0;
  }

  _storeSea(buf, idx, mx, my, turned, half, radius) {
    const ax = 2 * half * Math.cos(turned);
    const ay = 2 * half * Math.sin(turned);
    const lenSq = Math.max(ax * ax + ay * ay, 1e-6);
    const o = idx * 6;
    buf[o] = mx - 0.5 * ax;
    buf[o + 1] = my - 0.5 * ay;
    buf[o + 2] = ax;
    buf[o + 3] = ay;
    buf[o + 4] = lenSq;
    buf[o + 5] = radius;
  }

  _distSea(buf, idx, sx, sy) {
    const o = idx * 6;
    const fx = sx - buf[o];
    const fy = sy - buf[o + 1];
    const ax = buf[o + 2];
    const ay = buf[o + 3];
    const along = clamp((fx * ax + fy * ay) / buf[o + 4], 0, 1);
    const dx = fx - ax * along;
    const dy = fy - ay * along;
    return Math.hypot(dx, dy) - buf[o + 5];
  }

  _seasClose(sx, sy) {
    const size = this.settings.continentSize;
    const piece = size / PIECES;
    const pieceX = Math.floor(sx / piece) | 0;
    const pieceZ = Math.floor(sy / piece) | 0;
    if (this.any && this.pieceX === pieceX && this.pieceZ === pieceZ) return;

    const cellX = pieceX >> 3;
    const cellZ = pieceZ >> 3;
    const seed = this.seed;
    if (!this.any || this.cellX !== cellX || this.cellZ !== cellZ) {
      this.any = true;
      this.cellX = cellX;
      this.cellZ = cellZ;
      this.count = 0;
      const seaShare = this.settings.seaShare;
      for (let z = cellZ - ROUND; z <= cellZ + ROUND; z++) {
        for (let x = cellX - ROUND; x <= cellX + ROUND; x++) {
          if (chance(x, z, (seed ^ 0xA7) >>> 0) > seaShare) continue;
          const mx = (x + chance(x, z, (seed ^ 0xA8) >>> 0)) * size;
          const my = (z + chance(x, z, (seed ^ 0xA9) >>> 0)) * size;
          const half = size * (0.08 + 0.36 * chance(x, z, (seed ^ 0xAB) >>> 0));
          const radius = size * (0.10 + 0.15 * chance(x, z, (seed ^ 0xAC) >>> 0));
          const turned = TAU * chance(x, z, (seed ^ 0xAA) >>> 0);
          const seaIdx = this.count++;
          this._storeSea(this.seas, seaIdx, mx, my, turned, half, radius);
          const sfx = this.seas[seaIdx * 6];
          const sfy = this.seas[seaIdx * 6 + 1];
          const sax = this.seas[seaIdx * 6 + 2];
          const say = this.seas[seaIdx * 6 + 3];
          for (let bay = 0; bay < BAYS; bay++) {
            const own = (seed ^ (0xAD0 + bay * 0x100)) >>> 0;
            const outward = TAU * chance(x, z, own);
            const tAlong = chance(x, z, (own + 1) >>> 0);
            const rOff = radius * (0.55 + 0.8 * chance(x, z, (own + 2) >>> 0));
            const bx = sfx + sax * tAlong + rOff * Math.cos(outward);
            const by = sfy + say * tAlong + rOff * Math.sin(outward);
            this._storeSea(
              this.seas,
              this.count++,
              bx,
              by,
              TAU * chance(x, z, (own + 3) >>> 0),
              size * 0.22 * chance(x, z, (own + 4) >>> 0),
              size * (0.04 + 0.11 * chance(x, z, (own + 5) >>> 0))
            );
          }
        }
      }
    }

    const atX = (pieceX + 0.5) * piece;
    const atY = (pieceZ + 0.5) * piece;
    let least = this.furthest, next = least;
    for (let n = 0; n < this.count; n++) {
      const d = this._distSea(this.seas, n, atX, atY);
      this.away[n] = d;
      if (d < least) { next = least; least = d; }
      else if (d < next) { next = d; }
    }

    const within = next + 2 * 0.7072 * piece;
    this.pieceX = pieceX;
    this.pieceZ = pieceZ;
    this.closeCount = 0;
    for (let n = 0; n < this.count; n++) {
      if (this.away[n] <= within) {
        const src = n * 6;
        const dst = this.closeCount * 6;
        this.close[dst] = this.seas[src];
        this.close[dst + 1] = this.seas[src + 1];
        this.close[dst + 2] = this.seas[src + 2];
        this.close[dst + 3] = this.seas[src + 3];
        this.close[dst + 4] = this.seas[src + 4];
        this.close[dst + 5] = this.seas[src + 5];
        this.closeCount++;
      }
    }
  }

  _fromShore(sx, sy) {
    this._seasClose(sx, sy);
    let least = this.furthest, next = least;
    for (let n = 0; n < this.closeCount; n++) {
      const d = this._distSea(this.close, n, sx, sy);
      if (d < least) { next = least; least = d; }
      else if (d < next) { next = d; }
    }
    const both = Math.max(ROUNDED - (next - least), 0) / ROUNDED;
    return least - 0.25 * ROUNDED * both * both;
  }

  at(sx, sy, out) {
    const size = this.settings.continentSize;
    const seed = this.seed;
    const bx = sx
      + 0.13 * size * layered(sx, sy, 0.55 * size, 2, (seed ^ 0xA1) >>> 0)
      + 0.055 * size * layered(sx, sy, 0.22 * size, 2, (seed ^ 0xA3) >>> 0)
      + 0.014 * size * layered(sx, sy, 0.07 * size, 2, (seed ^ 0xAE) >>> 0);
    const by = sy
      + 0.13 * size * layered(sx + 9173, sy - 2741, 0.55 * size, 2, (seed ^ 0xA2) >>> 0)
      + 0.055 * size * layered(sx - 3319, sy + 7127, 0.22 * size, 2, (seed ^ 0xA4) >>> 0)
      + 0.014 * size * layered(sx + 5519, sy + 1877, 0.07 * size, 2, (seed ^ 0xAF) >>> 0);

    const away = this._fromShore(bx, by);
    let height;
    if (away < 0) {
      const shelf = smooth(0, -260, away);
      const deep = smooth(-260, -1500, away);
      height = -7 * shelf - (this.settings.seaDepth - 7) * deep;
    } else {
      const flats = FLATS_HEIGHT * smooth(0, FLATS_WIDTH, away);
      const lies = 0.72 + 0.28 * noiseAt(sx / (1.7 * size), sy / (1.7 * size), (seed ^ 0xA6) >>> 0);
      height = flats + (this.settings.uplandHeight - FLATS_HEIGHT) * lies * smooth(0.5 * FLATS_WIDTH, RISEN, away) + 0.008 * away;
    }

    const range = smooth(0.42, 0.70, 0.5 + 0.5 * noiseAt(sx / (1.9 * this.settings.rangeSize), sy / (1.9 * this.settings.rangeSize), (seed ^ 0xA5) >>> 0));
    const mountains = smooth(350, 2200, away) * range;
    height += MASS_SHARE * this.settings.mountainHeight * mountains;

    out.height = height;
    out.inland = clamp(away / 3000, -1, 1);
    out.mountains = mountains;
    return out;
  }
}

// ---- Layer 2: Drainage (src/SmartWorld/Generation/Drainage.cs) ----

const SCATTER = 0.24;
const WINDING = 0.17;
const STEEP_ENOUGH = 14;
const PULLED = 12;
const RIDGE_ROUNDED = 80;

class Drainage {
  constructor(seed, settings, liftHeightAt) {
    this.seed = seed >>> 0;
    this.settings = settings;
    this.liftHeightAt = liftHeightAt;
    this.spacing = settings.valleySpacing;
    this.rows = settings.valleySpacing * 0.8660254;
    this.widestReach = 0.42 * this.spacing;
    this.nodes = new Map();
  }

  lieAt(x, y) {
    return layered(x, y, 4.2 * this.spacing, 2, (this.seed ^ 0xB7) >>> 0);
  }

  _nodeAt(i, j) {
    const key = (i + 32768) * 65536 + (j + 32768);
    let node = this.nodes.get(key);
    if (node) return node;
    const mx = (i + 0.5 * (j & 1)) * this.spacing;
    const my = j * this.rows;
    const sx = mx + this.spacing * SCATTER * 2 * (chance(i, j, (this.seed ^ 0xB1) >>> 0) - 0.5);
    const sy = my + this.spacing * SCATTER * 2 * (chance(i, j, (this.seed ^ 0xB2) >>> 0) - 0.5);
    node = {
      i, j, x: sx, y: sy,
      lift: this.liftHeightAt(sx, sy),
      lie: this.lieAt(sx, sy),
      to: null,
      sizes: null,
    };
    this.nodes.set(key, node);
    return node;
  }

  _neighbour(node, which) {
    const shift = node.j & 1;
    switch (which) {
      case 0: return this._nodeAt(node.i + 1, node.j);
      case 1: return this._nodeAt(node.i - 1, node.j);
      case 2: return this._nodeAt(node.i + shift, node.j + 1);
      case 3: return this._nodeAt(node.i + shift - 1, node.j + 1);
      case 4: return this._nodeAt(node.i + shift, node.j - 1);
      default: return this._nodeAt(node.i + shift - 1, node.j - 1);
    }
  }

  _downhill(node) {
    if (node.to) return node.to;
    let chosen = node;
    if (node.lift > -1.5) {
      let best = Infinity;
      for (let which = 0; which < 6; which++) {
        const other = this._neighbour(node, which);
        if (other.lift >= node.lift - 0.01) continue;
        const drop = node.lift - other.lift;
        const worth = (other.lift < 0 && node.lift >= 0)
          ? -100 - drop
          : other.lie + 0.45 * chance(node.i * 6 + which, node.j, (this.seed ^ 0xB8) >>> 0) - drop / STEEP_ENOUGH;
        if (worth < best) {
          best = worth;
          chosen = other;
        }
      }
    }
    node.to = chosen;
    return chosen;
  }

  _size(node, far) {
    if (!node.sizes) node.sizes = new Int8Array(this.settings.riverFull + 1);
    if (node.sizes[far] !== 0) return node.sizes[far];
    let size = 1;
    if (far > 0) {
      for (let which = 0; which < 6; which++) {
        const other = this._neighbour(node, which);
        if (other.lift > node.lift && this._downhill(other) === node) {
          const s = 1 + this._size(other, far - 1);
          if (s > size) size = s;
        }
      }
    }
    node.sizes[far] = size;
    return size;
  }

  _sizeOf(node) {
    return this._size(node, this.settings.riverFull - 1);
  }

  _cut(size) {
    return 0.5 + 1.05 * Math.pow(size, 1.15);
  }

  _bed(node) {
    if (node.lift < 0) return Math.min(node.lift, -0.7 - 0.1 * this.settings.riverFull);
    const size = this._sizeOf(node);
    return Math.max(node.lift - this._cut(size), -0.5 - 0.1 * size);
  }

  _halfWidth(size) {
    if (size < this.settings.streamFrom) return 0;
    const grown = (size - this.settings.streamFrom + 1) / (this.settings.riverFull - this.settings.streamFrom + 1);
    return Math.max(this.settings.riverHalfWidth * grown * Math.sqrt(grown), 0.4);
  }

  _reachOf(size) {
    return Math.min(this.widestReach, 26 + 14 * size);
  }

  onTheDrawing(sx, sy, out) {
    const b = noiseWithSlope(sx / 90, sy / 90, (this.seed ^ 0xC1) >>> 0, new Float32Array(3));
    const f = noiseWithSlope(sx / 24, sy / 24, (this.seed ^ 0xC2) >>> 0, _slopeOut);
    let px = 3.2 * b[1] + 0.7 * f[1];
    let py = 3.2 * b[2] + 0.7 * f[2];
    const far = Math.hypot(px, py);
    if (far > PULLED) {
      const k = PULLED / far;
      px *= k;
      py *= k;
    }
    out[0] = sx + px;
    out[1] = sy + py;
  }

  _near(fx, fy, tx, ty, within, minX, minY, maxX, maxY) {
    return Math.max(fx, tx) + within >= minX
      && Math.min(fx, tx) - within <= maxX
      && Math.max(fy, ty) + within >= minY
      && Math.min(fy, ty) - within <= maxY;
  }

  gather(minX, minY, maxX, maxY, into) {
    minX -= PULLED; minY -= PULLED; maxX += PULLED; maxY += PULLED;
    const margin = this.widestReach + this.spacing * 1.9;
    const j0 = Math.floor((minY - margin) / this.rows);
    const j1 = Math.ceil((maxY + margin) / this.rows);
    const i0 = Math.floor((minX - margin) / this.spacing) - 1;
    const i1 = Math.ceil((maxX + margin) / this.spacing);
    const wx = new Float32Array(5);
    const wy = new Float32Array(5);

    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const node = this._nodeAt(i, j);
        if (node.lift < -1.5) continue;
        const to = this._downhill(node);
        const size = this._sizeOf(node);
        const reach = this._reachOf(size);

        if (to === node) {
          if (size >= 2 && node.lift >= 0) {
            const pool = this.spacing * (0.10 + 0.03 * size) * (0.7 + 0.6 * chance(node.i, node.j, (this.seed ^ 0xB3) >>> 0));
            if (this._near(node.x, node.y, node.x, node.y, pool + this.widestReach, minX, minY, maxX, maxY)) {
              const bed = this._bed(node);
              into.push({ fx: node.x, fy: node.y, tx: node.x, ty: node.y, bf: bed, bt: bed, wf: 0, wt: 0, side: reach, pool, lx: 0, ly: 0, lsq: 1 });
            }
          }
          continue;
        }

        const lx = to.x - node.x;
        const ly = to.y - node.y;
        const ax = -ly, ay = lx;
        wx[0] = node.x; wy[0] = node.y;
        wx[4] = to.x;   wy[4] = to.y;
        const m2 = WINDING * 2 * (chance(node.i, node.j, (this.seed ^ 0xB4) >>> 0) - 0.5);
        wx[2] = node.x + 0.5 * lx + ax * m2;
        wy[2] = node.y + 0.5 * ly + ay * m2;
        const m1 = WINDING * (chance(node.i, node.j, (this.seed ^ 0xB5) >>> 0) - 0.5);
        wx[1] = 0.5 * (wx[0] + wx[2]) + ax * m1;
        wy[1] = 0.5 * (wy[0] + wy[2]) + ay * m1;
        const m3 = WINDING * (chance(node.i, node.j, (this.seed ^ 0xB6) >>> 0) - 0.5);
        wx[3] = 0.5 * (wx[2] + wx[4]) + ax * m3;
        wy[3] = 0.5 * (wy[2] + wy[4]) + ay * m3;

        let len = 0;
        const segLen = [0, 0, 0, 0];
        for (let n = 0; n < 4; n++) {
          segLen[n] = Math.hypot(wx[n + 1] - wx[n], wy[n + 1] - wy[n]);
          len += segLen[n];
        }
        if (len < 1e-4) continue;

        const sizeTo = this._sizeOf(to);
        const bedFrom = this._bed(node), bedTo = this._bed(to);
        const widthFrom = this._halfWidth(size), widthTo = this._halfWidth(sizeTo);
        const reachTo = this._reachOf(sizeTo);
        let gone = 0;
        for (let n = 0; n < 4; n++) {
          const begins = gone / len;
          gone += segLen[n];
          const ends = gone / len;
          if (this._near(wx[n], wy[n], wx[n + 1], wy[n + 1], this.widestReach, minX, minY, maxX, maxY)) {
            const slx = wx[n + 1] - wx[n];
            const sly = wy[n + 1] - wy[n];
            into.push({
              fx: wx[n], fy: wy[n], tx: wx[n + 1], ty: wy[n + 1],
              bf: bedFrom + (bedTo - bedFrom) * begins,
              bt: bedFrom + (bedTo - bedFrom) * ends,
              wf: widthFrom + (widthTo - widthFrom) * begins,
              wt: widthFrom + (widthTo - widthFrom) * ends,
              side: reach + (reachTo - reach) * 0.5 * (begins + ends),
              pool: 0,
              lx: slx, ly: sly,
              lsq: Math.max(slx * slx + sly * sly, 1e-6),
            });
          }
        }
      }
    }
  }

  carve(sx, sy, lift, reaches, out) {
    const widest = this.widestReach;
    let lowest = Infinity, floors = 0, water = -Infinity, wet = 0, nearest = widest, second = widest;
    for (let k = 0; k < reaches.length; k++) {
      const r = reaches[k];
      let away, bed, width;
      if (r.pool > 0) {
        away = Math.hypot(sx - r.fx, sy - r.fy);
        bed = r.bf;
        width = 0;
      } else {
        const fx = sx - r.fx, fy = sy - r.fy;
        const along = clamp((fx * r.lx + fy * r.ly) / r.lsq, 0, 1);
        away = Math.hypot(fx - r.lx * along, fy - r.ly * along);
        bed = r.bf + (r.bt - r.bf) * along;
        width = r.wf + (r.wt - r.wf) * along;
      }

      const off = clamp(away - r.pool, 0, widest);
      if (off < nearest) { second = nearest; nearest = off; }
      else if (off < second) { second = off; }

      if (away >= r.side + r.pool) continue;

      const deep = r.pool > 0 ? 0.9 : width > 0 ? Math.min(0.35 + 0.22 * Math.pow(width, 0.75), 1.5 * width) : 0;
      const surface = bed + deep;
      const bankTop = surface + 0.35;
      let floor, edge;
      if (r.pool > 0) {
        const into = away / r.pool;
        floor = into < 1
          ? bed - 1.8 * (1 - into * into)
          : Math.min(bed + 0.12 * (away - r.pool), bankTop + 0.03 * (away - r.pool));
        edge = r.pool + (bankTop - bed) / 0.12;
      } else if (width <= 0) {
        floor = bed + Math.min(0.0012 * away * away, 0.04 * away);
        edge = 2;
      } else {
        const bank = (bankTop - (bed + 0.85 * deep)) / 0.45;
        floor = away <= width
          ? bed + 0.85 * deep * (away / width) * (away / width)
          : Math.min(bed + 0.85 * deep + 0.45 * (away - width), bankTop + 0.03 * (away - width - bank));
        edge = width + bank;
      }

      const claim = 1 - smooth(edge + 2, r.side + r.pool, away);
      const cutH = lift + (floor - lift) * claim;
      if (cutH < lowest) lowest = cutH;
      if (claim > floors) floors = claim;
      if (deep > 0) {
        if (away < edge + 1 && surface > water) water = surface;
        const w = 1 - smooth(edge, edge + (r.pool > 0 ? 80 : 12 + 10 * width), away);
        if (w > wet) wet = w;
      }
    }

    const both = Math.max(RIDGE_ROUNDED - (second - nearest), 0) / RIDGE_ROUNDED;
    nearest = Math.max(nearest - 0.25 * RIDGE_ROUNDED * both * both, 0);
    if (floors <= 0) {
      out.height = lift;
      out.water = -Infinity;
      out.valley = 0;
      out.wet = 0;
      out.away = nearest;
      return;
    }
    out.height = lowest;
    out.water = water > lowest ? water : -Infinity;
    out.valley = floors;
    out.wet = wet;
    out.away = nearest;
  }
}

// ---- Layer 3 & 5: Climate + BiomeMap (src/SmartWorld/Maps/BiomeMap.cs) ----

const SHORE_BAND = 26;
const BROAD_COARSE = 32;
const LAYERS = 8;

function catmullWeight(away) {
  return away < 1
    ? 1 + away * away * (1.5 * away - 2.5)
    : 2 + away * (-4 + away * (2.5 - 0.5 * away));
}

function through(grid, wide, x, z, into) {
  const i = Math.floor(x) | 0;
  const j = Math.floor(z) | 0;
  const u = x - i;
  const v = z - j;
  const ax0 = catmullWeight(u + 1), ax1 = catmullWeight(u), ax2 = catmullWeight(1 - u), ax3 = catmullWeight(2 - u);
  const ay0 = catmullWeight(v + 1), ay1 = catmullWeight(v), ay2 = catmullWeight(1 - v), ay3 = catmullWeight(2 - v);
  const ax = [ax0, ax1, ax2, ax3];
  const ay = [ay0, ay1, ay2, ay3];
  into.fill(0);
  for (let b = 0; b < 4; b++) {
    const row = (j - 1 + b) * wide;
    const wb = ay[b];
    for (let a = 0; a < 4; a++) {
      const w = ax[a] * wb;
      const n = (i - 1 + a + row) * LAYERS;
      for (let k = 0; k < LAYERS; k++) into[k] += w * grid[n + k];
    }
  }
}

export class SmartWorldMap {
  constructor(seed = 7, settings = DEFAULT_SETTINGS) {
    this.seedNumber = seed | 0;
    this.settings = settings;
    this.seed = hash(this.seedNumber, 0x5EED, 0x9E3779B9);
    this.continents = new Continents(this.seed, settings);
    const tmpLift = { height: 0, inland: 0, mountains: 0 };
    this.drainage = new Drainage(this.seed, settings, (x, y) => this.continents.at(x, y, tmpLift).height);
  }

  _wander(x, y, out) {
    const cs = this.settings.climateSize;
    out[0] = layered(x, y, cs, 3, (this.seed ^ 0xC1) >>> 0);
    out[1] = layered(x - 5431, y + 8123, 0.8 * cs, 3, (this.seed ^ 0xC2) >>> 0);
  }

  _climateAt(wx, wy, height, inland, mountains, wet, out) {
    const warmth = 13 + 52 * wx - this.settings.colderPerMetre * Math.max(height, 0);
    const share = clamp(0.5 + 1.5 * wy, 0, 1);
    let rain = 60 + 2700 * share * Math.sqrt(share);
    rain *= 1 - 0.30 * smooth(0.35, 0.95, inland);
    rain += 450 * mountains + 260 * wet;
    out[0] = warmth;
    out[1] = rain;
  }

  _shoreAt(x, y) {
    return layered(x, y, 1300, 4, (this.seed ^ 0xD6) >>> 0);
  }

  _crestAt(x, y) {
    return ridged(x, y, 0.42 * this.settings.rangeSize, 3, (this.seed ^ 0xD5) >>> 0);
  }

  _mountainAt(x, y, crest, rise) {
    const px = x + 260 * layered(x, y, 900, 2, (this.seed ^ 0xD7) >>> 0);
    const py = y + 260 * layered(x - 4211, y + 1907, 900, 2, (this.seed ^ 0xD8) >>> 0);
    let ridges = 1 - Math.abs(layered(px, py, 1700, 3, (this.seed ^ 0xD9) >>> 0));
    ridges *= ridges;
    const faces = worn(px, py, 520, 7, 1.6, (this.seed ^ 0xD3) >>> 0);
    const crags = ridged(px, py, 140, 3, (this.seed ^ 0xDA) >>> 0);
    const body = 0.42 * ridges + 0.28 * crest + 0.30 * faces;
    return 1.45 * body * (0.65 + 0.35 * rise) + 0.2 * crags * body;
  }

  // Pick a scenic focal point (coastline + river valley + mountain range visible together) for a seed.
  findScenicOrigin() {
    const lift = { height: 0, inland: 0, mountains: 0 };
    let bestScore = -1e9;
    let bestX = 0, bestZ = 0;
    // Scan a deterministic 16 km grid at 800 m steps to find a spot with coastline + uplands + mountains in view.
    for (let gz = -8000; gz <= 8000; gz += 800) {
      for (let gx = -8000; gx <= 8000; gx += 800) {
        let seaCount = 0, landCount = 0, mountainPeak = 0, maxH = -100, minH = 1000;
        for (let dz = -1600; dz <= 1600; dz += 800) {
          for (let dx = -1600; dx <= 1600; dx += 800) {
            this.continents.at(gx + dx, gz + dz, lift);
            if (lift.height < 0) seaCount++;
            else landCount++;
            if (lift.mountains > mountainPeak) mountainPeak = lift.mountains;
            if (lift.height > maxH) maxH = lift.height;
            if (lift.height < minH) minH = lift.height;
          }
        }
        const total = seaCount + landCount;
        const seaFrac = seaCount / total;
        // Prefer 12%..42% sea, strong mountain presence, and dramatic relief
        const coastScore = 1 - Math.abs(seaFrac - 0.24) * 3.2;
        const reliefScore = Math.min(maxH / 320, 1.4) + mountainPeak * 1.6;
        const centerBias = -Math.hypot(gx, gz) * 0.00003;
        const score = coastScore + reliefScore + centerBias + (seaCount > 0 && landCount > 8 ? 1.0 : -2.0);
        if (score > bestScore) {
          bestScore = score;
          bestX = gx;
          bestZ = gz;
        }
      }
    }
    return [bestX, bestZ];
  }

  // Generate an N x N world tile centered on (centerX, centerZ) covering spanM x spanM metres.
  // Returns GPU-ready packed Float32 / Uint8 textures + verification telemetry.
  generateTile(centerX, centerZ, spanM = 4800, across = 256) {
    const spacing = spanM / (across - 1);
    const originX = centerX - 0.5 * spanM;
    const originZ = centerZ - 0.5 * spanM;

    // Precompute broad layer grid (same 32 m Catmull-Rom scheme as BiomeMap.Fill)
    const broadStep = BROAD_COARSE;
    const firstX = Math.floor(originX / broadStep) - 1;
    const firstZ = Math.floor(originZ / broadStep) - 1;
    const wide = Math.ceil(spanM / broadStep) + 4;
    const broad = new Float32Array(wide * wide * LAYERS);
    const liftTmp = { height: 0, inland: 0, mountains: 0 };
    const wanderTmp = new Float32Array(2);
    for (let z = 0; z < wide; z++) {
      const wz = (firstZ + z) * broadStep;
      for (let x = 0; x < wide; x++) {
        const wx = (firstX + x) * broadStep;
        this.continents.at(wx, wz, liftTmp);
        this._wander(wx, wz, wanderTmp);
        const n = (x + z * wide) * LAYERS;
        broad[n] = liftTmp.height;
        broad[n + 1] = liftTmp.inland;
        broad[n + 2] = liftTmp.mountains;
        broad[n + 3] = wanderTmp[0];
        broad[n + 4] = wanderTmp[1];
        broad[n + 5] = this.drainage.lieAt(wx, wz);
        broad[n + 6] = Math.abs(liftTmp.height) < SHORE_BAND ? this._shoreAt(wx, wz) : 0;
        broad[n + 7] = liftTmp.mountains > 0 ? this._crestAt(wx, wz) : 0;
      }
    }

    // Output GPU textures:
    // geoTex (RGBA32F): R = terrain height (m), G = water height (m, -9999 if dry), B = wet (0..1), A = mountains (0..1)
    // colTex (RGBA8):   R,G,B = blended linear biome colour (sRGB-ish scaled 0..255), A = lush (0..255)
    // auxTex (RGBA8):   R = river/pool depth mask, G = valley floor, B = rock/snow indicator, A = biome main id
    const count = across * across;
    const geoTex = new Float32Array(count * 4);
    const colTex = new Uint8Array(count * 4);
    const auxTex = new Uint8Array(count * 4);

    const drawn = new Float32Array(LAYERS);
    const drawSpot = new Float32Array(2);
    const carved = { height: 0, water: -Infinity, valley: 0, wet: 0, away: 0 };
    const clim = new Float32Array(2);
    const mix = { main: 4, other: 4, share: 0 };
    const reaches = [];
    const block = 32;

    let minHeight = Infinity, maxHeight = -Infinity;
    let seaCells = 0, riverCells = 0;
    const biomeHistogram = new Uint32Array(BIOMES.length);
    const totalReaches = new Set();
    const wetReaches = [];

    for (let bz = 0; bz < across; bz += block) {
      const endZ = Math.min(bz + block, across);
      for (let bx = 0; bx < across; bx += block) {
        const endX = Math.min(bx + block, across);
        reaches.length = 0;
        const minX = originX + bx * spacing;
        const minZ = originZ + bz * spacing;
        const maxX = originX + (endX - 1) * spacing;
        const maxZ = originZ + (endZ - 1) * spacing;
        this.drainage.gather(minX, minZ, maxX, maxZ, reaches);
        for (let r = 0; r < reaches.length; r++) {
          const rc = reaches[r];
          if (rc.wf > 0 || rc.wt > 0 || rc.pool > 0) {
            const key = Math.round(rc.fx) + ',' + Math.round(rc.fy) + '>' + Math.round(rc.tx) + ',' + Math.round(rc.ty);
            if (!totalReaches.has(key)) {
              totalReaches.add(key);
              wetReaches.push(rc);
            }
          }
        }

        for (let row = bz; row < endZ; row++) {
          const wz = originZ + row * spacing;
          const gz = wz / broadStep - firstZ;
          for (let col = bx; col < endX; col++) {
            const wx = originX + col * spacing;
            const gx = wx / broadStep - firstX;
            through(broad, wide, gx, gz, drawn);
            const liftH = drawn[0];
            const inland = drawn[1];
            const mountains = clamp(drawn[2], 0, 1);
            const lie = drawn[5];
            const shoreline = Math.abs(liftH) < SHORE_BAND ? this._shoreAt(wx, wz) : 0;
            const crest = mountains > 0 ? this._crestAt(wx, wz) : 0;

            this.drainage.onTheDrawing(wx, wz, drawSpot);
            this.drainage.carve(drawSpot[0], drawSpot[1], liftH, reaches, carved);
            this._climateAt(drawn[3], drawn[4], carved.height, inland, mountains, carved.wet, clim);
            const warmth = clim[0], rain = clim[1];
            biomeMixFor(warmth, rain, mix);

            const open = 1 - carved.valley;
            const dry = 0.3 + 0.7 * smooth(-4, 1.5, carved.height);
            const bm = BIOMES[mix.main], bo = BIOMES[mix.other];
            const rough = bm.rough + (bo.rough - bm.rough) * mix.share;
            let height = carved.height + rough * dry * open * layered(wx, wz, 64, 3, (this.seed ^ 0xD1) >>> 0);

            let rise = Math.min(carved.away / this.drainage.widestReach, 1);
            rise = open * rise * (1.6 - 0.6 * rise) * (0.78 + 0.44 * layered(wx, wz, 210, 3, (this.seed ^ 0xD4) >>> 0));
            const onLand = smooth(0.02, 0.22, inland);
            height += 18 * onLand * rise * clamp(0.5 + 0.8 * lie, 0.08, 1);
            if (mountains > 0) {
              height += (1 - MASS_SHARE) * this.settings.mountainHeight * mountains * this._mountainAt(wx, wz, crest, rise);
            }

            const shore = 1 - smooth(2, SHORE_BAND, Math.abs(liftH));
            if (shore > 0) height += 4.5 * shore * open * shoreline;
            height += 0.22 * (0.3 + 0.7 * open) * layered(wx, wz, 9, 2, (this.seed ^ 0xD2) >>> 0);

            const high = mountains * smooth(0.45, 0.9, height / (this.settings.uplandHeight + 0.75 * this.settings.mountainHeight));
            if (height < -0.3) {
              giveBiome(mix, BIOME_SEA, smooth(-0.3, -1.2, height));
            } else if (warmth < -4 && mountains > 0.05) {
              giveBiome(mix, BIOME_SNOW, smooth(-4, -9, warmth));
            } else if (high > 0) {
              giveBiome(mix, BIOME_ROCK, high);
            } else if (height < 1.4 && liftH < 9) {
              giveBiome(mix, BIOME_BEACH, 1 - smooth(0.8, 1.4, height));
            } else if (carved.wet > 0.7 && carved.valley > 0.5 && rain > 500 && warmth > 2 && liftH < 18) {
              giveBiome(mix, BIOME_MARSH, 0.7 * smooth(0.7, 0.95, carved.wet));
            }

            let water = carved.water;
            const isRiver = water > height && water > 0.02;
            if (height < 0) water = Math.max(water, 0);
            const hasWater = water > height;
            if (hasWater && water <= 0.001 && height < 0) seaCells++;
            else if (hasWater) riverCells++;

            if (height < minHeight) minHeight = height;
            if (height > maxHeight) maxHeight = height;
            biomeHistogram[mix.main]++;

            const m = BIOMES[mix.main], o = BIOMES[mix.other], s = mix.share;
            const cr = m.col[0] + (o.col[0] - m.col[0]) * s;
            const cg = m.col[1] + (o.col[1] - m.col[1]) * s;
            const cb = m.col[2] + (o.col[2] - m.col[2]) * s;
            const lush = m.lush + (o.lush - m.lush) * s;

            const idx = (col + row * across) * 4;
            geoTex[idx] = height;
            geoTex[idx + 1] = hasWater ? Math.max(0, water - height) : 0;
            geoTex[idx + 2] = clamp(carved.wet, 0, 1);
            geoTex[idx + 3] = mountains;

            colTex[idx] = Math.round(clamp(cr, 0, 1) * 255);
            colTex[idx + 1] = Math.round(clamp(cg, 0, 1) * 255);
            colTex[idx + 2] = Math.round(clamp(cb, 0, 1) * 255);
            colTex[idx + 3] = Math.round(clamp(lush, 0, 1) * 255);

            const snowFactor = (mix.main === BIOME_SNOW || mix.main === 0) ? 1 - s : (mix.other === BIOME_SNOW || mix.other === 0 ? s : 0);
            const rockFactor = (mix.main === BIOME_ROCK) ? 1 - s : (mix.other === BIOME_ROCK ? s : 0);
            auxTex[idx] = isRiver ? Math.round(clamp((water - height) * 80, 30, 255)) : 0;
            auxTex[idx + 1] = Math.round(clamp(carved.valley, 0, 1) * 255);
            auxTex[idx + 2] = Math.round(clamp(snowFactor * 0.5 + rockFactor * 0.5, 0, 1) * 255);
            auxTex[idx + 3] = mix.main;
          }
        }
      }
    }

    // Continuous river-network rasterization: smooth valley banks + natural headwater-to-mouth width taper.
    // auxTex.r stores full map-visible river mask (for WorldPicture map mode); geoTex.g stores 3D water depth.
    for (let k = 0; k < wetReaches.length; k++) {
      const r = wetReaches[k];
      if (r.pool > 0) continue;
      const segLen = Math.hypot(r.lx, r.ly);
      const steps = Math.max(2, Math.ceil(segLen / (spacing * 0.42)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const rx = r.fx + r.lx * t;
        const ry = r.fy + r.ly * t;
        const rawW = r.wf + (r.wt - r.wf) * t;
        const mapHalfW = Math.max(rawW, spacing * 0.65);
        // In 3D, taper narrow mountain streams naturally while keeping lowland rivers continuous & full
        const visHalfW = Math.max(rawW * 0.92, spacing * (0.34 + 0.24 * clamp(rawW / 8, 0, 1)));
        const bankRadius = visHalfW * 2.2 + spacing * 1.1;
        const bed = r.bf + (r.bt - r.bf) * t;
        const deep = Math.min(0.32 + 0.22 * Math.pow(Math.max(rawW, 0.6), 0.75), 2.2);
        const gx = (rx - originX) / spacing;
        const gz = (ry - originZ) / spacing;
        const radCells = Math.ceil((Math.max(bankRadius, mapHalfW) + spacing * 0.5) / spacing);
        const x0 = Math.max(0, Math.floor(gx - radCells));
        const x1 = Math.min(across - 1, Math.ceil(gx + radCells));
        const z0 = Math.max(0, Math.floor(gz - radCells));
        const z1 = Math.min(across - 1, Math.ceil(gz + radCells));
        for (let cz = z0; cz <= z1; cz++) {
          const dz = (cz - gz) * spacing;
          for (let cx = x0; cx <= x1; cx++) {
            const dx = (cx - gx) * spacing;
            const dist = Math.hypot(dx, dz);
            if (dist > Math.max(bankRadius, mapHalfW + spacing * 0.5)) continue;
            const idx = (cx + cz * across) * 4;
            const curH = geoTex[idx];
            if (curH < -0.25 && auxTex[idx] === 0) continue; // open sea

            // Smooth U-shaped valley bank carving eliminates jagged cliff stair-stepping
            const bankBlend = 1 - smooth(visHalfW * 0.5, bankRadius, dist);
            if (bankBlend > 0.01) {
              const targetH = Math.min(curH, Math.max(bed, -0.35));
              geoTex[idx] = curH + (targetH - curH) * bankBlend * 0.72;
              if (bankBlend > geoTex[idx + 2]) geoTex[idx + 2] = bankBlend;
            }

            // 3D water surface strictly nested inside the carved channel
            const waterProfile = 1 - smooth(visHalfW * 0.35, visHalfW + spacing * 0.35, dist);
            if (waterProfile > 0.02) {
              const depth = deep * waterProfile;
              if (depth > geoTex[idx + 1]) {
                geoTex[idx + 1] = depth;
                if (auxTex[idx] === 0) riverCells++;
              }
            }

            // Map-mode crisp continuous river mask
            const mapProfile = 1 - smooth(mapHalfW * 0.45, mapHalfW + spacing * 0.45, dist);
            const rByte = Math.round(clamp(mapProfile * 255, 0, 255));
            if (rByte > auxTex[idx]) auxTex[idx] = rByte;
          }
        }
      }
    }

    // Collect top 4 non-sea biomes present in this region for status readout
    const topBiomes = [];
    for (let i = 0; i < BIOMES.length; i++) {
      if (i !== BIOME_SEA && biomeHistogram[i] > 0) {
        topBiomes.push({ zh: BIOMES[i].zh, count: biomeHistogram[i] });
      }
    }
    topBiomes.sort((a, b) => b.count - a.count);

    return {
      seed: this.seedNumber,
      across,
      spanM,
      spacing,
      originX,
      originZ,
      centerX,
      centerZ,
      geoTex,
      colTex,
      auxTex,
      stats: {
        minHeight,
        maxHeight,
        seaPercent: (seaCells / count) * 100,
        riverPercent: (riverCells / count) * 100,
        riverReaches: totalReaches.size,
        topBiomes: topBiomes.slice(0, 4).map(b => b.zh),
      },
    };
  }
}

export const SMARTWORLD_PRESETS = Object.freeze({
  '7':  { seed: 7,  label: 'Seed 7 · 官方群落海岸' },
  '3':  { seed: 3,  label: 'Seed 3 · 雪岭与河谷' },
  '11': { seed: 11, label: 'Seed 11 · 荒漠与峡湾' },
  '19': { seed: 19, label: 'Seed 19 · 森林群岛' },
});
