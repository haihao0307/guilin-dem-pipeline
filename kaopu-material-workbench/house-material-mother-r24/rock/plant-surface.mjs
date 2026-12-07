import {replaceOnce} from './source-patch.mjs';
import {lichenGLSL} from '../lichen-layer.mjs';

const support = {
  'analytic-studio.frag': {
    hit: 'if(hit.x>0.){vec3 pos=ro+hit.x*rd;',
    depth: 'kaopuStoreDepth(ro,rd,hit.x);',
    shade: 'color=studioShade(m,pos,nor,-rd);',
    contact: 'color*=kaopuGroundContact(pos); color+=kaopuBoardBounce(m.baseColor,nor,m.occlusion);',
    material: 'SurfaceSample m=studioMaterial(pos,nor,hit.y);',
    lichen: 'float rind=kaopuRockLichen(pos,nor,m.baseColor,rd); m.roughness=mix(m.roughness,.93,rind);',
    field: 'map(p).x',
    trace: 'float distance = interesect(ro,rd).x;',
    exclude: '',
    output: 'outputColor',
  },
  'wet-studio.frag': {
    hit: 'bool hit = uKaopuShadowOnly > .5 ? t < 9. : t < 3.5 && p.y > -.887;',
    depth: 'if(hit) kaopuStoreDepth(ro,rd,t);',
    shade: 'vec3 linear=wetStudioLight(m,p,n,v);',
    contact: 'linear*=kaopuGroundContact(p); linear+=kaopuBoardBounce(m.baseColor,n,m.occlusion);',
    material: 'SurfaceSample m=evaluateMaterial(p,n,cavity);',
    lichen: 'float rind=kaopuRockLichen(p,n,m.baseColor,rd); m.roughness=mix(m.roughness,.96,smoothstep(.09,.78,rind)); m.coat*=mix(1.,.10,smoothstep(.09,.75,rind));',
    field: 'surfaceField(p)',
    trace: 'vec3 point; float distance = traceSurface(ro,rd,point);',
    exclude: 'if(uKaopuShadowOnly<.5 && point.y<-.884) distance=-1.;',
    output: 'outColor',
  },
  'iq-studio.frag': {
    hit: 'vec3 pos = ro + t*rd;',
    depth: 'kaopuStoreDepth(ro,rd,t);',
    shade: 'col += 0.01*mate_alb*(1.0-o)*(0.5-0.5*nor.y);',
    contact: 'col*=kaopuGroundContact(pos); col+=kaopuBoardBounce(mate_alb,nor,o);',
    material: 'vec3 mate_alb = layeredBase(opos,onor,layerMasks)*uTone;',
    lichen: 'kaopuRockLichen(pos,nor,mate_alb,rd);',
    field: 'map(p,1.,iTime).x',
    trace: 'float distance = intersect(ro,rd,1.,iTime).x;',
    exclude: '',
    output: 'fragColor',
  },
  'volcanic-studio.frag': {
    hit: 'if(hit.x>0.){vec3 pos=ro+hit.x*rd;',
    depth: 'kaopuStoreDepth(ro,rd,hit.x);',
    shade: 'color=studioShade(m,pos,nor,-rd);',
    contact: 'color*=kaopuGroundContact(pos); color+=kaopuBoardBounce(m.baseColor,nor,m.occlusion);',
    material: 'SurfaceSample m=studioMaterial(pos,nor,hit.y);',
    lichen: 'float rind=kaopuRockLichen(pos,nor,m.baseColor,rd); m.roughness=mix(m.roughness,.96,smoothstep(.09,.78,rind)); m.coat*=mix(1.,.10,smoothstep(.09,.75,rind));',
    field: 'map(p).x',
    trace: 'float distance = studioHit(ro,rd).x;',
    exclude: '',
    output: 'outputColor',
  },
};

support['iq-study.frag']={...support['iq-studio.frag']};

export const plantNear = .041;
export const plantFar = 26;
const main = /void main\(\)/;

export function patchPlantDepth(source, file) {
  const carrier = support[file];
  if (!carrier) return source;
  const plate = {
    'wet-studio.frag':'-1.36,.95',
    'volcanic-studio.frag':'-2.10,1.17',
    'analytic-studio.frag':'-4.05,2.',
  }[file] ?? '-.91*uShapeScale.y,.82*max(uShapeScale.x,uShapeScale.z)';
  const depth = `
uniform vec3 uKaopuLichen;
uniform float uKaopuLichenThickness;
${lichenGLSL}
float kaopuRockDepth = 1.;
void kaopuStoreDepth(vec3 ro,vec3 rd,float distance);

${file==='wet-studio.frag'?'vec3 fieldNormal(vec3 p);':''}

float kaopuLichenHeight(vec3 point,float footprint,float scale) {
  return kaopuLichen(point,uKaopuLichen,footprint).w*scale;
}

float kaopuRockLichen(inout vec3 p,inout vec3 normal,inout vec3 color,vec3 ray) {
  if (uKaopuLichen.x<=0.) return 0.;
  float footprint=studioFootprint(p);
  vec4 crust=kaopuLichen(p,uKaopuLichen,footprint);
  if (crust.x<.001) return 0.;
  float thickness=uKaopuLichenThickness;
  float scale=thickness*(.61+.39*thickness);
  vec3 pigment=kaopuLichenPigment(crust);
  if (scale>.001) {
    vec3 surface=${file==='wet-studio.frag'?'fieldNormal(p)':'normal'};
    float facing=max(0.,dot(surface,-ray));
    float grazing=smoothstep(.085,.38,facing);
    vec3 walk=-ray-surface*facing;
    float projection=grazing/max(.25,facing);
    float travel=min(.051,crust.w*scale*projection);
    // Solve locally on the tangent chart using the same field for hit and colour.
    for(int i=0;i<2;i++) {
      float next=kaopuLichenHeight(p+walk*travel,footprint,scale)*projection;
      travel=mix(travel,min(.051,next),.54);
    }
    vec3 q=p+walk*travel;
    crust=kaopuLichen(q,uKaopuLichen,footprint);
    float rise=crust.w*scale;
    vec3 side=normalize(cross(surface,abs(surface.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.)));
    vec3 forward=cross(surface,side);
    float span=clamp(footprint*.95,.0011,.013);
    float across=kaopuLichenHeight(q+forward*span,footprint,scale)-rise;
    float along=kaopuLichenHeight(q+side*span,footprint,scale)-rise;
    vec3 gradient=(side*along+forward*across)/span;
    gradient*=min(1.,1.63/max(length(gradient),.001));
    normal=normalize(mix(normal,surface,.60*crust.x*smoothstep(.0006,.007,rise))-gradient);
    p-=ray*travel;
    kaopuStoreDepth(uCameraOrigin,ray,length(p-uCameraOrigin));
    pigment=kaopuLichenPigment(crust);
    float lip=smoothstep(.001,.013,rise);
    pigment*=mix(1.,.71+.44*lip,smoothstep(0.,.49,thickness));
  }
  color=mix(color,pigment,.93*crust.x);
  return crust.x;
}
vec3 kaopuBoardBounce(vec3 base,vec3 normal,float ao) {
  float bounce=.045+.25*pow(clamp(.53-.47*normal.y,0.,1.),1.55);
  return base*bounce*(.58+.42*ao)*vec3(1.02,1.,.95);
}
uniform vec2 uPlantContact;
uniform vec4 uPlantGreenBases[12],uPlantGoldBases[5];

float kaopuGroundContact(vec3 p) {
  if(max(uPlantContact.x,uPlantContact.y)<=0.) return 1.;
  float dark=0.;
  if(uPlantContact.x>0.){
    for(int i=0;i<12;i++){
      vec4 bed=uPlantGreenBases[i];
      if(bed.w<=0.) break;
      float range=length(p-bed.xyz)/bed.w;
      float edge=mix(.24,.99,sqrt(uPlantContact.x));
      dark=max(dark,.38*(1.-smoothstep(edge-.18,edge+.27,range)));
    }
  }
  if(uPlantContact.y>0.){
    for(int i=0;i<5;i++){
      vec4 bed=uPlantGoldBases[i];
      if(bed.w<=0.) break;
      float range=length(p+vec3(.060,.013,.016)-bed.xyz)/bed.w;
      float edge=mix(.25,.98,sqrt(uPlantContact.y));
      dark=max(dark,.43*(1.-smoothstep(edge-.24,edge+.31,range)));
    }
  }
  return 1.-dark;
}
void kaopuStoreDepth(vec3 ro,vec3 rd,float distance) {
  vec3 forward=normalize(uCameraTarget-ro);
  float z=max(${plantNear},dot(forward,rd)*distance);
  kaopuRockDepth=min(kaopuRockDepth,(${plantFar}.0/(${plantFar}.0-${plantNear}))*(1.-${plantNear}/z));
}`;
  const anchor = 'float studioFootprint(vec3 p){return max(.0001,length(p-uCameraOrigin)/(iResolution.y*uCameraLens*max(uInspectZoom,.35)));}';
  const first = replaceOnce(source,anchor,anchor+'\n'+depth+'\n',file+' 植株深度');
  const hit = replaceOnce(first,carrier.hit,carrier.hit+'\n    '+carrier.depth+'\n',file+' 植株深度');
  const lichen = replaceOnce(hit,carrier.material,carrier.material+carrier.lichen,file+' 地衣');
  const shaded = replaceOnce(lichen,carrier.shade,carrier.shade+carrier.contact,file+' 植株根部接触遮蔽');
  return shaded.replace(main,'void kaopuColorMain()')+`
vec3 kaopuInspectionBoard(vec3 color,vec3 ro,vec3 rd,float planeY,float span) {
  if(rd.y>=-.008 || ro.y<=planeY) return color;
  vec2 point=(ro+rd*((planeY-ro.y)/rd.y)).xz/span;
  vec2 edge=abs(point)-vec2(1.72,1.25);
  float distance=length(max(edge,0.))+min(max(edge.x,edge.y),0.)-.29;
  float board=1.-smoothstep(-.04,.055,distance);
  float shadow=.30*exp(-3.9*dot(point,point))+.12*exp(-10.*dot(point,point));
  vec3 surface=vec3(.53,.55,.54)*(1.-shadow);
  return mix(color,surface,board*smoothstep(.008,.06,-rd.y));
}
void main(){
  kaopuColorMain();
  if(kaopuRockDepth>=1. && uKaopuShadowOnly>.5) {
    ${carrier.output}.rgb=kaopuInspectionBoard(${carrier.output}.rgb,uCameraOrigin,studioRay(gl_FragCoord.xy),${plate});
  }
  gl_FragDepth=clamp(kaopuRockDepth,0.,1.);
}
`;
}

export function plantSamplerSource(source, file) {
  const carrier = support[file];
  if (!carrier) throw Error('未定义植株载体 '+file);
  return source.replace(main,'void kaopuColorOnly()')+`
uniform float uRootResolution,uRootExtent;

float kaopuSupport(vec3 p) {return ${carrier.field};}
vec3 kaopuRootNormal(vec3 p) {
  vec2 s=vec2(.009,-.009);
  return normalize(s.xyy*kaopuSupport(p+s.xyy)+s.yyx*kaopuSupport(p+s.yyx)
    +s.yxy*kaopuSupport(p+s.yxy)+s.xxx*kaopuSupport(p+s.xxx));
}
vec2 kaopuRootJitter(ivec2 px,int face) {
  uint h=uint(px.x)*1597334677u ^ uint(px.y)*3812015801u ^ uint(face+1)*2798796415u;
  h=(h^(h>>16u))*2246822519u; h=(h^(h>>13u))*3266489917u; h=h^(h>>16u);
  return vec2(float(h&65535u),float(h>>16u))/65536.-.5;
}
vec2 kaopuOct(vec3 n) {
  n/=abs(n.x)+abs(n.y)+abs(n.z);
  vec2 signs=vec2(n.x<0.?-1.:1.,n.y<0.?-1.:1.);
  return .5+.5*(n.z>=0.?n.xy:(1.-abs(n.yx))*signs);
}
void main() {
  ${carrier.output}=vec4(0.);
  ivec2 pixel=ivec2(gl_FragCoord.xy);
  int res=int(uRootResolution);
  int axis=pixel.x/res;
  int side=pixel.y/res;
  ivec2 cell=ivec2(pixel.x-axis*res,pixel.y-side*res);
  vec2 uv=(((vec2(cell)+.5+.83*kaopuRootJitter(cell,axis+side*3))/uRootResolution)*2.-1.)*uRootExtent;
  float eye=uRootExtent+.50;
  float plane=side==0?eye:-eye;
  vec3 ro=axis==0?vec3(plane,uv.x,uv.y):axis==1?vec3(uv.x,plane,uv.y):vec3(uv.x,uv.y,plane);
  vec3 rd=vec3(0.); rd[axis]=side==0?-1.:1.;
  ${carrier.trace}
  ${carrier.exclude}
  if(distance<=0.||distance>=2.*eye) return;
  float nominal=distance;
  for(int pass=0;pass<2;pass++){
    vec3 p=ro+rd*distance;
    float field=kaopuSupport(p);
    if(abs(field)<.00019) break;
    float slope=(kaopuSupport(p+rd*.0025)-field)/.0025;
    if(slope>-.101) break;
    distance-=clamp(field/slope,-.009,.009);
  }
  vec3 root=ro+rd*distance;
  if(abs(kaopuSupport(root))>.0035||abs(nominal-distance)>.017) return;
  vec3 normal=kaopuRootNormal(root);
  vec3 a=abs(normal);
  int primary=a.x>=a.y&&a.x>=a.z?0:a.y>=a.z?1:2;
  if(primary!=axis||dot(normal,rd)>-.42) return;
  float code=round(clamp(distance/(2.*eye),0.,1.)*65533.)+1.;
  ${carrier.output}=vec4(floor(code/256.)/255.,mod(code,256.)/255.,kaopuOct(normal));
}
`;
}

export function bindPlantUniforms(gl, fields, values) {
  for (const [name,type,location] of fields) {
    const value = values[name];
    if (value === undefined) continue;
    switch (type) {
      case gl.FLOAT: gl.uniform1f(location,value); break;
      case gl.INT:
      case gl.BOOL: gl.uniform1i(location,value); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(location,value); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(location,value); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(location,value); break;
    }
  }
}

function jitter(x,y,face) {
  let hash = Math.imul(x,1597334677) ^ Math.imul(y,3812015801) ^ Math.imul(face+1,2798796415);
  hash = Math.imul(hash ^ (hash>>>16),2246822519);
  hash = Math.imul(hash ^ (hash>>>13),3266489917);
  hash ^= hash>>>16;
  return [((hash&65535)/65536-.5)*.83,((hash>>>16)/65536-.5)*.83];
}

function octNormal(x,y) {
  x = x/255*2-1;
  y = y/255*2-1;
  const z=1-Math.abs(x)-Math.abs(y);
  const tail=Math.max(0,-z);
  x+=x>=0?-tail:tail;
  y+=y>=0?-tail:tail;
  const inverse=1/Math.hypot(x,y,z);
  return [x*inverse,y*inverse,z*inverse];
}

function decodeRoots(bytes,res,extent) {
  const result=[];
  const width=res*3;
  const eye=extent+.5;
  for (let y=0;y<res*2;y++) {
    const side=Math.floor(y/res);
    const row=y%res;
    const signedEye=side===0?eye:-eye;
    for (let x=0;x<width;x++) {
      const i=4*(y*width+x);
      const code=bytes[i]*256+bytes[i+1];
      if (!code) continue;
      const axis=Math.floor(x/res);
      const column=x%res;
      const [jx,jy]=jitter(column,row,axis+side*3);
      const u=((column+.5+jx)/res*2-1)*extent;
      const v=((row+.5+jy)/res*2-1)*extent;
      const d=(code-1)/65533*(2*eye);
      const a=signedEye*(1-d/eye);
      const point=axis===0?[a,u,v]:axis===1?[u,a,v]:[u,v,a];
      result.push({point,normal:octNormal(bytes[i+2],bytes[i+3]),index:y*width+x,topExposed:axis===1&&side===0});
    }
  }
  return result;
}

export async function samplePlantSurface(gl,programs,name,values,{resolution,extent},valid) {
  const width=resolution*3,height=resolution*2;
  const framebuffer=gl.createFramebuffer();
  const texture=gl.createTexture();
  let fence;
  try {
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,width,height);
    const previous=gl.getParameter(gl.FRAMEBUFFER_BINDING);
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('植株落点缓冲未完成');
      gl.viewport(0,0,width,height);
      gl.disable(gl.DEPTH_TEST);
      const fields=programs.use(name);
      bindPlantUniforms(gl,fields,{...values,iResolution:[resolution,resolution,1],
        uRootResolution:resolution,uRootExtent:extent});
      const dither=gl.isEnabled(gl.DITHER);
      gl.disable(gl.DITHER);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(dither) gl.enable(gl.DITHER);
      fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      gl.flush();
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER,previous);
    }
    if (fence) {
      while (gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED) {
        if (!valid()||gl.isContextLost()) return null;
        await new Promise(resolve=>setTimeout(resolve,24));
      }
    }
    if (!valid()||gl.isContextLost()) return null;
    const bytes=new Uint8Array(width*height*4);
    const beforeRead=gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    try {gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);}
    finally {gl.bindFramebuffer(gl.FRAMEBUFFER,beforeRead);}
    return decodeRoots(bytes,resolution,extent);
  } finally {
    if(fence) gl.deleteSync(fence);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(texture);
  }
}
