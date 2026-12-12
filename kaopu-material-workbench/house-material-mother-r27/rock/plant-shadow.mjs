// The light frame follows the workbench's existing warm source. Only vegetation
// samples this depth texture. It does not alter the studio lights or the rock.
// Poisson kernel from Codevember 05, Theo Tillberg, MIT (codevember-moss.mjs).
import {bindPlantUniforms} from './plant-surface.mjs';
const shadowSize=2048;
export const projection=`
uniform vec4 uPlantShadowX,uPlantShadowY,uPlantShadowZ;
vec3 projectCanopy(vec3 p){
 vec4 q=vec4(p,1.);
 return vec3(dot(q,uPlantShadowX),dot(q,uPlantShadowY),dot(q,uPlantShadowZ));
}`;

export const canopyLight=projection+`
uniform highp sampler2D uCanopy;
uniform float uShadowUnit;
float canopyAt(vec3 p,vec3 n){
  vec3 q=.5+.5*projectCanopy(p+.022*uShadowUnit*n);
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
  const vec2 taps[16]=vec2[16](
    vec2(-.94,0.),vec2(.94,-.4),vec2(-.09,-.93),vec2(.34,.29),
    vec2(-.91,.46),vec2(-.82,-.59),vec2(-.38,.28),vec2(.97,.19),
    vec2(.44,-.97),vec2(.54,.77),vec2(-.26,-.42),vec2(-.49,.9),
    vec2(.14,.69),vec2(.73,-.19),vec2(-.6,-.12),vec2(.1,-.33));
  float lit=0.;
  for(int i=0;i<16;i++){
    float d=texture(uCanopy,q.xy+taps[i]*(5./2048.)).r;
    lit+=smoothstep(-.004,.004,d-(q.z-.002));
  }
  return mix(.45,1.,lit/16.);
}
// ACES RRT/ODT fit used by Three r187. Only the moss goes through this curve.
// The Three license accompanies the hand-painting module.
vec3 mossDisplay(vec3 linearColor){
 const mat3 toAP1=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);
 const mat3 toRGB=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
 vec3 v=toAP1*(max(vec3(0.),linearColor)*(1.1/.6));
 vec3 c=clamp(toRGB*((v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081)),0.,1.);
 return mix(1.055*pow(c,vec3(.41666667))-.055,12.92*c,lessThanEqual(c,vec3(.0031308)));
}`;

export const depthFragment=`#version 300 es
precision highp float;
void main(){}`;
const floorDepth=`#version 300 es
precision highp float;
layout(location=0) in vec3 root;
layout(location=1) in vec4 support;
layout(location=2) in vec4 shape;
${projection}
void main(){
 vec3 p=root+support.xyz*(shape.y+shape.z*.15*shape.x);
 gl_Position=vec4(projectCanopy(p),1.);
}`;

const norm=a=>{const r=Math.hypot(...a)||1;return a.map(v=>v/r);};
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
function shadowSpace([yaw,pitch],origin,radius) {
  const x=Math.cos(yaw)+.1*Math.sin(yaw),y=.6,z=-Math.sin(yaw)+.1*Math.cos(yaw);
  const N=norm([x,y*Math.cos(pitch)+z*Math.sin(pitch),-y*Math.sin(pitch)+z*Math.cos(pitch)]);
  const T=norm(cross(Math.abs(N[1])>.98?[1,0,0]:[0,1,0],N)),B=cross(N,T);
  const row=(axis,scale)=>[...axis.map(t=>t/scale),-axis.reduce((s,v,k)=>s+v*origin[k],0)/scale];
  return {uPlantShadowX:row(T,radius),uPlantShadowY:row(B,radius),uPlantShadowZ:row(N,-2*radius)};
}

export function createCanopy(gl,link){
  const floor=link(gl,floorDepth,depthFragment);
  const fbo=gl.createFramebuffer(),tex=gl.createTexture();
  const prior=gl.getParameter(gl.FRAMEBUFFER_BINDING);
  gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,shadowSize,shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,tex,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER,prior);
  gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
  if(!complete)throw Error('苔层深度纹理不可用');
  let lastFrame='',lastClock=-1,lastRevision=-1;
  return {
    bind(uniforms,info,coat,fronds){
      const axis=uniforms.uKeyAngles;
      const axes=axis.join(','),clock=uniforms.uKaopuFxTime;
      const projection=shadowSpace(axis,info.centre,info.unit*2.14);
      Object.assign(uniforms,projection,{uCanopy:6,uShadowUnit:info.unit});
      const moving=uniforms.uKaopuMossWind>0&&Math.abs(clock-lastClock)>.18;
      gl.activeTexture(gl.TEXTURE6);
      if(coat.version!==lastRevision||axes!==lastFrame||moving){
        const saved=gl.getParameter(gl.FRAMEBUFFER_BINDING);
        gl.bindTexture(gl.TEXTURE_2D,null);
        gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
        gl.viewport(0,0,shadowSize,shadowSize);
        try{
          gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.useProgram(floor.program);bindPlantUniforms(gl,floor.fields,uniforms);
          coat.cast();fronds.cast(uniforms);
          lastRevision=coat.version;lastFrame=axes;lastClock=clock;
        }finally{
          gl.bindFramebuffer(gl.FRAMEBUFFER,saved);
          gl.viewport(0,0,uniforms.iResolution[0],uniforms.iResolution[1]);
        }
      }
      gl.bindTexture(gl.TEXTURE_2D,tex);gl.activeTexture(gl.TEXTURE0);
    },
    dispose(){gl.deleteTexture(tex);gl.deleteFramebuffer(fbo);gl.deleteProgram(floor.program);},
  };
}

