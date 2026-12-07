import { fbm, noise, randomSeed, smoothstep } from './random.js';

export const MOSS_OBJECT_FORMAT = 'KAOPU.MossCarrier.R13';
export const STONE_ORIGIN = Object.freeze([0, .56, 0]);
const normalize = (x, y, z) => {
  const length = Math.hypot(x,y,z);
  return [x / length, y / length, z / length];
};
const definitions = [
  {
    id: 'moss-cleft-wedge', title: '斜切楔岩', shapeSeed: 135801,
    axes: [1.69,.97,1.47], bevel: .081, bedding: [ .59,.70,.29],
    cuts: [[.33,.92,.25,.63],[-.70,.64,.26,.80],[.78,.43,.41,.84],[-.20,-.96,.18,.78],
      [.12,-.57,.81,.84],[.75,-.40,-.51,.85],[-.88,-.16,-.44,.91],[.19,.52,-.83,.73]],
  },
  {
    id: 'moss-isoclinal-slab', title: '折层扁岩', shapeSeed: 135923,
    axes: [2.00,.65,1.31], bevel: .052, bedding: [-.42,.86,.31],
    cuts: [[-.34,.92,.19,.73],[.45,-.87,-.09,.72],[.71,.44,.48,.85],[-.65,.31,-.70,.94],
      [.14,.29,.94,.74],[-.31,-.07,-.95,.80],[-.85,-.39,.34,.82]],
  },
  {
    id: 'moss-reverse-ridge', title: '反倾岩脊', shapeSeed: 136103,
    axes: [1.18,1.17,1.56], bevel: .072, bedding: [.66,.27,-.68],
    cuts: [[-.18,.90,-.40,.73],[.85,.43,.16,.70],[-.85,.26,.39,.72],[.46,-.80,.38,.76],
      [-.28,-.62,-.72,.87],[.44,.48,.75,.74],[-.34,.34,-.88,.91],[.23,-.01,-.97,.86]],
  },
  {
    id: 'moss-rounded-fragment', title: '圆肩断砾', shapeSeed: 136309,
    axes: [1.42,1.08,1.42], bevel: .108, bedding: [-.52,.63,.57],
    cuts: [[.48,.79,-.36,.76],[-.27,.73,.63,.88],[-.71,-.28,.64,.78],[.42,-.82,-.39,.77],
      [.75,-.43,.49,.82],[-.64,-.44,-.63,.88],[-.78,.42,-.45,.91]],
  },
];

// Colonies are a directional growth field. Every root is placed after the
// carrier is evaluated, so the field can cover a different continuous surface.
const colonies = [
  [-.66,.67,.3,.39,.20],[-.24,.91,.36,.40,.23],[.30,.86,.40,.46,.26],[.73,.51,.45,.32,.20],
  [.35,.35,.87,.29,.19],[-.25,.34,.91,.25,.16],[-.74,.19,.65,.26,.16],[.80,.40,-.38,.36,.19],
  [.15,.89,-.43,.32,.24],[-.57,.66,-.51,.34,.17],[-.29,.02,.96,.19,.12],[.87,-.02,.49,.18,.12],
  [.02,.55,-.83,.27,.16],
].map(([x,y,z,radius,height]) => [...normalize(x,y,z),radius,height]);

export const ROCK_LAYOUT = Object.freeze([
  { center: [0,2.05,0], scale: .70, rotation: [.04,-.25,-.06], phase: 0 },
  { center: [-1.90,3.15,-.40], scale: .22, rotation: [-.12,1.15,.12], phase: 1.8 },
  { center: [2.15,2.45,.15], scale: .25, rotation: [.10,2.5,-.12], phase: 3.6 },
  { center: [-1.75,1.05,.40], scale: .18, rotation: [-.08,-1.3,.14], phase: 5.2 },
].map((placement,index) => Object.freeze({
  ...placement, id: definitions[index].id,
  center: Object.freeze(placement.center), rotation: Object.freeze(placement.rotation),
})));

export function createMossShape(index, shapeSeed = definitions[index]?.shapeSeed) {
  const profile = definitions[index];
  if (!profile || !Number.isInteger(shapeSeed) || shapeSeed < 0 || shapeSeed > 0xffffffff)
    throw new RangeError('Invalid moss carrier profile or shape seed.');
  const random = randomSeed(shapeSeed);
  const signed = () => random() * 2 - 1;
  const axes = profile.axes.map(value => value * (1 + signed() * .065));
  const cuts = profile.cuts.map(([x,y,z,offset]) => [
    ...normalize(x + signed() * .13,y + signed() * .13,z + signed() * .13),offset + signed() * .067,
  ]);
  const bedding = normalize(...profile.bedding);
  const seamOffset = signed() * .31;
  const fieldOrigin = [random() * 43,random() * 43,random() * 43];
  function colonyAt(x,y,z) {
    const [fx,fy,fz] = fieldOrigin;
    const edge = (fbm(x * 10 + fx,y * 10 + fy,z * 10 + fz) - .45) * .14;
    let height = 0, coverage = 0;
    for (const [a,b,c,width,peak] of colonies) {
      const distance = Math.hypot(x-a,y-b,z-c) + edge;
      const t = Math.max(0,1-distance * distance/(width * width));
      height = Math.max(height,Math.pow(t,.68) * peak);
      coverage = Math.max(coverage,smoothstep(0,.16,t));
    }
    return { height,coverage };
  }
  function rockPoint(x,y,z) {
    const [sx,sy,sz] = axes, [fx,fy,fz] = fieldOrigin;
    const width = profile.bevel;
    let radius = 1.19;
    for (const [a,b,c,offset] of cuts) {
      const facing = x*a+y*b+z*c;
      if (facing <= .16) continue;
      const limit = offset / facing;
      const h = Math.max(width - Math.abs(radius-limit),0) / width;
      radius = Math.min(radius,limit) - h*h*width*.25;
    }
    const px = sx*x*radius, py = sy*y*radius, pz = sz*z*radius;
    const eroded = (fbm(px * 3.1 + fx,py * 3.1 + fy,pz * 3.1 + fz) - .45) * .081
      + (fbm(px * 15 + fz,py * 15 + fx,pz * 15 + fy,3) - .43) * .022;
    const warp = (noise(px * 5 + fx,py * 5 + fy,pz * 5 + fz) - .5) * .06;
    const bed = (px*bedding[0]+py*bedding[1]+pz*bedding[2]) + warp;
    const fissure = Math.exp(-(((bed - seamOffset) / .023) ** 2)) * .044
      + Math.exp(-(((px * -.64 + py * .24 + pz * .56 + .33 - warp) / .016) ** 2)) * .027;
    radius += eroded - fissure + Math.sin(24 * bed) * .009;
    return [sx*x*radius,sy*y*radius,sz*z*radius];
  }
  return Object.freeze({
    definition: Object.freeze({
      format:MOSS_OBJECT_FORMAT,id:profile.id,title:profile.title,shapeSeed,axes:Object.freeze(axes),
      bevel:profile.bevel,cutters:Object.freeze(cuts.map(cut => Object.freeze(cut))),
      bedding:Object.freeze(bedding),seamOffset,fieldOrigin:Object.freeze(fieldOrigin),
      referenceFrame:'carrier local x right, y up, z forward; scene units',
    }),
    colonyAt, rockPoint,
  });
}

export const MOSS_SHAPES = Object.freeze(definitions.map((_,index) => createMossShape(index)));
export const MOSS_OUTCROP_SHAPES = Object.freeze(definitions.map((_,index) => createMossShape(index,138101 + index*217)));
export const MOSS_PEBBLE_SHAPES = Object.freeze(definitions.map((_,index) => createMossShape(index,139039 + index*241)));
export const MOSS_OBJECTS = Object.freeze(MOSS_SHAPES.map(({definition},index) =>
  Object.freeze({ ...definition, instance:ROCK_LAYOUT[index], relation:'substrate supports the directional moss growth field' })));
export const MOSS_SCENERY_OBJECTS = Object.freeze([
  ...MOSS_OUTCROP_SHAPES.map(({definition}) => Object.freeze({
    ...definition,id:`outcrop-${definition.id}`,role:'outcrop',
    relation:'substrate supports an outcrop moss field and is seated into sampled woodland terrain',
  })),
  ...MOSS_PEBBLE_SHAPES.map(({definition}) => Object.freeze({
    ...definition,id:`pebble-${definition.id}`,role:'pebble',
    relation:'scattered woodland pebble with scaled and rotated ground placement',
  })),
]);
