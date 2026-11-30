import {coldStudies} from './geography-cold-studies-r06.mjs';

// Both source fragments were supplied in chat. Original post attribution is unverified.
export const newStudies = {
  "deepSpin": {
    "name": "深旋分形",
    "english": "Deep Spin Fractal",
    "high": true,
    "source": "for(float i,g,e,s;++i<139.;){vec3 p=vec3((FC.xy-.5*r)/r*.1+vec2(0,1.18),g-1.4);p.zx*=rotate2D(t*.3-9.);s=1.;for(int i;i++<26;p=vec3(.33,4,-.64)-abs(abs(p)*e-vec3(2.7,3.95+e*.15,3.5-g)))s*=e=5./dot(p,p*.5);g+=p.y/s;s=log(s)*g+g;o.rgb+=.01-hsv(e/i-.38,p.y*.4,s/1e3);}",
    "cameraSource": "for(float i,g,e,s;++i<139.;){vec3 p=vec3((FC.xy-.5*r)/r*.1+vec2(0,1.18),g-1.4);if(uGeoOn>.5){vec3 eye=vec3(0.,1.18,-1.4);p=eye+uGeoOffset+geoLens(p-eye);}\np.zx*=rotate2D(t*.3-9.);s=1.;for(int i;i++<26;p=vec3(.33,4,-.64)-abs(abs(p)*e-vec3(2.7,3.95+e*.15,3.5-g)))s*=e=5./dot(p,p*.5);g+=p.y/s;s=log(s)*g+g;o.rgb+=.01-hsv(e/i-.38,p.y*.4,s/1e3);}",
    "travel": [
      0.8,
      0.6,
      3.5
    ],
    "stride": 0.055,
    "sourceNote": "原文末尾的 s; 已原样存档。运行时跳过这条循环外的无效语句。"
  },
  "tilted": {
    "name": "斜轴分形",
    "english": "Tilted Fractal",
    "high": true,
    "source": "for(float i,g,e,s;++i<99.;){vec3 p=vec3((FC.xy-.5*r)/r.y*4.+vec2(0,1),g-6.)*rotate3D(6.,vec3(9,0,1));p.xz*=rotate2D(t*.3);s=3.;for(int i;i++<19;p=vec3(0,4.03,-1)-abs(abs(p)*e-vec3(3,4.05,3)))s*=e=7.5/dot(p,p*.47);g+=3.*p.y/s*.3;s=log2(s)-g;o.rgb+=hsv(.5*e,.5,s/7e2);}",
    "cameraSource": "for(float i,g,e,s;++i<99.;){vec3 p=vec3((FC.xy-.5*r)/r.y*4.+vec2(0,1),g-6.);if(uGeoOn>.5){vec3 eye=vec3(0.,1.,-6.);p=eye+uGeoOffset+geoLens(p-eye);}\np*=rotate3D(6.,vec3(9,0,1));p.xz*=rotate2D(t*.3);s=3.;for(int i;i++<19;p=vec3(0,4.03,-1)-abs(abs(p)*e-vec3(3,4.05,3)))s*=e=7.5/dot(p,p*.47);g+=3.*p.y/s*.3;s=log2(s)-g;o.rgb+=hsv(.5*e,.5,s/7e2);}",
    "travel": [
      3,
      2,
      6
    ],
    "stride": 0.14
  }
};
newStudies.tilted.library=coldStudies.globe.library;

