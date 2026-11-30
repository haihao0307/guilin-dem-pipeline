export const LAYERS = [
  {id:'mineral', name:'矿物底色'},
  {id:'weather', name:'风化斑'},
  {id:'mica', name:'云母 / 高光'},
  {id:'grain', name:'细颗粒'}
];

export const QUALITY_PRESETS = [
  {id:'D0',label:'D0 流畅'},
  {id:'D1',label:'D1 清晰'},
  {id:'D2',label:'D2 细看'}
];

export const SHAPE_CONTROLS = [
  {name:'棱角圆化', min:0,max:1,step:.01},
  {name:'切面强度', min:0,max:1,step:.01},
  {name:'收尖程度', min:0,max:1,step:.01},
  {name:'表面起伏', min:0,max:1,step:.01}
];

export const MATERIAL_CONTROLS = [
  {name:'湿润程度',min:0,max:1,step:.01},
  {name:'粗糙度',min:.08,max:1,step:.01},
  {name:'曝光',min:.7,max:1.5,step:.01},
  {name:'细节强度',min:0,max:1,step:.01}
];

function camera(yaw,pitch,distance,lens,target=[0,0,0]) {
  return {yaw,pitch,distance,lens,target};
}

function layerRows(rows) {
  return rows.map(([strength,frequency,cover,seed])=>({strength,frequency,cover,seed}));
}

function rock(id,index,title,seed,shape,scale,baseColor,layers,material,view,note) {
  return {id,index,title,seed,shape,scale,baseColor,layers:layerRows(layers),material,camera:view,
    left:{case:index>4?'iq':id,mode:'teacher'},note};
}

const iqShape = [.28,.67,.38,.51];
const iqScale = [1.03,1,.99];
const iqCamera = camera(.51,.22,3.42,2.02);
const iqLayers = [[.52,7,.5,13],[.18,4,.44,47],[.63,34,.57,71],[.52,58,.63,97]];

export const ROCK_CASES = [
  rock('wet',1,'01 湿石',11,[.22,.65,.65,.50],[1.07,1.12,.96],[.56,.46,.35],
    [[.52,9,.46,17],[.39,4,.42,41],[.75,43,.59,73],[.57,73,.65,91]],
    [.78,.28,1.17,.78],camera(-1.155,.2,2.88,2.12),
    '对照截图的尖端、斜棱、棕灰湿面与连续软影。地面只承担接触阴影。'),
  rock('iq',2,'02 IQ 岩石',23,iqShape,iqScale,[.66,.62,.55],iqLayers,
    [.2,.61,1.09,.68],iqCamera,'观察切面层次、矿物颗粒与高光。后六个练习的默认形体共用这个配方。'),
  rock('volcanic',3,'03 火山岩',39,[.31,.53,.25,.76],[1.05,1.05,1],[.58,.49,.35],
    [[.48,10,.55,17],[.31,5,.45,83],[.24,28,.51,53],[.79,58,.65,41]],
    [.06,.79,1.16,.76],camera(1.20,.28,3.52,2.08),'看轮廓上的孔、内部凹穴和孔壁交接。'),
  rock('analytic',4,'04 解析石头',67,[.18,.66,.31,.38],[1.03,1.03,1],[.68,.65,.57],
    [[.42,9,.63,47],[.21,4,.47,23],[.32,37,.53,31],[.46,63,.59,75]],
    [.1,.65,1.13,.69],camera(1.21,.29,3.65,2.06),'保留断续体块与平裁观察，可同样调节外形、层场与细节。'),
  rock('05',5,'05 云状石灰',23,iqShape,iqScale,[.70,.66,.57],
    [[.57,5,.56,13],[.18,4,.44,47],[.47,34,.57,71],[.55,58,.63,97]],
    [.13,.64,1.08,.65],iqCamera,'看低频云状分区与细颗粒的尺度分离。'),
  rock('06',6,'06 脏污混合',23,iqShape,iqScale,[.58,.49,.39],
    [[.42,8,.49,13],[.68,4,.44,47],[.23,34,.57,71],[.59,58,.63,97]],
    [.27,.69,1.11,.67],iqCamera,'看大面积覆盖和细碎污斑。'),
  rock('07',7,'07 晶格矿物',23,iqShape,iqScale,[.62,.66,.65],
    [[.64,9,.52,13],[.19,4,.44,47],[.68,32,.55,71],[.49,58,.63,97]],
    [.35,.50,1.12,.70],iqCamera,'看晶界遮罩与晶胞内部高光。'),
  rock('08',8,'08 层理岩',23,iqShape,iqScale,[.68,.52,.34],
    [[.57,8,.51,13],[.36,5,.48,47],[.39,34,.57,71],[.45,58,.63,97]],
    [.23,.58,1.08,.68],iqCamera,'看空间层带绕过斜切面的连续性。'),
  rock('09',9,'09 方向划痕',23,iqShape,iqScale,[.48,.50,.52],
    [[.35,7,.52,13],[.14,4,.44,47],[.74,36,.55,71],[.66,64,.61,97]],
    [.48,.32,1.09,.74],iqCamera,'看划痕方向、断续感和高光扩展。'),
  rock('10',10,'10 方向风化',23,iqShape,iqScale,[.68,.53,.38],
    [[.46,8,.50,13],[.56,6,.46,47],[.35,34,.57,71],[.54,58,.63,97]],
    [.16,.66,1.10,.67],iqCamera,'看沿高度方向的变化与表面局部扰动。')
];

export function nextSeed(seed) {
  return (Math.imul(Math.trunc(seed),1664525)+1013904223>>>0)%100000;
}

const clamp = (value,fallback,min,max)=>Number.isFinite(value) ? Math.min(max,Math.max(min,value)) : fallback;
export function normalizeRecipe(base, overrides={}) {
  const input = overrides && typeof overrides === 'object' ? overrides : {};
  const recipe = structuredClone(base);
  recipe.seed = Math.trunc(clamp(input.seed,base.seed,0,99999));
  recipe.shape = base.shape.map((v,i)=>clamp(input.shape?.[i],v,0,1));
  recipe.scale = base.scale.map((v,i)=>clamp(input.scale?.[i],v,.7,1.3));
  recipe.baseColor = base.baseColor.map((v,i)=>clamp(input.baseColor?.[i],v,0,1));
  recipe.material = base.material.map((v,i)=>clamp(input.material?.[i],v,MATERIAL_CONTROLS[i].min,MATERIAL_CONTROLS[i].max));
  recipe.layers = base.layers.map((layer,i)=>{
    const value = input.layers?.[i];
    return {
      strength:clamp(value?.strength,layer.strength,0,1),
      frequency:clamp(value?.frequency,layer.frequency,1,100),
      cover:clamp(value?.cover,layer.cover,0,1),
      seed:Math.trunc(clamp(value?.seed,layer.seed,0,99999))
    };
  });
  return recipe;
}
