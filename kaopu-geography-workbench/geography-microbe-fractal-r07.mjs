// GLSL source supplied through #つぶやきGLSL. Author and original post remain unverified.
const source = "for(float i,g,e,s;++i<99.;){vec3 p=vec3((FC.xy-.5*r)/r.y*2.+vec2(0,1.45),g-1.);p.xz*=rotate2D(t*.4);s=1.;for(int i;i++<22;p=vec3(0,3.94,-.7)-abs(abs(p)*e-vec3(2,3.96+e*.07,3.7)))s*=e=5./dot(p,p*.41);g+=p.y/s;s=log(s)-g*.1;o.rgb+=.01-hsv(.72,p.y*.4+.1,s/1e3);}";

export const microbe = {
  name: '显微分形',
  english: 'Microbe Fractal',
  high: true,
  travel: [2, 1.65, 4],
  stride: .14,
  source,
  cameraSource: source.replace(
    'p.xz*=rotate2D(t*.4);',
    `if(uGeoOn>.5){
      p=geoLens(p)+uGeoOffset;
    }
    p.xz*=rotate2D(t*.4);`
  )
};

