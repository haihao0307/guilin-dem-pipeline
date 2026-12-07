import * as THREE from 'three/webgpu';
import { STONE_ORIGIN } from './moss-shape-data.js';
import { colonyStrength } from './moss-coat.js';

export const STONE_CENTER = new THREE.Vector3(...STONE_ORIGIN);

export function rockPoint(shape, direction, out = new THREE.Vector3()) {
  return out.set(...shape.rockPoint(direction.x,direction.y,direction.z)).add(STONE_CENTER);
}

export function surfacePoint(shape, direction, moss = false, out = new THREE.Vector3(), coating, height = 1) {
  rockPoint(shape,direction,out);
  if (moss) {
    const [sx,sy,sz] = shape.definition.axes;
    const {x,y,z} = direction;
    const normal = new THREE.Vector3(x/sx,y/sy,z/sz).normalize();
    out.addScaledVector(normal,(coating?.height ?? shape.colonyAt(x,y,z).height)*height);
  }
  return out;
}

export function surfaceNormal(shape,direction,moss = false) {
  const up = Math.abs(direction.y) < .95 ? new THREE.Vector3(0,1,0) : new THREE.Vector3(1,0,0);
  const tangent = new THREE.Vector3().crossVectors(direction,up).normalize();
  const bitangent = new THREE.Vector3().crossVectors(direction,tangent);
  const delta = (axis,step) => surfacePoint(shape,direction.clone().addScaledVector(axis,step).normalize(),moss);
  const a = delta(tangent,.001).sub(delta(tangent,-.001));
  const b = delta(bitangent,.001).sub(delta(bitangent,-.001));
  return a.cross(b).normalize();
}

export function createStoneGeometry(shape,moss = false,segments = 288,bands = 192) {
  const geometry = new THREE.SphereGeometry(1,segments,bands);
  const positions = geometry.attributes.position, direction = new THREE.Vector3(), point = new THREE.Vector3();
  const coverage = moss ? new Float32Array(positions.count) : null;
  const strength = moss ? new Float32Array(positions.count) : null;
  for (let i = 0; i < positions.count; i++) {
    direction.fromBufferAttribute(positions,i).normalize();
    const coating = moss ? shape.colonyAt(direction.x,direction.y,direction.z) : null;
    surfacePoint(shape,direction,moss,point,coating);
    if (moss) {
      coverage[i] = coating.coverage;
      strength[i] = colonyStrength(coating.coverage,coating.height);
      point.addScaledVector(direction,-.012);
    }
    positions.setXYZ(i,point.x,point.y,point.z);
  }
  if (moss) {
    const original = geometry.index.array, indices = [];
    for (let i = 0; i < original.length; i += 3) {
      const a = original[i], b = original[i+1], c = original[i+2];
      if (coverage[a] + coverage[b] + coverage[c] > .08) indices.push(a,b,c);
    }
    geometry.setIndex(indices);
    geometry.userData.colonyStrength = strength;
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
