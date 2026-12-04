export const lichenDefaults = Object.freeze({progress:.68,warmth:.40,fineness:.66});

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
  ${d('core',n(`q*5.7+${p3}(12.7,3.1,7.9)`))}
  ${d('branches',n(`q*13.2+${p3}(core*2.6,19.4,6.5)`))}
  ${d('crumb',n(`q*44.0+${p3}(branches*1.8,core*0.6,2.7)`))}
  ${d('habitat','0.62*core+0.27*branches+0.11*crumb')}
  ${d('reach','mix(0.93,0.447,smoothstep(0.0,1.0,state.x))')}
  ${d('edge','smoothstep(reach-0.024,reach+0.037,habitat)')}
  ${d('density','mix(61.0,135.0,state.z)')}
  ${d('readable','1.0-smoothstep(0.35,1.34,footprint*density)')}
  ${d('grain',`mix(0.51,${n(`q*density+${p3}(2.0*crumb,1.2*branches,13.6)`)},readable)`)}
  ${d('crust','smoothstep(0.26,0.57,0.66*crumb+0.34*grain)')}
  ${d('veil','edge*mix(0.16,0.92,crust)')}
  ${d('warm','state.y*smoothstep(0.36,0.68,0.61*branches+0.39*crumb)')}
  return ${p4}(veil,warm,grain,edge*(0.00022+0.00184*crust*(0.56+0.44*grain)));
}`;
}

export function lichenPigmentSource(dialect) {
  const wgsl=dialect==='wgsl';
  const v=wgsl?'vec3<f32>':'vec3';
  const entry=wgsl?`fn kaopuLichenPigment(cover: vec4<f32>) -> ${v}`:'vec3 kaopuLichenPigment(vec4 cover)';
  return `${entry} {
  return mix(${v}(0.486,0.470,0.353),${v}(0.67,0.572,0.234),cover.y)
    * mix(0.74,1.10,cover.z);
}`;
}

export const lichenGLSL = `
float kaopuLichenNoise(vec3 p) {
  vec3 c=floor(p),t=fract(p);
  vec3 f=t*t*(3.-2.*t);
  vec4 a=dot(c,vec3(31.19,117.57,61.33))+vec4(0.,31.19,117.57,148.76);
  vec4 lo=fract(sin(a)*43758.54),hi=fract(sin(a+61.33)*43758.54);
  vec4 b=mix(lo,hi,f.z);
  return mix(mix(b.x,b.y,f.x),mix(b.z,b.w,f.x),f.y);
}
${lichenFieldSource('glsl','kaopuLichenNoise')}
${lichenPigmentSource('glsl')}
`;
