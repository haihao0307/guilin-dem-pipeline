// Source supplied in #つぶやきGLSL. The estimator is credited to yonatan
// in https://jbaker.graphics/writings/DEC.html; whole-snippet authorship is unconfirmed.
const source = "for(float i,e,g,v,u;i++<80.;){vec3 p=vec3((.5*r-FC.xy)/r.y*g,g-4.);p.xz*=rotate2D(t*.2);e=v=2.;for(int j;j++<12;j>3?e=min(e,length(p.xz+length(p)/u*.557)/v),p.xz=abs(p.xz)-.7,p:p=abs(p)-.9)v/=u=dot(p,p),p/=u,p.y=1.7-p.y;g+=e;o.rgb+=.01-hsv(-.4/u,.3,.02)/exp(e*60.);}";

export const crystalFold = {
  name: '折晶迷阵',
  english: 'Crystal Fold',
  high: true,
  travel: [2, 1.8, 5],
  stride: .14,
  source,
  cameraSource: source
    .replace('for(float i,e,g,v,u;', 'for(float i=0.,e=0.,g=0.,v=0.,u=0.;')
    .replace('for(int j;', 'for(int j=0;')
    .replace('p.xz*=rotate2D(t*.2);', `
    if(uGeoOn>.5) {
      vec3 originalEye=vec3(0.,0.,-4.);
      p=originalEye+uGeoOffset+geoLens(p-originalEye);
    }
    p.xz*=rotate2D(t*.2);`)
};

