import {rockCases} from "./rock-cases.mjs";
import {domeAt} from './codevember-moss.mjs';

const TAU=2*Math.PI;
const profiles = {
  wet:{seed:203,resolution:192,extent:1.36,heading:-1.155},
  iq:{seed:307,resolution:204,extent:1.76,heading:0},
  volcanic:{seed:419,resolution:210,extent:1.96,heading:Math.PI/2},
  analytic:{seed:523,resolution:206,extent:2.58,heading:Math.PI/2},
  ...Object.fromEntries(Object.values(rockCases).filter(record=>record.study).map(
    ({id,seed})=>[id,{seed,resolution:192,extent:1.76,heading:0}])),
};

export const plantControls = Object.freeze({
  greenFineness:.62,
  yellowMix:.24,
  plantCoverage:.72,
});

export const plantKinds = Object.freeze([
  {name:'羽片苔',amount:.90,size:.50,height:.54,tiers:2},
  {name:'星簇苔',amount:.70,size:.49,height:.54},
  {name:'苔垫',amount:.68,size:.54,height:.54,pile:true},
  {name:'灰白分枝',amount:.49,size:.47,height:.54,ash:true},
  {name:'黄绿分枝',amount:.57,size:.49,height:.54},
  {name:'绿苔绒',amount:.78,size:.49,height:.54,tiers:2},
  {name:'灰白鹿角枝',amount:.32,size:.53,height:.56,ash:true},
  {name:'银灰细羽枝',amount:.30,size:.51,height:.59,ash:true},
  {name:'浅绿厚绒垫',amount:.39,size:.58,height:.64,pile:true},
  {name:'深绿厚绒垫',amount:.38,size:.60,height:.66,pile:true},
  {name:'黄草',amount:.51,size:.50,height:.61,tiers:2,grass:true},
  {name:'浅麦草',amount:.26,size:.50,height:.58,grass:true},
  {name:'橙穗草',amount:.23,size:.48,height:.56,grass:true},
  {name:'铜红草',amount:.19,size:.48,height:.50,grass:true},
]);

export const plantLayers = ['主株','低株','高梢','贴地绒','中层芽','疏长梢'];
export const greenKinds = plantKinds.findIndex(kind => kind.grass);

export const plantProfile = id => profiles[id];

const saturate = x => Math.max(0,Math.min(1,x));
const lerp = (a,b,t) => a+(b-a)*t;
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const minus = (a,b) => a.map((x,i)=>x-b[i]);
const norm = a => {
  const length=Math.hypot(...a);
  return length>1e-8?a.map(x=>x/length):[0,0,0];
};

export function normalizePlants(values) {
  const settings=Object.fromEntries(Object.entries(plantControls).map(([key,value])=>[
    key,Number.isFinite(values[key])?saturate(values[key]):value,
  ]));
  const variants = plantKinds.map(({amount,size,height,tiers=1},index) => {
    const kind = values.variants?.[index];
    const attributes = Object.fromEntries(Object.entries({amount,size,height}).map(([key,fallback]) =>
      [key,Number.isFinite(kind?.[key]) ? saturate(kind[key]) : fallback]));
    const layerSpecs = Array.from({length:plantLayers.length},(_,layer) => {
      const spec=kind?.layerSpecs?.[layer];
      return {
        size:Number.isFinite(spec?.size) ? saturate(spec.size) : .5,
        height:Number.isFinite(spec?.height) ? saturate(spec.height) : .5,
      };
    });
    return {...attributes,
      tiers:Number.isInteger(kind?.tiers) && kind.tiers>=1 && kind.tiers<=plantLayers.length ? kind.tiers : tiers,
      direction:Number.isFinite(kind?.direction) ? saturate(kind.direction) : .12,
      tone:Number.isFinite(kind?.tone) ? saturate(kind.tone) : .68,
      layerSpecs};
  });
  const soloKind=Number.isInteger(values.soloKind) && values.soloKind>=0 && values.soloKind<variants.length ? values.soloKind : -1;
  const distributionSeed=Number.isInteger(values.distributionSeed) ? values.distributionSeed>>>0 : 0;
  const amounts=variants.map((kind,index)=>soloKind<0 || index===soloKind ? kind.amount : 0);
  return {...settings,variants,amounts,soloKind,distributionSeed,
    greenMoss:settings.plantCoverage*Math.max(...amounts.slice(0,greenKinds)),
    yellowGrass:settings.plantCoverage*Math.max(...amounts.slice(greenKinds))};
}

function random(hash) {
  hash=Math.imul(hash^(hash>>>16),2246822519);
  hash=Math.imul(hash^(hash>>>13),3266489917);
  return ((hash^(hash>>>16))>>>0)/4294967296;
}

function plantNoise(point,scale,phase) {
  const [x,y,z]=point.map(n=>n*scale);
  return Math.sin(x+z*.83+phase)*Math.cos(y-x*.38+phase*.91)*.58
    +Math.sin(y*1.87+z*1.27+phase*1.33)*Math.cos(z*.72-x*.91)*.42;
}

const greenLayout = [
  [-.62,1.00,.65,.34],[-.10,.82,1.10,.30],[-.82,.16,1.00,.24],
  [ .53,.21,1.04,.36],[ .72,-.36,.94,.20],[ .94,.49,.12,.26],
  [-.82,.61,-.64,.36],[ .67,.93,-.72,.28],[-.24,.18,-1.00,.32],
  [ .32,-.43,-.81,.19],[-.77,-.38,.65,.16],[ .24,.76,.31,.13],
];
const goldLayout = [
  [.64,1.12,.52,.34],[-.74,.96,.67,.20],[.72,1.04,-.10,.23],
  [-.48,1.04,-.69,.24],[.58,1.10,-.62,.20],
];

function canopyCentres(surface,shape,heading,seed,layout) {
  const front=[Math.sin(heading),0,Math.cos(heading)];
  const right=[front[2],0,-front[0]];
  const points=[];
  for (const [ordinal,[x,y,z,radius]] of layout.entries()) {
    const direction=norm([x*right[0]+z*front[0],y,x*right[2]+z*front[2]]);
    let closest=null,best=-Infinity;
    for (const site of surface) {
      const p=site.relative;
      const length=site.distance;
      if (length<.25||dot(site.normal,direction)<.24) continue;
      if (points.some(c=>Math.hypot(...minus(c.point,site.point))<.20*shape.unit)) continue;
      const related=dot(p,direction)/length;
      const score=related+.055*dot(site.normal,direction)+.026*plantNoise(site.point,9,ordinal+seed)*related;
      if (score>best) {best=score;closest=site;}
    }
    if (!closest) continue;
    points.push({
      point:closest.point,radius:radius*shape.unit,palette:random(seed+ordinal*9389),
      phase:seed*.71+ordinal*4.1,index:ordinal,
    });
  }
  return points;
}

function strongest(point,colonies) {
  let cluster=null,power=-Infinity;
  for (const c of colonies) {
    const dx=point[0]-c.point[0],dy=point[1]-c.point[1],dz=point[2]-c.point[2];
    const d=(dx*dx+dy*dy+dz*dz)/(c.radius*c.radius);
    if (d>1.72) continue;
    const rooted=1-Math.sqrt(d)+.15*plantNoise(point,16,c.phase)+.126*plantNoise(point,39,c.phase*.5);
    if (rooted>power) {power=rooted;cluster=c;}
  }
  return {cluster,power:saturate(power)};
}

function tangential(point,center,normal,randomAngle) {
  if(!center) return norm([Math.cos(randomAngle),0,Math.sin(randomAngle)]);
  const delta=minus(point,center.point);
  const along=dot(normal,delta);
  const radial=norm(delta.map((c,i)=>c-normal[i]*along));
  const diffuse=[Math.cos(randomAngle),.18,Math.sin(randomAngle)];
  return norm(radial.map((c,i)=>.72*c+.32*diffuse[i]));
}

function grassFan(point,centre,seed) {
  if(!centre) return [0,0,0];
  const [x,y,z]=minus(point,centre.point);
  const radius=Math.hypot(x,z);
  if(radius<1e-6) return [0,0,0];
  const edge=saturate((Math.hypot(x,y,z)/centre.radius-.20)/.70);
  const fan=.31*edge*edge*(3-2*edge)*lerp(.86,1,seed);
  return [fan*x/radius,0,fan*z/radius];
}

function dimensions(roots) {
  const bounds = [[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]];
  for (const {point} of roots) for (let i=0;i<3;i++) {
    bounds[0][i]=Math.min(bounds[0][i],point[i]);
    bounds[1][i]=Math.max(bounds[1][i],point[i]);
  }
  const extent=bounds[1].map((n,i)=>Math.max(.25,(n-bounds[0][i])*.5));
  const center=bounds[1].map((n,i)=>(n+bounds[0][i])*.5);
  const unit=(extent[0]+extent[1]+extent[2])/3;
  return {center,extent,unit};
}

const emptyPreference = Array(greenKinds).fill(0);
function coatNormals(sites,unit) {
  const cells=new Map(),step=unit*.115;
  function bucket(p){return p.map(value=>Math.floor(value/step));}
  for(const site of sites){
    const key=bucket(site.point).join(',');
    let sum=cells.get(key);
    if(!sum){sum={normal:[0,0,0],point:[0,0,0],count:0};cells.set(key,sum);}
    for(let axis=0;axis<3;axis++){
      sum.normal[axis]+=site.normal[axis];
      sum.point[axis]+=site.point[axis];
    }
    sum.count++;
  }
  for(const cell of cells.values()){
    cell.normal=norm(cell.normal);
    cell.point=cell.point.map(p=>p/cell.count);
  }
  for(const site of sites){
    const [x,y,z]=bucket(site.point),sum=site.normal.map(v=>v*.95);
    let height=0,total=0;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      const cell=cells.get([x+i,y+j,z+k].join(','));
      if(!cell)continue;
      const n=cell.normal;
      const a=dot(n,site.normal);
      if(a<.38)continue;
      const w=a/(1+i*i+j*j+k*k);
      height+=w*dot(minus(cell.point,site.point),site.normal);
      total+=w;
      for(let c=0;c<3;c++)sum[c]+=n[c]*w;
    }
    site.coatNormal=norm(sum);
    site.coatOffset=Math.max(-.015*unit,Math.min(.070*unit,height/Math.max(.001,total)));
  }
}
// A species occupies a neighbourhood of roots. Other shoots can spill
// across its edge without dissolving the whole community into speckles.
const centreSpecies=[2,0,3,1,4,5,9,7,8,6,1,2];
function speciesHabitat(site,centres,unit) {
  const [x,y,z]=site.relative;
  const up=site.normal[1];
  const scores=Array.from({length:greenKinds},(_,i)=>
    .09+.14*(1+Math.sin(2.4*x+1.7*y-2.5*z+i*2.4)*Math.cos(1.9*z+1.7*y+i*1.35)));
  for (const centre of centres) {
    const [dx,dy,dz]=minus(site.point,centre.point);
    const span=unit*(.55+centre.palette*.28);
    const near=Math.exp(-(dx*dx+dy*dy+dz*dz)/(span*span));
    const index=centreSpecies[centre.index];
    scores[index]=Math.max(scores[index],.22+.77*near);
  }
  scores[2]+=.11*Math.max(up,0);
  scores[0]+=.08*(1-Math.abs(up));
  scores[1]+=.10*Math.max(-up,0);
  return scores.map(weight=>2**(13*(weight-.60)));
}
function pushShoot(target, site, params) {
  const {height,lean,seed,scores,traits,mixedFan=[0,0],tier=0}=params;
  const preference=params.hasSpecies?site.habitat:emptyPreference;
  const fields=params.hasSpecies?[scores[0],site.dome,Math.max(0,site.coatOffset),scores[3]]:scores;
  target.push(...site.point,...site.normal,height,...lean,seed,...fields,...traits,...mixedFan,...preference,...(site.coatNormal??site.normal),site.coatOffset??0,tier,site.stampPriority??0);
}

export const shootStride = 27 + greenKinds;
export const plantMeshKinds = ['green','gold','capsule'];

export function growPlantInstances(roots, {seed,heading},distributionSeed=0) {
  if(distributionSeed) seed=(seed+(distributionSeed%1000003)*17)>>>0;
  const shape=dimensions(roots);
  const samples=roots.map(site=>{
    const relative=minus(site.point,shape.center).map((n,i)=>n/shape.extent[i]);
    return {...site,relative,distance:Math.hypot(...relative)};
  });
  const greenCentres=canopyCentres(samples,shape,heading,seed,greenLayout);
  coatNormals(samples,shape.unit);
  const ledges=samples.filter(site=>site.topExposed&&site.normal[1]>.57&&site.relative[1]>-.12);
  const goldCentres=canopyCentres(ledges,shape,heading,seed+2933,goldLayout);
  const greenBands=plantLayers.map(()=>[]);
  const goldBands=plantLayers.map(()=>[]);
  const [green,greenLow,greenHigh]=greenBands, [gold,goldLow,goldHigh]=goldBands;
  const capsule=[];
  const bitmaps={green:greenBands,gold:goldBands,capsule:[capsule]};
  const unit=shape.unit;

  for (const site of samples) {
    const {point,normal,index}=site;
    const key=Math.imul(index+13,19349663)+seed;
    const r=random(key), phase=random(key+2033), nuance=random(key-9157);
    const preferred=strongest(point,greenCentres);
    const grassSite=site.topExposed&&normal[1]>.57&&site.relative[1]>-.12;
    const goldOnly=grassSite?strongest(point,goldCentres):{cluster:null,power:0};
    const gradient=plantNoise(point,23,seed*.41);
    const field=saturate(.44+.70*plantNoise(point,4.8,seed*.21)+.26*gradient);
    const loose=.012+.36*Math.pow(field,1.55);
    const greens=Math.max(preferred.power,loose);
    const goldPatch=goldOnly.power;
    const edgeOfGreen=saturate(1-Math.abs(greens-.45)*2.55);
    const joined=grassSite&&preferred.cluster?
      edgeOfGreen*saturate(.55+.20*gradient+.27*goldPatch)*(.64+.36*nuance):0;
    const separate=Math.max(goldPatch*(1-.42*saturate(greens*1.5)),grassSite?loose*.84:0);
    const planted={point:point.map((p,i)=>p-normal[i]*(.0035*unit+.00065)),normal,coatNormal:site.coatNormal,coatOffset:site.coatOffset};
    const brushKey=preferred.cluster?.index;
    if(brushKey!==undefined && preferred.power>.12) {
      planted.stampPriority=.54*random(seed+17111+brushKey*37997)+.46*Math.sqrt(preferred.power);
    } else {
      planted.stampPriority=.10*field;
    }
    if(random(key+12991)<lerp(.51,.85,saturate(preferred.power*1.6))) {
      planted.habitat=speciesHabitat(site,greenCentres,unit);
      planted.dome=domeAt(...site.point.map(x=>x/unit));
      const lean=tangential(point,preferred.cluster,normal,phase*TAU);
      const brush=saturate(.57+.32*gradient+.25*nuance);
      const raisedCrown=.093*Math.pow(preferred.power,.72);
      const height=unit*(lerp(.033,.132,Math.pow(greens,.63))+raisedCrown)*lerp(.62,1.25,brush);
      const palette=saturate(.75*(preferred.cluster?.palette??(.45+.35*gradient))+.20*phase+.18*gradient+.05);
      const arrival=.10+.39*(1-greens)+.12*r;
      const traits=[palette,unit*lerp(.030,.061,nuance),arrival,.54+.46*brush];
      pushShoot(green,planted,{hasSpecies:true,height,lean,seed:phase,scores:[greens,0,0,r],traits});
      if(r<lerp(.20,.64,saturate(greens*1.5))) {
        const lean2=tangential(point,preferred.cluster,normal,(phase+.37)*TAU);
        const rank=random(key+711);
        pushShoot(green,planted,{hasSpecies:true,height:height*lerp(.25,.55,rank),lean:lean2,seed:rank,
          scores:[greens*.96,0,0,rank],traits:[palette*.91,traits[1]*lerp(.63,.87,rank),arrival-.03,traits[3]*.87]});
      }
      const canopy=random(key+7419);
      if (canopy<.34 && greens>.087) {
        const around=tangential(point,preferred.cluster,normal,(phase+.24)*TAU);
        pushShoot(greenLow,planted,{hasSpecies:true,height:height*.46,lean:around,seed:phase,tier:1,
          scores:[greens,0,0,random(key+2319)],traits:[palette*.88,traits[1]*.71,arrival-.04,traits[3]]});
      }
      if (canopy>.88 && greens>.19) {
        const reach=tangential(point,preferred.cluster,normal,(phase+.68)*TAU);
        pushShoot(greenHigh,planted,{hasSpecies:true,height:height*1.62,lean:reach,seed:phase,tier:2,
          scores:[greens,0,0,random(key+6431)],traits:[saturate(palette+.09),traits[1]*.91,arrival+.10,traits[3]]});
      }
      addOuterLayers(greenBands,planted,{hasSpecies:true,height,lean,seed:phase,scores:[greens,0,0,r],traits},key);
      if(grassSite&&r<.054&&greens>.31) {
        const stalk=height+unit*lerp(.052,.127,nuance);
        pushShoot(capsule,planted,{height:stalk,lean,seed:phase,scores:[greens,separate,joined,random(key+86)],
          traits:[palette,unit*lerp(.025,.037,phase),.63+.16*nuance,.58+.40*nuance]});
      }
    }
    if(grassSite&&Math.max(separate,joined)>.039&&r<.83) {
      const crown=goldPatch>.27?goldOnly.cluster:preferred.cluster;
      const lean=grassFan(point,goldOnly.cluster,phase);
      const mixedFan=grassFan(point,preferred.cluster,phase);
      const height=unit*lerp(.084,.366,Math.pow(Math.max(goldPatch,joined*.68),.65))*lerp(.66,1.28,r);
      const palette=saturate(.42*(crown?.palette??.5)+.49*nuance+.12*gradient);
      const arrival=.25+.28*(1-Math.max(separate,joined))+.14*phase;
      const leaf=unit*lerp(.032,.071,r);
      const scores=[greens,separate,joined,random(key+479)];
      const fan=[mixedFan[0],mixedFan[2]];
      pushShoot(gold,planted,{height,lean,seed:phase,scores,mixedFan:fan,
        traits:[palette,leaf,arrival,.65+.35*nuance]});
      if (phase<.36) {
        pushShoot(goldLow,planted,{height:height*.49,lean,seed:phase,tier:1,scores,mixedFan:fan,
          traits:[palette*.88,leaf*.73,arrival-.07,.72]});
      }
      if (phase>.82 && goldPatch>.16) {
        pushShoot(goldHigh,planted,{height:height*1.54,lean,seed:phase,tier:2,scores,mixedFan:fan,
          traits:[saturate(palette+.14),leaf*.76,arrival+.12,.85]});
      }
      addOuterLayers(goldBands,planted,{height,lean,seed:phase,scores,mixedFan:fan,traits:[palette,leaf,arrival,.77]},key+541);
    }
  }
  return {
    beds:[packBeds(greenCentres,12),packBeds(goldCentres,5)],
    instances:Object.fromEntries(plantMeshKinds.map(kind=>{
      const bands=bitmaps[kind], counts=[];
      assignFillRanks(bands,kind);
      const values=new Float32Array(bands.reduce((n,band)=>n+band.length,0));
      let offset=0;
      for (const band of bands) {
        values.set(band,offset);
        offset+=band.length;
        counts.push(offset/shootStride);
      }
      return [kind,{values,counts}];
    })),
    info:{roots:roots.length,green:green.length/shootStride,gold:gold.length/shootStride,
      capsules:capsule.length/shootStride,greenColonies:greenCentres.length,goldColonies:goldCentres.length,
      unit,centre:shape.center,ledges:ledges.length,
      greenTiers:greenBands.map(b=>b.length/shootStride),
      goldTiers:goldBands.map(b=>b.length/shootStride)},
  };
}

const outerLayers=[
  {rate:.18,height:.24,size:.52,delay:-.06},
  {rate:.19,height:.73,size:.83,delay:.02},
  {rate:.10,height:1.95,size:.62,delay:.15},
];

function addOuterLayers(bands,site,shoot,key) {
  for(const [i,spec] of outerLayers.entries()) {
    if(random(key+(i+1)*23479)>=spec.rate) continue;
    const [palette,leaf,arrival,brush]=shoot.traits;
    const tier=i+3;
    pushShoot(bands[tier],site,{...shoot,tier,height:shoot.height*spec.height,
      traits:[palette,leaf*spec.size,arrival+spec.delay,brush]});
  }
}

// Rank attachment sites within each layer so the amount reaches both ends on every host.
function assignFillRanks(bands,kind) {
  const binCount=512;
  for(const band of bands) {
    const count=band.length/shootStride;
    const bins=new Uint32Array(binCount);
    const cells=new Uint16Array(count);
    for(let index=0;index<count;index++) {
      const offset=index*shootStride+11;
      const green=band[offset],gold=band[offset+1],mixed=band[offset+2],variation=band[offset+3];
      const habitat=kind==='green' ? green : Math.max(gold,mixed*.74);
      const own=band[index*shootStride+shootStride-1];
      const priority=kind==='green' ? .50*habitat+.47*own+.03*variation : .79*habitat+.21*variation;
      const cell=Math.min(binCount-1,Math.floor(binCount*saturate(priority)));
      cells[index]=cell;
      bins[cell]++;
    }
    let above=0;
    for(let cell=binCount-1;cell>=0;cell--) {
      const frequency=bins[cell];
      bins[cell]=above;
      above+=frequency;
    }
    for(let index=0;index<count;index++) {
      band[index*shootStride+shootStride-1]=(bins[cells[index]]++ + .5)/count;
    }
  }
}

function packBeds(centres,limit) {
  const data=new Float32Array(4*limit);
  for(const [i,centre] of centres.entries()) data.set([...centre.point,centre.radius],i*4);
  return data;
}

// Each vertex carries its rest-frame stem station and leaf coordinates. The
// same stem curve places leaves and capsules after wind and growth are applied.
export function shootTemplate(kind) {
  const venation=[],indices=[];
  const put = (t,azimuth,along,flank,part) => {
    const i=venation.length/5;
    venation.push(t,azimuth,along,flank,part);
    return i;
  };
  const strip = (rows, columns, build,wrap=false) => {
    const start=venation.length/5;
    for(let y=0;y<rows;y++) for(let x=0;x<columns;x++) build(y,x);
    for(let y=0;y<rows-1;y++) for(let x=0;x<(wrap?columns:columns-1);x++){
      const a=start+y*columns+x,b=start+y*columns+(x+1)%columns;
      const c=a+columns,d=b+columns;
      indices.push(a,c,b,b,c,d);
    }
  };
  if (kind==='reference') {
    for(let copy=0;copy<3;copy++)for(let ribbon=0;ribbon<8;ribbon++) {
      const segments=ribbon===0?4:ribbon===1?2:1;
      strip(segments+1,2,(row,side)=>put(row/segments,copy,ribbon,side*2-1,1));
    }
    strip(6,2,(row,side)=>put(0,0,row/5,side*2-1,9));
    return {vertices:new Float32Array(venation),indices:new Uint16Array(indices)};
  }
  if (kind==='pile') {
    // The solid crown and its two progressively thinner coats share the
    // same shape and fibre field. The outer bristles break the silhouette.
    for (const part of [5,7,8])
      strip(7,12,(ring,side)=>put(ring/6,TAU*side/12,0,0,part),true);
    for(let hair=0;hair<40;hair++) {
      const latitude=Math.asin((hair+.5)/40)*2/Math.PI;
      const angle=hair*2.39996323;
      strip(3,2,(row,side)=>put(latitude,angle,row*.5,side*2-1,6));
    }
    strip(6,2,(row,side)=>put(0,0,row/5,side*2-1,9));
    return {vertices:new Float32Array(venation),indices:new Uint16Array(indices)};
  }
  const capsule=kind==='capsule';
  strip(capsule?7:4,4,(row,side)=>put(row/(capsule?6:3),TAU*side/4,0,0,0),true);
  if(capsule) {
    strip(5,6,(row,side)=>put(1,TAU*side/6,row/4,0,2),true);
  } else {
    const leaves=kind==='gold'?11:8;
    for(let leaf=0;leaf<leaves;leaf++){
      const station=.095+.84*leaf/(leaves-1);
      const azimuth=leaf*2.39996323;
      strip(4,3,(row,side)=>put(station,azimuth,[0,.31,.67,1][row],side-1,1));
      if (kind==='green'&&leaf%2===1) {
        for (const sign of [-1,1]) {
          strip(3,2,(row,side)=>put(station,azimuth,[0,.55,1][row],(side*2-1)*.64,sign===-1?3:4));
        }
      }
    }
    if(kind==='green') strip(6,2,(row,side)=>put(0,0,row/5,side*2-1,9));
  }
  return {vertices:new Float32Array(venation),indices:new Uint16Array(indices)};
}
