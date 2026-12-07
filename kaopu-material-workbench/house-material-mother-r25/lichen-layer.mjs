export const lichenDefaults = Object.freeze({progress:.68,warmth:.40,fineness:.66,thickness:.66});

export function normalizeLichen(patch={}) {
  return Object.fromEntries(Object.entries(lichenDefaults).map(([key,initial])=>[
    key,Number.isFinite(patch[key])?Math.min(1,Math.max(0,patch[key])):initial,
  ]));
}

export function lichenUniform({progress,warmth,fineness}) {
  return [progress,warmth,fineness];
}

// The same front and microrelief are evaluated in the carrier's local frame
// with the host shader's continuous lattice. Growth is an artistic clock.
export function lichenFieldSource(dialect,noise) {
  const wgsl=dialect==='wgsl';
  const p3=wgsl?'vec3<f32>':'vec3';
  const p4=wgsl?'vec4<f32>':'vec4';
  const f=wgsl?'f32':'float';
  const declaration=(type,name,value)=>`${wgsl?`let ${name}: ${type}`:`${type} ${name}`} = ${value};`;
  const d=(n,v)=>declaration(f,n,v);
  const n=(coords)=>`${noise}(${coords})`;
  const entry=wgsl?`fn kaopuLichen(p: ${p3}, state: ${p3}, footprint: f32) -> ${p4}`:
    `vec4 kaopuLichen(vec3 p,vec3 state,float footprint)`;
  return `
${entry} {
  if (state.x <= 0.0) { return ${p4}(0.0); }
  ${declaration(p3,'q',`${p3}(dot(p,${p3}(0.91,0.31,-0.29)),dot(p,${p3}(-0.23,0.93,0.27)),dot(p,${p3}(0.35,-0.18,0.92)))`)}
  ${d('core',n(`q*5.4+${p3}(12.7,3.1,7.9)`))}
  ${declaration(p3,'bend',`q+${p3}(core-0.5,${n(`q*6.1+${p3}(8.3,1.5,9.2)`)}-0.5,0.5-core)*0.12`)}
  ${d('branches',n(`bend*15.2+${p3}(3.2,19.4,6.5)`))}
  ${d('crumb',n(`bend*37.0+${p3}(branches*1.6,core*0.6,2.7)`))}
  ${d('habitat','0.56*core+0.29*branches+0.15*crumb')}
  ${d('reach','mix(0.865,0.438,smoothstep(0.0,1.0,state.x))')}
  ${d('edgeWidth','0.019+min(0.021,footprint*4.2)')}
  ${d('edge','smoothstep(reach-edgeWidth,reach+edgeWidth,habitat)*smoothstep(0.0,0.09,state.x)')}
  ${d('density','mix(58.0,144.0,state.z)')}
  ${d('readable','1.0-smoothstep(0.44,1.16,footprint*density)')}
  ${d('grain',`mix(0.51,${n(`bend*density+${p3}(2.0*crumb,1.2*branches,13.6)`)},readable)`)}
  ${d('lobes','smoothstep(0.26,0.77,0.71*crumb+0.29*branches)')}
  ${d('center','smoothstep(reach+0.009,reach+0.128,habitat)')}
  ${d('rim','edge*mix(0.18,0.94,lobes)*mix(0.71,1.0,center)')}
  ${d('warm','state.y*smoothstep(0.37,0.72,0.73*branches+0.27*crumb)')}
  ${d('rounded','smoothstep(0.15,0.92,0.64*lobes+0.36*crumb)')}
  ${d('bulk','edge*(0.0020+0.0325*pow(center,0.82))*mix(0.31,1.0,rounded)')}
  return ${p4}(rim,warm,grain,bulk*(0.86+0.25*grain));
}`;
}

export function lichenPigmentSource(dialect) {
  const wgsl=dialect==='wgsl';
  const v=wgsl?'vec3<f32>':'vec3';
  const entry=wgsl?`fn kaopuLichenPigment(cover: vec4<f32>) -> ${v}`:'vec3 kaopuLichenPigment(vec4 cover)';
  return `${entry} {
  return mix(${v}(0.530,0.533,0.462),${v}(0.690,0.633,0.267),cover.y)
    * mix(0.80,1.16,cover.z);
}`;
}

export const lichenGLSL = `
float kaopuLichenHash(highp ivec3 cell) {
  highp uvec3 c=uvec3(cell);
  highp uint h=c.x*1597334677u ^ c.y*3812015801u ^ c.z*2798796415u;
  h=(h^(h>>16u))*2246822519u;
  h=(h^(h>>13u))*3266489917u;
  return float((h^(h>>16u))&65535u)/65535.;
}
float kaopuLichenNoise(vec3 p) {
  highp ivec3 cell=ivec3(floor(p));
  vec3 f=fract(p), u=f*f*f*(f*(6.*f-15.)+10.);
  float low=mix(
    mix(kaopuLichenHash(cell),kaopuLichenHash(cell+ivec3(1,0,0)),u.x),
    mix(kaopuLichenHash(cell+ivec3(0,1,0)),kaopuLichenHash(cell+ivec3(1,1,0)),u.x),u.y);
  float high=mix(
    mix(kaopuLichenHash(cell+ivec3(0,0,1)),kaopuLichenHash(cell+ivec3(1,0,1)),u.x),
    mix(kaopuLichenHash(cell+ivec3(0,1,1)),kaopuLichenHash(cell+ivec3(1,1,1)),u.x),u.y);
  return mix(low,high,u.z);
}
${lichenFieldSource('glsl','kaopuLichenNoise')}
${lichenPigmentSource('glsl')}
`;
