import * as THREE from "three/webgpu";
import {
  color,
  materialColor,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  mx_worley_noise_float,
  positionGeometry,
  vec3,
} from "three/tsl";
import { ironNormal } from "./corrosion.js";

// Rock carrier candidates. Coefficients are authored shape parameters in
// object-local units. There are no input meshes, texture files or scan samples.
const forms = [
  {
    id: "laminated-boulder",
    scale: [1.17, 0.84, 1.0],
    seed: 41,
    shear: -0.17,
    taper: 0.21,
    planes: [
      [[0.68, 0.71, 0.25], 0.93],
      [[-0.68, -0.16, 0.72], 0.96],
      [[0.31, -0.56, 0.78], 0.84],
      [[0.19, 0.96, -0.22], 0.74],
      [[-0.68, 0.55, -0.51], 0.91],
      [[-0.13, -0.94, -0.32], 0.71],
      [[-0.63, -0.72, 0.29], 0.78],
    ],
    color: ["#353c3d", "#6d7066", "#8b8a7b"],
  },
  {
    id: "split-granite",
    scale: [0.86, 1.16, 0.94],
    seed: 137,
    shear: 0.12,
    taper: -0.12,
    planes: [
      [[0.37, 0.89, 0.33], 0.85],
      [[-0.82, 0.49, 0.27], 0.88],
      [[0.59, -0.49, 0.64], 0.83],
      [[0.35, -0.82, -0.44], 0.9],
      [[-0.20, 0.11, -0.97], 0.76],
      [[-0.51, -0.68, 0.53], 0.92],
      [[0.40, 0.89, -0.22], 0.94],
    ],
    color: ["#343c40", "#657075", "#83847b"],
  },
];

// Poly Haven study records. Axis ratios use the source glTF bounds. The
// taper, fractures and lean are authored from cross-section observations.
const boulderStudy = {
  id: 'boulder-01-function',
  scale: [.695,.548,1], seed: 101, shear: -.13, taper: -.18, depthLean: .41,
  planes: [
    [[.08,-1,-.13],.43], [[.46,.93,.06],.51], [[.37,.73,-.54],.54],
    [[-.64,-.41,.53],.54], [[-.65,.30,-.61],.64], [[.83,.40,.36],.61],
  ],
  color: ['#493725','#745e4b','#917960'],
};
const ridgeStudy = {
  id: 'rock-07-function',
  scale: [.527,.449,1], seed: 407, shear: .14, taper: -.09, depthLean: -.37,
  planes: [
    [[.15,-1,.13],.35], [[.50,.77,.46],.44], [[-.32,.86,.54],.44],
    [[-.83,.15,-.49],.47], [[.86,-.28,.43],.46], [[.44,.61,-.67],.53],
  ],
  color: ['#432d1d','#795e42','#9a8164'],
};

const assemblies = [
  {
    id: "laminated-granite",
    title: "层理巨石与裂隙花岗岩",
    seed: 410137,
    forms,
  },
  {
    id: "slab-spire",
    title: "斜切岩板与窄脊岩柱",
    seed: 701503,
    forms: [
      {
        id: "slanted-slab",
        scale: [1.31, 0.57, 0.95],
        seed: 503,
        shear: 0.42,
        taper: 0.34,
        planes: [
          [[0.34, 0.91, 0.22], 0.45],
          [[-0.30, -0.93, 0.18], 0.40],
          [[0.80, 0.05, 0.59], 0.70],
          [[-0.57, 0.22, -0.79], 0.68],
          [[0.20, -0.44, 0.89], 0.70],
        ],
        color: ["#313b42", "#59676d", "#8e9697"],
      },
      {
        id: "ridge-spire",
        scale: [0.64, 1.38, 0.69],
        seed: 701,
        shear: -0.24,
        taper: -0.56,
        planes: [
          [[0.60, 0.78, 0.16], 0.75],
          [[-0.55, 0.19, 0.81], 0.53],
          [[0.91, -0.14, 0.39], 0.51],
          [[-0.80, -0.28, -0.53], 0.58],
          [[0.18, -0.92, 0.33], 0.84],
        ],
        color: ["#393930", "#727060", "#a19b87"],
      },
    ],
  },
  {
    id: "wedge-block",
    title: "断裂楔石与多面块岩",
    seed: 887239,
    forms: [
      {
        id: "fault-wedge",
        scale: [1.18, 0.91, 0.81],
        seed: 887,
        shear: -0.34,
        taper: -0.31,
        planes: [
          [[0.63, 0.73, 0.26], 0.53],
          [[0.44, -0.75, 0.49], 0.58],
          [[-0.81, 0.40, 0.42], 0.84],
          [[-0.25, -0.38, -0.91], 0.53],
          [[-0.67, -0.72, 0.16], 0.66],
        ],
        color: ["#403b36", "#797067", "#a29380"],
      },
      {
        id: "faceted-block",
        scale: [1.08, 0.97, 1.19],
        seed: 239,
        shear: 0.06,
        taper: 0.02,
        planes: [
          [[0.10, 0.98, -0.13], 0.63],
          [[-0.96, 0.24, 0.11], 0.66],
          [[0.97, -0.02, 0.18], 0.72],
          [[0.04, -0.99, -0.14], 0.70],
          [[-0.31, -0.02, 0.95], 0.74],
          [[-0.15, 0.14, -0.98], 0.78],
          [[0.52, 0.43, 0.75], 0.82],
        ],
        color: ["#343f3c", "#626f63", "#898f77"],
      },
    ],
  },
  {
    id: 'boulder-01-study', title: 'Boulder 01 · 暖褐宽砾', seed: 110041,
    forms: [boulderStudy, {...boulderStudy,id:'boulder-01-weathered',seed:153,shear:-.18,taper:-.24}],
  },
  {
    id: 'rock-07-study', title: 'Rock 07 · 斜脊长岩', seed: 707239,
    forms: [ridgeStudy, {...ridgeStudy,id:'rock-07-weathered',seed:431,shear:.09,taper:-.14}],
  },
];

export const rockAssemblies = Object.freeze(assemblies.map(({ id, title, seed, forms }) =>
  Object.freeze({ id, title, seed, forms: Object.freeze(forms.map(({ id }) => id)) })));

function hash(x, y, z, seed) {
  let bits = Math.imul(x, 73856093) ^ Math.imul(y, 19349663)
    ^ Math.imul(z, 83492791) ^ Math.imul(seed, 204841);
  bits = Math.imul(bits ^ (bits >>> 16), 0x7feb352d);
  bits = Math.imul(bits ^ (bits >>> 15), 0x846ca68b);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967295;
}

function noise(x, y, z, seed) {
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z);
  const cubic = (t) => t * t * (3 - 2 * t);
  const fx = cubic(x - a), fy = cubic(y - b), fz = cubic(z - c);
  const alongX = (j, k) =>
    THREE.MathUtils.lerp(hash(a, b + j, c + k, seed), hash(a + 1, b + j, c + k, seed), fx);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(alongX(0, 0), alongX(1, 0), fy),
    THREE.MathUtils.lerp(alongX(0, 1), alongX(1, 1), fy),
    fz,
  );
}

function createGeometry(form) {
  const sections = 96, rings = 56;
  const positions = [], triangles = [];
  const cuts = form.planes.map(([normal, offset]) => [
    new THREE.Vector3(...normal).normalize(),
    offset,
  ]);
  const radial = new THREE.Vector3();
  function sample(x, y, z) {
    const [sx, sy, sz] = form.scale;
    let radius = 1 / Math.sqrt((x / sx) ** 2 + (y / sy) ** 2 + (z / sz) ** 2);
    radial.set(x, y, z);
    for (const [normal, offset] of cuts) {
      const dot = radial.dot(normal);
      if (dot <= 0.35) continue;
      const limit = offset / dot;
      const width = 0.058;
      const blend = Math.max(width - Math.abs(radius - limit), 0) / width;
      radius = Math.min(radius, limit) - blend ** 2 * width * 0.25;
    }
    const { seed } = form;
    const coarse = noise(x * 3, y * 3, z * 3, seed) - 0.5;
    const relief = noise(x * 8, y * 11, z * 8, seed + 7) - 0.5;
    const fines = noise(x * 24, y * 23, z * 24, seed + 13) - 0.5;
    const bedding = Math.sin(27 * (y + x * 0.27 + coarse * 0.19));
    const fracture = Math.tanh(13 * (x * 0.54 + y * 0.25 + z * 0.62 + coarse * 0.31));
    radius += coarse * 0.14 + relief * 0.080 + fines * 0.019
      + bedding * 0.012 + fracture * 0.029;
    const crossSection = 1 + form.taper * y * 0.7;
    positions.push((x * crossSection + form.shear * y) * radius, y * radius,
      (z * crossSection + (form.depthLean ?? 0) * y) * radius);
  }
  sample(0, 1, 0);
  const index = (row, column) => 1 + row * sections + column % sections;
  for (let row = 0; row < rings - 1; row++) {
    const lat = (row + 1) * Math.PI / rings;
    for (let column = 0; column < sections; column++) {
      const azimuth = column * 2 * Math.PI / sections;
      sample(Math.sin(lat) * Math.cos(azimuth), Math.cos(lat), Math.sin(lat) * Math.sin(azimuth));
    }
  }
  const south = positions.length / 3;
  sample(0, -1, 0);
  for (let column = 0; column < sections; column++) {
    triangles.push(0, index(0, column + 1), index(0, column));
    for (let row = 0; row < rings - 2; row++) {
      const a = index(row, column), b = index(row + 1, column);
      const c = index(row, column + 1), d = index(row + 1, column + 1);
      triangles.push(a, c, b, b, c, d);
    }
    triangles.push(index(rings - 2, column), index(rings - 2, column + 1), south);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(triangles);
  geometry.center();
  geometry.computeBoundingSphere();
  const scale = 1 / geometry.boundingSphere.radius;
  geometry.scale(scale, scale, scale);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.computeVertexNormals();
  return geometry;
}

function createMaterial(form) {
  const p = positionGeometry.toVarying("studentRockPosition");
  const offset = vec3(form.seed * 0.13, 4.73, 7.29);
  const q = p.add(offset);
  const mineral = mx_fractal_noise_float(q.mul(7.4), 4, 2, 0.52).mul(0.72).add(0.48).clamp();
  const flecks = mx_noise_float(q.mul(84.0)).mul(0.5).add(0.5);
  const deposits = mx_noise_float(q.mul(15.7)).mul(0.5).add(0.5);
  const beds = p.y.add(p.x.mul(0.21)).add(deposits.mul(0.10)).mul(38.0).sin()
    .mul(0.5).add(0.5).smoothstep(0.46, 0.72);
  const primary = mix(color(form.color[0]), color(form.color[1]), mineral);
  const quartz = flecks.mul(deposits).smoothstep(0.47, 0.69).mul(0.42);
  const grainFractures = mx_worley_noise_float(q.mul(16.4).add(deposits.mul(0.26)), 1, 0)
    .smoothstep(0.21, 0.49);
  const material = new THREE.MeshStandardNodeMaterial({
    name: `Procedural rock substrate · ${form.id}`,
    envMapIntensity: 0.5,
  });
  material.colorNode = mix(primary, color(form.color[2]), quartz)
    .mul(beds.mul(0.12).add(0.9))
    .mul(grainFractures.mul(0.25).add(0.76))
    .mul(flecks.mul(0.22).add(0.85))
    .mul(materialColor.rgb);
  material.metalnessNode = quartz.mul(0.06);
  material.roughnessNode = mineral.mul(0.18).add(0.72);
  material.normalNode = ironNormal(mineral.mul(0.010)
    .add(grainFractures.mul(0.009)).add(flecks.mul(0.006)).add(beds.mul(0.003)));
  return material;
}

// Probe the generated function surface at the same mounting directions as the
// source simulation so the dynamic plates and pins follow their new carriers.
function fitMounts(geometry, material) {
  const probe = new THREE.Mesh(geometry, material);
  probe.updateMatrixWorld();
  const ray = new THREE.Raycaster();
  const bestAt = (axis, offsets, penalty) => {
    const tangent = new THREE.Vector3(Math.abs(axis.y) < 0.8 ? 0 : 1, Math.abs(axis.y) < 0.8 ? 1 : 0, 0);
    const bitangent = new THREE.Vector3().crossVectors(axis, tangent);
    const toward = axis.clone().negate();
    let best, score = -Infinity;
    for (const a of offsets) {
      for (const b of offsets) {
        ray.set(axis.clone().multiplyScalar(3).addScaledVector(tangent, a).addScaledVector(bitangent, b), toward);
        const hit = ray.intersectObject(probe)[0];
        const value = hit ? hit.face.normal.dot(axis) - Math.hypot(a, b) * penalty : -Infinity;
        if (value > score) {
          score = value;
          best = hit;
        }
      }
    }
    if (!best) throw new Error("Procedural rock mount could not meet its carrier.");
    return { socket: best.point.toArray(), normal: best.face.normal.toArray() };
  };
  const primary = bestAt(new THREE.Vector3(0, 0, 1), [-0.3, -0.15, 0, 0.15, 0.3], 0.2);
  const ports = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
    .map((direction) => bestAt(new THREE.Vector3(...direction), [-0.2, 0, 0.2], 0));
  return { ...primary, ports };
}

export function loadRockAssets(assemblyIndex = 0) {
  const variants = [];
  try {
    for (const form of assemblies[assemblyIndex].forms) {
      const geometry = createGeometry(form);
      const material = createMaterial(form);
      variants.push({ id: form.id, geometry, material });
      Object.assign(variants.at(-1), fitMounts(geometry, material));
    }
  } catch (error) {
    for (const { geometry, material } of variants) {
      geometry.dispose();
      material.dispose();
    }
    throw error;
  }
  return {
    variants,
    shapes: variants.map(({ socket, normal, ports }) => ({ socket, normal, ports })),
    dispose() {
      for (const { geometry, material } of variants) {
        geometry.dispose();
        material.dispose();
      }
    },
  };
}
