import { wgslFn } from 'three/tsl';

const lattice = wgslFn(`fn carrierLattice(p: vec3<f32>) -> f32 {
  let c = vec3<i32>(floor(p));
  let f = fract(p);
  let w = f*f*f*(f*(6.0*f-15.0)+10.0);
  var sum = 0.0;
  for (var k=0u;k<8u;k++) {
    let b = vec3<u32>(k&1u,(k>>1u)&1u,(k>>2u)&1u);
    let cell = vec3<u32>(c)+b;
    var h = (cell.x*747796405u + cell.y*2891336453u) ^ (cell.z*277803737u);
    let shift = (h>>28u)+4u;
    h = ((h>>shift)^h)*277803737u;
    h = (h>>22u)^h;
    let weight = mix(1.0-w,w,vec3<f32>(b));
    sum+=f32(h&65535u)/65535.0*weight.x*weight.y*weight.z;
  }
  return sum;
}`);

// Mineral aggregates and bedding are sampled in the same object-relative
// volume. The near-pixel fractions fade to their mean at distance.
export const carrierMinerals = wgslFn(`fn carrierMinerals(p: vec3<f32>, paleAmount: f32) -> mat4x4<f32> {
  let q = vec3<f32>(dot(p,vec3<f32>(0.74,0.21,-0.64)),
                    dot(p,vec3<f32>(-0.38,0.91,-0.14)),
                    dot(p,vec3<f32>(0.55,0.35,0.76)));
  let matrixTone = carrierLattice(q*2.65+vec3<f32>(9.4,17.6,5.2));
  let inclusions = carrierLattice(q*10.7+vec3<f32>(28.1,3.4,12.1));
  let bed = q.y*22.0+(matrixTone-0.5)*3.1+inclusions*1.7;
  let sheet = 0.5+0.5*sin(bed);
  let grainP = q*105.0+vec3<f32>(inclusions*2.2,matrixTone*1.9,sheet*0.67);
  let footprint = max(length(dpdx(grainP)),length(dpdy(grainP)));
  let detail = 1.0-smoothstep(0.25,1.4,footprint);
  let grain = mix(0.5,carrierLattice(grainP+37.3),detail);
  let quartz = smoothstep(0.59,0.76,0.69*grain+0.31*inclusions);
  let mica = 1.0-smoothstep(0.26,0.43,0.76*grain+0.24*sheet);
  let weather = carrierLattice(q*5.6+vec3<f32>(46.2,2.4,19.7));
  let pores = carrierLattice(q*34.0+vec3<f32>(inclusions*1.6));
  let alteration = smoothstep(0.62,0.80,0.72*weather+0.22*inclusions+0.10*sheet)
    * smoothstep(0.25,0.51,pores) * paleAmount;
  var pigment = mix(vec3<f32>(0.065,0.079,0.081),vec3<f32>(0.205,0.209,0.184),matrixTone);
  pigment *= 0.83+0.21*inclusions+0.10*sheet;
  pigment = mix(pigment,vec3<f32>(0.285,0.298,0.270),quartz*0.57);
  pigment = mix(pigment,vec3<f32>(0.032,0.037,0.034),mica*0.49);
  pigment = mix(pigment,vec3<f32>(0.25,0.275,0.192)*(0.75+0.52*pores),alteration*0.86);
  let height = (inclusions-0.5)*0.007+(sheet-0.5)*0.00115+(grain-0.5)*0.001
    + (quartz*0.00058-mica*0.00072) + alteration*0.0012;
  let roughness = clamp(0.90-quartz*0.12-mica*0.09+alteration*0.07,0.65,0.99);
  return mat4x4<f32>(vec4<f32>(pigment,height),vec4<f32>(roughness,0.0,0.0,0.0),vec4<f32>(0.0),vec4<f32>(0.0));
}`,[lattice]);
