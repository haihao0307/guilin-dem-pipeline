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
import { applyRockWaterFilm } from "../moss-student/water-film-nodes.js";

import { carrierShape, PORT_AXES } from "./carrier-shapes.mjs";
export { rockAssemblies, TENSION_OBJECTS } from "./carrier-shapes.mjs";

function createGeometry(shape) {
  const sections = 96, rings = 56;
  const positions = [], triangles = [];
  function sample(x, y, z) {
    positions.push(...shape.point(x,y,z));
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

function createMaterial(form,film) {
  const p = positionGeometry.toVarying("studentRockPosition");
  const offset = vec3(form.materialSeed * 0.13, 4.73, 7.29);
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
  const material = new THREE.MeshPhysicalNodeMaterial({
    name: `Procedural rock substrate · ${form.id}`,
    envMapIntensity: 0.5,
  });
  const baseColor = mix(primary, color(form.color[2]), quartz)
    .mul(beds.mul(0.12).add(0.9))
    .mul(grainFractures.mul(0.25).add(0.76))
    .mul(flecks.mul(0.22).add(0.85))
    .mul(materialColor.rgb);
  material.metalnessNode = quartz.mul(0.06);
  const baseRoughness = mineral.mul(0.18).add(0.72);
  applyRockWaterFilm(material,film,p,baseColor,baseRoughness);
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
  const ports = PORT_AXES
    .map((direction) => bestAt(new THREE.Vector3(...direction), [-0.2, 0, 0.2], 0));
  return { ...primary, ports };
}

export function loadRockAssets(assemblyIndex,film) {
  const variants = [];
  try {
    for (const slot of [0,1]) {
      const shape = carrierShape(assemblyIndex,slot);
      const form = shape.definition;
      const geometry = createGeometry(shape);
      const material = createMaterial(form,film);
      variants.push({ id: form.id, shapeSeed:form.shapeSeed, geometry, material });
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
