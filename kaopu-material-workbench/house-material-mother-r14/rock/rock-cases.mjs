const records = [
  ['wet', '01 湿石', 203, 'wet-studio.frag', '九球切面与湿膜'],
  ['iq', '02 切面岩', 307, 'iq-studio.frag', '种子切面与矿物层'],
  ['volcanic', '03 火山岩', 419, 'volcanic-studio.frag', '种子孔洞域与多孔体积'],
  ['analytic', '04 解析石头', 523, 'analytic-studio.frag', '种子噪声域与解析梯度'],
  ['05', '05 云状石灰', 617, 'iq-study.frag', '种子切面与云状色阶'],
  ['06', '06 脏污混合', 733, 'iq-study.frag', '种子切面与双尺度遮罩'],
  ['07', '07 晶格矿物', 839, 'iq-study.frag', '种子切面与晶格边缘'],
  ['08', '08 层理岩', 947, 'iq-study.frag', '种子切面与层理造波'],
  ['09', '09 磨损高光', 1061, 'iq-study.frag', '种子切面与磨痕高光'],
  ['10', '10 方向风化', 1171, 'iq-study.frag', '种子切面与方向风化'],
];

export const rockCases = Object.freeze(Object.fromEntries(records.map(([id,name,seed,kernel,field])=>[
  id,Object.freeze({id,name,seed,kernel,field,study:kernel==='iq-study.frag'}),
])));

export function caseSeed(id) {
  return rockCases[id]?.seed;
}

const orientations = [
  [1,0,0,0,1,0,0,0,1],
  [.90,.13,.03,-.23,1.09,.16,.05,-.08,1.07],
  [.82,-.12,.06,.13,1.30,-.09,-.07,.10,1],
];
const profiles = new Map();

function multiplyColumns(left,right) {
  return [0,3,6].map(column=>[0,1,2].map(row=>
    left[row]*right[column]+left[row+3]*right[column+1]+left[row+6]*right[column+2]));
}

export function geometryUniforms(record,variant) {
  const key = `${record.id}:${variant}`;
  if (profiles.has(key)) return profiles.get(key);
  let state=record.seed;
  const signed = () => {
    state = (Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296*2-1;
  };
  const seedBasis = [
    .99+.13*signed(),.15*signed(),.10*signed(),
    .12*signed(),1+.16*signed(),.14*signed(),
    .10*signed(),.10*signed(),1+.12*signed(),
  ];
  const [first,second,third] = multiplyColumns(seedBasis,orientations[variant]??orientations[1]);
  const domain = [.29*signed(),.27*signed(),.29*signed()];
  const values = {
    uKaopuObjectSeed:record.seed,uKaopuSeedBasis0:first,uKaopuSeedBasis1:second,uKaopuSeedBasis2:third,
    uKaopuSeedDomain:domain,
  };
  if (record.id==='wet') {
    values['uKaopuWetCuts[0]']=Array.from({length:9},()=>[.18*signed(),.18*signed(),.18*signed(),.11*signed()]).flat();
  }
  Object.freeze(values);
  profiles.set(key,values);
  return values;
}
