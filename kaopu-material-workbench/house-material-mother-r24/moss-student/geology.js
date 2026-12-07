import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { carrierMinerals } from './carrier-minerals.js';
import {lichenFieldSource,lichenPigmentSource} from '../lichen-layer.mjs';
import { applyRockWaterFilm } from './water-film-nodes.js';
import { cameraViewMatrix, mix, normalWorldGeometry, positionLocal, positionWorld, vec4, wgslFn } from 'three/tsl';

// The woodland's ground and bark keep the inherited value-noise helpers.
const hash3 = wgslFn(`
fn rockHash(p: vec3<f32>) -> vec3<f32> {
  let q = vec3<u32>(vec3<i32>(p));
  var h = (q.x*1597334677u) ^ (q.y*3812015801u) ^ (q.z*2798796415u);
  h = (h^(h>>16u))*2246822519u; h = h^(h>>13u);
  let a = h;
  h = (h^(h>>15u))*3266489917u; let b = h;
  h = (h^(h>>16u))*668265263u;
  return vec3<f32>(f32(a&65535u),f32(b&65535u),f32(h&65535u))/65535.0;
}`);
export const rockNoise = wgslFn(`fn rockNoise(p: vec3<f32>) -> f32 {
  let cell = floor(p); let f = fract(p); let u = f*f*f*(f*(f*6.0-15.0)+10.0);
  var n = 0.0;
  for(var i=0u;i<8u;i++) {
    let c=vec3<f32>(f32(i&1u),f32((i>>1u)&1u),f32((i>>2u)&1u));
    let w=mix(1.0-u,u,c); n+=rockHash(cell+c).x*w.x*w.y*w.z;
  }
  return n;
}`, [hash3]);

// Exact quintic-noise slopes, evaluated independently at each fragment. Unlike
// dpdx(height), these do not share a slope across a 2x2 pixel quad. Fade both
// value and slope before a grain becomes too small to resolve at grazing angles.
export const rockGrain = wgslFn(`fn rockGrain(p: vec3<f32>) -> vec4<f32> {
  // Oblique slices avoid lining up the noise lattice with the flat soil.
  let rotation=mat3x3<f32>(vec3<f32>(0.8,0.0,0.6),vec3<f32>(0.36,0.8,-0.48),vec3<f32>(-0.48,0.6,0.64));
  let q=rotation*p;
  let cell=floor(q); let f=fract(q);
  let u=f*f*f*(f*(f*6.0-15.0)+10.0);
  let du=30.0*f*f*(f-1.0)*(f-1.0);
  var value=0.0; var gradient=vec3<f32>(0.0);
  for(var i=0u;i<8u;i++) {
    let c=vec3<f32>(f32(i&1u),f32((i>>1u)&1u),f32((i>>2u)&1u));
    let w=mix(1.0-u,u,c); let n=rockHash(cell+c).x;
    value+=n*w.x*w.y*w.z;
    gradient+=n*(2.0*c-1.0)*du*vec3<f32>(w.y*w.z,w.x*w.z,w.x*w.y);
  }
  let footprint=max(length(dpdx(p)),length(dpdy(p)));
  let resolved=1.0-smoothstep(0.18,0.75,footprint);
  return vec4<f32>(transpose(rotation)*gradient*resolved,mix(0.5,value,resolved));
}`, [hash3]);
// Surface-gradient bump mapping from screen derivatives of a world-space
// height field. This preserves its physical scale without a UV atlas.
export const reliefNormal = wgslFn(`fn reliefNormal(p: vec3<f32>, n: vec3<f32>, h: f32) -> vec3<f32> {
  let sx=dpdx(p); let sy=dpdy(p);
  let r1=cross(sy,n); let r2=cross(n,sx);
  let det=dot(sx,r1);
  let gradient=(dpdx(h)*r1+dpdy(h)*r2)*sign(det);
  return normalize(abs(det)*n-gradient);
}`);

const lichenField=wgslFn(lichenFieldSource('wgsl','rockNoise'),[rockNoise]);
const lichenPigment=wgslFn(lichenPigmentSource('wgsl'));
const sampleLichen=wgslFn(`fn sampleLichen(p: vec3<f32>, state: vec3<f32>) -> vec4<f32> {
  let footprint=max(length(dpdx(p)),length(dpdy(p)));
  return kaopuLichen(p,state,footprint);
}`,[lichenField]);

export function createRockMaterial(wetness, film, paleAmount, lichen, attached = false) {
  const material = new MeshPhysicalNodeMaterial({ roughness: .9 });
  const point = attached ? positionLocal : positionWorld;
  const surface = carrierMinerals({ p:point,paleAmount }).toVar('mineralChannels');
  const stone = surface.element(0), finish = surface.element(1);
  const coat=sampleLichen({p:point,state:lichen}).toVar('lichenChannels');
  const baseColor = mix(stone.xyz,lichenPigment({cover:coat}),coat.x.mul(.86)).mul(mix(1,.72,wetness));
  const baseRoughness = mix(finish.x,.93,coat.x).mul(mix(1,.8,wetness));
  applyRockWaterFilm(material,film,point,baseColor,baseRoughness);
  const n = reliefNormal({ p: positionWorld, n: normalWorldGeometry, h: stone.w.add(coat.w) });
  material.normalNode = cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize();
  return material;
}
