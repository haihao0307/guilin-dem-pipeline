import {terrainStudies} from './geography-terrain-studies-r11.mjs';
const prior=terrainStudies.cloudFlight;
const comparison=`
float flightNoise(vec2 uv){
  bool own=uGeoNoiseCompare==1||(uGeoNoiseCompare==2&&gl_FragCoord.x>=iResolution.x*.5);
  return own?textureLod(iChannel1,uv,0.).x:textureLod(iChannel0,uv,0.).x;
}
`;
const shader=prior.shader.replace('float noise(in vec3 x){',comparison+'float noise(in vec3 x){')
  .replace('textureLod(iChannel0,uv1,0.0).x','flightNoise(uv1)')
  .replace('textureLod(iChannel0,uv2,0.0).x','flightNoise(uv2)');
export const cloudFlight={...prior,shader,compareNoise:true,
  sourceNote:'原预览匹配 64×64 · 采样设置按档案常见参数恢复 · R11 自有噪波可同屏对照',
  channels:{'0':{"url": "https://raw.githubusercontent.com/brisingre/shadertoy-media/b18a7804be115128b3ec858d8397f875c5424530/media/a/0a40562379b63dfb89227e6d172f39fdce9022cba76623f1054a2c83d6c0ba5d.png", "sha256": "89977181642088a740b4279f5a1a45d879013d2f96166ab9a7a4d46ca57ba283", "flipY": true},'1':prior.channels['0']}
};
