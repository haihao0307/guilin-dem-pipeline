// Rock carrier candidates. Coefficients are authored shape parameters in
// object-local units. There are no input meshes, texture files or scan samples.
const forms = [
  {
    id: "laminated-boulder",
    scale: [1.17, 0.84, 1.0],
    seed: 41,
    shear: -0.17,
    taper: 0.21,
    planes: [
      [[0.68, 0.71, 0.25], 0.93],
      [[-0.68, -0.16, 0.72], 0.96],
      [[0.31, -0.56, 0.78], 0.84],
      [[0.19, 0.96, -0.22], 0.74],
      [[-0.68, 0.55, -0.51], 0.91],
      [[-0.13, -0.94, -0.32], 0.71],
      [[-0.63, -0.72, 0.29], 0.78],
    ],
    color: ["#353c3d", "#6d7066", "#8b8a7b"],
  },
  {
    id: "split-granite",
    scale: [0.86, 1.16, 0.94],
    seed: 137,
    shear: 0.12,
    taper: -0.12,
    planes: [
      [[0.37, 0.89, 0.33], 0.85],
      [[-0.82, 0.49, 0.27], 0.88],
      [[0.59, -0.49, 0.64], 0.83],
      [[0.35, -0.82, -0.44], 0.9],
      [[-0.20, 0.11, -0.97], 0.76],
      [[-0.51, -0.68, 0.53], 0.92],
      [[0.40, 0.89, -0.22], 0.94],
    ],
    color: ["#343c40", "#657075", "#83847b"],
  },
];

// Warm stone profiles developed from earlier axial proportion studies.
// The R13 shape seed changes the actual axes and cutter geometry.
const boulderStudy = {
  id: 'boulder-01-function',
  scale: [.695,.548,1], seed: 101, shear: -.13, taper: -.18, depthLean: .41,
  planes: [
    [[.08,-1,-.13],.43], [[.46,.93,.06],.51], [[.37,.73,-.54],.54],
    [[-.64,-.41,.53],.54], [[-.65,.30,-.61],.64], [[.83,.40,.36],.61],
  ],
  color: ['#493725','#745e4b','#917960'],
};
const ridgeStudy = {
  id: 'rock-07-function',
  scale: [.527,.449,1], seed: 407, shear: .14, taper: -.09, depthLean: -.37,
  planes: [
    [[.15,-1,.13],.35], [[.50,.77,.46],.44], [[-.32,.86,.54],.44],
    [[-.83,.15,-.49],.47], [[.86,-.28,.43],.46], [[.44,.61,-.67],.53],
  ],
  color: ['#432d1d','#795e42','#9a8164'],
};

const assemblies = [
  {
    id: "laminated-granite",
    title: "层理巨石与裂隙花岗岩",
    seed: 410137,
    forms,
  },
  {
    id: "slab-spire",
    title: "斜切岩板与窄脊岩柱",
    seed: 701503,
    forms: [
      {
        id: "slanted-slab",
        scale: [1.31, 0.57, 0.95],
        seed: 503,
        shear: 0.42,
        taper: 0.34,
        planes: [
          [[0.34, 0.91, 0.22], 0.45],
          [[-0.30, -0.93, 0.18], 0.40],
          [[0.80, 0.05, 0.59], 0.70],
          [[-0.57, 0.22, -0.79], 0.68],
          [[0.20, -0.44, 0.89], 0.70],
        ],
        color: ["#313b42", "#59676d", "#8e9697"],
      },
      {
        id: "ridge-spire",
        scale: [0.64, 1.38, 0.69],
        seed: 701,
        shear: -0.24,
        taper: -0.56,
        planes: [
          [[0.60, 0.78, 0.16], 0.75],
          [[-0.55, 0.19, 0.81], 0.53],
          [[0.91, -0.14, 0.39], 0.51],
          [[-0.80, -0.28, -0.53], 0.58],
          [[0.18, -0.92, 0.33], 0.84],
        ],
        color: ["#393930", "#727060", "#a19b87"],
      },
    ],
  },
  {
    id: "wedge-block",
    title: "断裂楔石与多面块岩",
    seed: 887239,
    forms: [
      {
        id: "fault-wedge",
        scale: [1.18, 0.91, 0.81],
        seed: 887,
        shear: -0.34,
        taper: -0.31,
        planes: [
          [[0.63, 0.73, 0.26], 0.53],
          [[0.44, -0.75, 0.49], 0.58],
          [[-0.81, 0.40, 0.42], 0.84],
          [[-0.25, -0.38, -0.91], 0.53],
          [[-0.67, -0.72, 0.16], 0.66],
        ],
        color: ["#403b36", "#797067", "#a29380"],
      },
      {
        id: "faceted-block",
        scale: [1.08, 0.97, 1.19],
        seed: 239,
        shear: 0.06,
        taper: 0.02,
        planes: [
          [[0.10, 0.98, -0.13], 0.63],
          [[-0.96, 0.24, 0.11], 0.66],
          [[0.97, -0.02, 0.18], 0.72],
          [[0.04, -0.99, -0.14], 0.70],
          [[-0.31, -0.02, 0.95], 0.74],
          [[-0.15, 0.14, -0.98], 0.78],
          [[0.52, 0.43, 0.75], 0.82],
        ],
        color: ["#343f3c", "#626f63", "#898f77"],
      },
    ],
  },
  {
    id: 'boulder-01-study', title: '暖褐宽砾', seed: 110041,
    forms: [boulderStudy, {...boulderStudy,id:'boulder-01-weathered',seed:153,shear:-.18,taper:-.24}],
  },
  {
    id: 'rock-07-study', title: '斜脊长岩', seed: 707239,
    forms: [ridgeStudy, {...ridgeStudy,id:'rock-07-weathered',seed:431,shear:.09,taper:-.14}],
  },
];

const lerp = (a,b,t) => a + (b-a)*t;

function hash(x, y, z, seed) {
  let bits = Math.imul(x, 73856093) ^ Math.imul(y, 19349663)
    ^ Math.imul(z, 83492791) ^ Math.imul(seed, 204841);
  bits = Math.imul(bits ^ (bits >>> 16), 0x7feb352d);
  bits = Math.imul(bits ^ (bits >>> 15), 0x846ca68b);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967295;
}

function noise(x, y, z, seed) {
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z);
  const cubic = (t) => t * t * (3 - 2 * t);
  const fx = cubic(x - a), fy = cubic(y - b), fz = cubic(z - c);
  const alongX = (j, k) =>
    lerp(hash(a, b + j, c + k, seed), hash(a + 1, b + j, c + k, seed), fx);
  return lerp(
    lerp(alongX(0, 0), alongX(1, 0), fy),
    lerp(alongX(0, 1), alongX(1, 1), fy),
    fz,
  );
}

const shapeSeeds = [
  [1316049,1316297],[1316683,1317091],[1317419,1317833],
  [1318253,1318609],[1319057,1319527],
];
const carrierTitles = [
  ['层岩','裂隙花岗岩'],['斜切岩板','窄脊岩柱'],['断裂楔石','多面块岩'],
  ['暖褐宽砾','风化暖褐砾'],['斜脊长岩','风化斜脊岩'],
];
const normalize = values => {
  const length = Math.hypot(...values);
  return values.map(value => value/length);
};
export const PORT_AXES = Object.freeze([[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(Object.freeze));

const mounting = Object.freeze({
  kind:'surface-fastened tensile carrier',
  members:'steel plate and pin attach the chain to the carrier through a surface socket',
  primaryAxis:PORT_AXES[4],
  portAxes:PORT_AXES,
  evaluation:'Ray contacts and normals derived from the sampled continuous surface at load time. Legacy solver drives safe pull, load and fracture.',
});

export function createCarrierShape(groupIndex,slot,shapeSeed = shapeSeeds[groupIndex]?.[slot]) {
  const assembly = assemblies[groupIndex], base = assembly?.forms[slot];
  if (!base || !Number.isInteger(shapeSeed) || shapeSeed < 0 || shapeSeed > 0xffffffff)
    throw new RangeError('Invalid tension carrier or shape seed.');
  let index = 0;
  const signed = () => hash(++index,31,13,shapeSeed)*2 - 1;
  const axes = Object.freeze(base.scale.map(value => value * (1 + signed()*.09)));
  const cutters = Object.freeze(base.planes.map(([normal,offset]) =>
    Object.freeze([...normalize(normal.map(value => value+signed()*.11)),offset+signed()*.078])));
  const bevel = .058;
  const color = Object.freeze([...base.color]);
  const transform = Object.freeze({
    shear:base.shear+signed()*.065,
    taper:base.taper+signed()*.09,
    depthLean:(base.depthLean ?? 0)+signed()*.08,
  });
  const definition = Object.freeze({
    format:'KAOPU.TensionCarrier.R13', id:base.id,title:carrierTitles[groupIndex][slot],
    groupId:assembly.id,slot,shapeSeed,materialSeed:base.seed,axes,cutters,bevel,transform,color,
    referenceFrame:'carrier local x right, y up, z forward; normalized to unit display sphere after centering',
    relations:mounting,
  });
  function point(x,y,z) {
    const [sx,sy,sz] = axes;
    let radius = 1 / Math.sqrt((x/sx)**2 + (y/sy)**2 + (z/sz)**2);
    for (const [a,b,c,offset] of cutters) {
      const facing = x*a+y*b+z*c;
      if (facing <= .35) continue;
      const limit = offset/facing;
      const h = Math.max(bevel-Math.abs(radius-limit),0)/bevel;
      radius = Math.min(radius,limit)-h*h*bevel*.25;
    }
    const { materialSeed } = definition;
    const coarse = noise(x*3,y*3,z*3,materialSeed)-.5;
    const relief = noise(x*8,y*11,z*8,materialSeed+7)-.5;
    const fines = noise(x*24,y*23,z*24,materialSeed+13)-.5;
    const bedding = Math.sin(27*(y+x*.27+coarse*.19));
    const fracture = Math.tanh(13*(x*.54+y*.25+z*.62+coarse*.31));
    radius += coarse*.14+relief*.080+fines*.019+bedding*.012+fracture*.029;
    const crossSection = 1+transform.taper*y*.7;
    return [(x*crossSection+transform.shear*y)*radius,y*radius,(z*crossSection+transform.depthLean*y)*radius];
  }
  return Object.freeze({definition,point});
}

const catalog = assemblies.map((assembly,groupIndex) =>
  assembly.forms.map((_,slot) => createCarrierShape(groupIndex,slot)));
export const carrierShape = (groupIndex,slot) => catalog[groupIndex][slot];
export const TENSION_OBJECTS = Object.freeze(catalog.flatMap(shapes => shapes.map(({definition}) => definition)));
export const rockAssemblies = Object.freeze(assemblies.map(({id,title,seed,forms},groupIndex) => Object.freeze({
  id,title,seed,
  forms:Object.freeze(forms.map(form => form.id)),
  shapeSeeds:Object.freeze(catalog[groupIndex].map(({definition}) => definition.shapeSeed)),
})));

