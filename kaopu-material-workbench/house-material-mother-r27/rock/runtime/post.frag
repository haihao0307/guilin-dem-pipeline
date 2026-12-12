#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform vec2 uTexel;
uniform float uSpatialWeight;
out vec4 color;
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
uniform highp sampler2D uReliefDepth;
uniform vec2 uPlantLens;
float eyeDistance(vec2 uv){
 float d=texture(uReliefDepth,uv).r;
 return (.041*26.)/(26.-d*(26.-.041));
}
// Screen-space ambient visibility from pairs of local horizons. A slope with
// no neighbours above it cancels out, whereas an inner fork catches shade.
float canopyAO(vec2 uv){
 float z=eyeDistance(uv);
 if(z>=25.99)return 1.;
 float scale=2.*z*uTexel.y/max(.001,uPlantLens.x);
 float span=clamp(.098*uPlantLens.y/scale,3.,68.);
 float integral=0.;
 for(int line=0;line<4;line++){
   float phi=.7853981634*(float(line)+.15);
   vec2 axis=vec2(cos(phi),sin(phi))*uTexel;
   vec2 horizon=vec2(-1.);
   for(int k=0;k<4;k++){
     float ratio=float(k)/3.;
     float pixels=1.35+(span-1.35)*ratio*ratio;
     vec2 delta=axis*pixels;
     vec2 dz=z-vec2(eyeDistance(uv+delta),eyeDistance(uv-delta));
     vec2 angle=dz*inversesqrt(vec2(pixels*pixels*scale*scale)+dz*dz);
     vec2 far=1.-smoothstep(.065*uPlantLens.y,.23*uPlantLens.y,abs(dz));
     horizon=max(horizon,mix(vec2(-.12),angle,far));
   }
   integral+=clamp((horizon.x+horizon.y)*.5-.065,0.,1.);
 }
 float blocked=clamp(.25*integral,0.,1.);
 return sqrt(max(.14,1.-.90*blocked));
}


void main(){vec2 uv=gl_FragCoord.xy*uTexel;vec3 c=texture(uScene,uv).rgb,n=texture(uScene,uv+vec2(0.,uTexel.y)).rgb,s=texture(uScene,uv-vec2(0.,uTexel.y)).rgb,e=texture(uScene,uv+vec2(uTexel.x,0.)).rgb,w=texture(uScene,uv-vec2(uTexel.x,0.)).rgb;float lo=min(luma(c),min(min(luma(n),luma(s)),min(luma(e),luma(w)))),hi=max(luma(c),max(max(luma(n),luma(s)),max(luma(e),luma(w))));float edge=smoothstep(9./255.,47./255.,hi-lo);color=vec4(mix(c,(n+s+e+w)*.25,edge*uSpatialWeight),1.);
  // Alpha is a temporary coverage mask in the intermediate colour target.
  // The opaque rock and the studio background bypass the vegetation pass.
  if(uPlantLens.y>0.) {
    float mask=1.-texture(uScene,uv).a;
    if(mask>.001)color.rgb*=mix(1.,canopyAO(uv),mask);
  }
}
