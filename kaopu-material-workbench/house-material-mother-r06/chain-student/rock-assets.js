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
    positions.push((x * crossSection + form.shear * y) * radius, y * radius, z * crossSection * radius);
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

export function loadRockAssets() {
  const variants = forms.map((form) => {
    const geometry = createGeometry(form);
    const material = createMaterial(form);
    return { geometry, material, ...fitMounts(geometry, material) };
  });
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
