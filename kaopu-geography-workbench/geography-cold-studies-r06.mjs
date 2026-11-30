// Fractal Globe source post: https://x.com/YoheiNishitsuji/status/1923362809569837131
// rotate3D uses the FragCoord import convention; source strings remain as supplied.
export const coldStudies = {
  "spinVariant": {
    "name": "旋折变体",
    "english": "Spin-Fold Variant",
    "high": true,
    "source": "p=vec3((FC.xy-.5*r)/r.x*.5+vec2(0,1.3),g-1.);p.zx*=rotate2D(t*.5+1.);s=1.8;for(int i;i++<18;p=vec3(0,4,.7)-abs(abs(p)*e-vec3(2.3,3.98+e*.12,4)))s*=e=5.4/dot(p,p*.5);g+=p.y/s;s=log2(s)+g*g;o.rgb+=.016-hsv(.25/p.y,p.z*.1,s/1e3);}",
    "cameraSource": "for(float step=0.,g=0.,e=0.,s=0.;++step<65.;){vec3 p;p=vec3((FC.xy-.5*r)/r.x*.5+vec2(0,1.3),g-1.);if(uGeoOn>.5)p=geoLens(p)+uGeoOffset;\np.zx*=rotate2D(t*.5+1.);s=1.8;for(int i;i++<18;p=vec3(0,4,.7)-abs(abs(p)*e-vec3(2.3,3.98+e*.12,4)))s*=e=5.4/dot(p,p*.5);g+=p.y/s;s=log2(s)+g*g;o.rgb+=.016-hsv(.25/p.y,p.z*.1,s/1e3);}",
    "travel": [
      2,
      1.5,
      4
    ],
    "stride": 0.15,
    "sourceNote": "原文从循环内部开始。运行补全参照目录中的旋折分形，使用 64 次外层迭代及零初始化。"
  },
  "globe": {
    "name": "分形球",
    "english": "Fractal Globe",
    "high": true,
    "source": "for(float i,g,e,s;++i<99.;){vec3 p=vec3((FC.xy-.5*r)/r.y*4.+vec2(0,1),g-6.)*rotate3D(3.,vec3(0,9,-3));p.xz*=rotate2D(t*.3);s=6.;for(int i;i++<12;p=vec3(0,4.03,-1)-abs(abs(p)*e-vec3(3,4,3)))s*=e=7.5/dot(p,p*.47);g+=p.y*p.y/s*.3;s=log2(s)-g*.8;o.rgb+=hsv(.5,.1,s/7e2);}",
    "cameraSource": "for(float i,g,e,s;++i<99.;){vec3 p=vec3((FC.xy-.5*r)/r.y*4.+vec2(0,1),g-6.);if(uGeoOn>.5)p=geoLens(p)+uGeoOffset;p*=rotate3D(3.,vec3(0,9,-3));p.xz*=rotate2D(t*.3);s=6.;for(int i;i++<12;p=vec3(0,4.03,-1)-abs(abs(p)*e-vec3(3,4,3)))s*=e=7.5/dot(p,p*.47);g+=p.y*p.y/s*.3;s=log2(s)-g*.8;o.rgb+=hsv(.5,.1,s/7e2);}",
    "library": "mat3 rotate3D(float angle, vec3 axis) {\n  vec3 a=normalize(axis);\n  float s=sin(angle), c=cos(angle), r=1.-c;\n  return mat3(a.x*a.x*r+c,a.y*a.x*r+a.z*s,a.z*a.x*r-a.y*s,\n    a.x*a.y*r-a.z*s,a.y*a.y*r+c,a.z*a.y*r+a.x*s,\n    a.x*a.z*r+a.y*s,a.y*a.z*r-a.x*s,a.z*a.z*r+c);\n}",
    "travel": [
      3,
      2,
      6
    ],
    "stride": 0.15,
    "sourceHref": "https://x.com/YoheiNishitsuji/status/1923362809569837131"
  },
  "glow": {
    "name": "折叠流光",
    "english": "Folded Glow",
    "high": true,
    "source": "for(float i,g,e,s;++i<99.;o.rgb+=hsv(s/15.,.2,s/9e2)){vec3 p=vec3((FC.xy-.5*r)/r.y+vec2(0,.5),g-.5);p.xz*=rotate2D(t*.3);s=2.;for(int i;i++<8;p=vec3(2,4,2)-abs(abs(p)*e-vec3(6,4,3)))s*=e=dot(1.05,7./dot(p,p));g+=2e-4+min(length(p),p.y)/s;s=log(s);}",
    "cameraSource": "for(float i,g,e,s;++i<99.;o.rgb+=hsv(s/15.,.2,s/9e2)){vec3 p=vec3((FC.xy-.5*r)/r.y+vec2(0,.5),g-.5);if(uGeoOn>.5)p=geoLens(p)+uGeoOffset;\np.xz*=rotate2D(t*.3);s=2.;for(int i;i++<8;p=vec3(2,4,2)-abs(abs(p)*e-vec3(6,4,3)))s*=e=dot(1.05,7./dot(p,p));g+=2e-4+min(length(p),p.y)/s;s=log(s);}",
    "travel": [
      2,
      1.5,
      4
    ],
    "stride": 0.15
  }
};

