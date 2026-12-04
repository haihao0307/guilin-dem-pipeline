export const add=(a,b)=>a.map((v,i)=>v+b[i]);
export const scale=(a,s)=>a.map(v=>v*s);
export const sub=(a,b)=>add(a,scale(b,-1));
export const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit=a=>scale(a,1/Math.max(1e-8,Math.hypot(...a)));
const blend=(a,b,t)=>add(scale(a,1-t),scale(b,t));
function randomSequence(seed) {
  let state=seed>>>0;
  return () => {
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296;
  };
}
function cubic(points,t) {
  const a=1-t;
  return add(add(scale(points[0],a*a*a),scale(points[1],3*a*a*t)),
    add(scale(points[2],3*a*t*t),scale(points[3],t*t*t)));
}
class Surface {
  data=[];
  vertex(p,n,uv,kind,id) { this.data.push(...p,...n,...uv,kind,id); }
  patch(a,b,c,d,kind,id) {
    for(const vertex of [a,b,c,b,d,c]) this.vertex(vertex[0],vertex[1],vertex[2],kind,id);
  }
  tube(points,baseRadius,tipRadius,steps,sides,id) {
    const grid=[];
    for(let i=0;i<=steps;i++){
      const t=i/steps,p=cubic(points,t);
      const tangent=unit(sub(cubic(points,Math.min(1,t+.004)),cubic(points,Math.max(0,t-.004))));
      const right=unit(cross(tangent,Math.abs(tangent[2])>.92?[1,0,0]:[0,0,1]));
      const up=cross(right,tangent);
      const radius=tipRadius+(baseRadius-tipRadius)*Math.pow(1-t,1.22);
      const ring=[];
      for(let j=0;j<=sides;j++){
        const angle=2*Math.PI*j/sides;
        const n=add(scale(right,Math.cos(angle)),scale(up,Math.sin(angle)));
        const uneven=1+.11*Math.sin(3*angle+id*21)+.06*Math.cos(5*angle+2*t+id*13);
        ring.push([add(p,scale(n,uneven*radius)),n,[j/sides,t]]);
      }
      grid.push(ring);
    }
    for(let i=0;i<steps;i++) for(let j=0;j<sides;j++){
      this.patch(grid[i][j],grid[i][j+1],grid[i+1][j],grid[i+1][j+1],0,id);
    }
  }
  ellipsoid(center,axes,kind,id,steps=18,sides=14) {
    const vertex=(i,j)=>{
      const lat=Math.PI*(i/steps-.5),angle=2*Math.PI*j/sides;
      const n=[Math.cos(lat)*Math.cos(angle),Math.cos(lat)*Math.sin(angle),Math.sin(lat)];
      const p=add(center,n.map((v,k)=>v*axes[k]));
      return [p,unit(n.map((v,k)=>v/axes[k])),[j/sides,i/steps]];
    };
    for(let i=0;i<steps;i++) for(let j=0;j<sides;j++){
      this.patch(vertex(i,j),vertex(i,j+1),vertex(i+1,j),vertex(i+1,j+1),kind,id);
    }
  }
}
function buildForest() {
  const rand=randomSequence(27124739);
  const wood=new Surface(), leaves=[], sprigSites=[];
  const between=(a,b)=>a+(b-a)*rand();
  function addLeaf(position,direction,length,id) {
    const along=unit(direction);
    const sideways=unit(cross(along,[between(-.64,.64),1.,between(-.60,.60)]));
    const cant=between(-.83,.83);
    const right=add(scale(sideways,Math.cos(cant)),scale(cross(sideways,along),Math.sin(cant)));
    const width=length*between(.32,.51);
    const shade=rand(),age=rand();
    const highCrown=position[1]>10.15;
    const seam=-.25+.43*Math.sin(position[2]*.37)+.20*Math.sin(position[2]*.91);
    const towardOpening=Math.abs(position[0]-seam)<.47+.36*shade;
    if(highCrown&&towardOpening&&age<.76) return;
    leaves.push(...position,...scale(along,length),...scale(right,width),shade,age,id);
  }
  function twig(anchor,dir,size,fullness) {
    const elbow=add(anchor,scale(dir,size*.42));
    const tip=add(anchor,add(scale(dir,size),[0,-size*.20,0]));
    const points=[anchor,blend(anchor,elbow,.39),elbow,tip];
    if(fullness>.71) wood.tube(points,size*.024,size*.006,2,4,rand());
    const rows=Math.round(4+5*fullness);
    const sideways=unit(cross(dir,[0,1,0]));
    for(let i=0;i<rows;i++){
      const t=(i+1)/(rows+1);
      const stem=cubic(points,t);
      for(let side=-1;side<=1;side+=2){
        if(rand()>.94-.19*t) continue;
        const point=add(stem,scale(sideways,side*size*.07));
        const aim=add(scale(sideways,side*between(.66,1)),scale(dir,between(.09,.44)));
        aim[1]+=between(-.46,.35);
        addLeaf(point,aim,size*between(.16,.37)*(1-.30*t),fullness);
      }
      if(i%2===0&&fullness>.42){
        const fan=add(scale(sideways,i%4===0?.8:-.8),scale(dir,.52));
        addLeaf(stem,add(fan,[0,.32,0]),size*between(.13,.21),fullness);
      }
    }
    addLeaf(tip,dir,size*.18,fullness);
  }
  function branch(points,radius,fullness,fanSize,fine=false) {
    wood.tube(points,radius,.012,7,7,rand());
    const aim=unit(sub(points[3],points[1]));
    const sideways=unit(cross(aim,[0,1,0]));
    for(let i=1;i<=fanSize;i++){
      const parameter=.18+.79*i/fanSize;
      const start=cubic(points,parameter);
      const side=i%2===0?-1:1;
      const jet=unit(add(add(scale(aim,between(.22,.91)),scale(sideways,side*between(.51,1.08))),[0,between(-.15,.43),0]));
      const reach=between(.64,1.63)*(1-.32*parameter);
      const end=add(start,scale(jet,reach));
      const shoot=[start,blend(start,end,.23),add(blend(start,end,.67),[0,.11,0]),end];
      wood.tube(shoot,radius*.34,.007,3,4,rand());
      if(fine) sprigSites.push({shoot,jet,sideways,side,reach,fullness});
      for(let j=1;j<=4;j++){
        const t=j/4;
        const join=cubic(shoot,t);
        const d=unit(add(scale(jet,.7),add(scale(sideways,(j%2===0?1:-1)*between(.25,.83)),[0,between(-.45,.36),0])));
        twig(join,d,between(.47,1.02)*(1-.28*t),fullness);
      }
    }
  }
  function sprig({shoot,jet,sideways,side,reach,fullness}) {
    for(let fork=0;fork<3;fork++){
      const t=.38+.21*fork+between(-.045,.045);
      const joint=cubic(shoot,t);
      const lateral=scale(sideways,(fork%2===0?side:-side)*between(.31,.73));
      const aim=unit(add(add(scale(jet,between(.41,.83)),lateral),[0,between(-.47,.55),0]));
      const length=reach*between(.22,.53)*(1-.12*fork);
      const tip=add(joint,scale(aim,length));
      const points=[joint,blend(joint,tip,.25),add(blend(joint,tip,.76),[0,length*.11,0]),tip];
      wood.tube(points,length*.022,length*.003,3,4,rand());
      const vane=unit(cross(aim,[0,1,0]));
      const count=5+Math.floor(rand()*3);
      for(let i=0;i<count;i++){
        const position=cubic(points,.13+.82*i/count);
        const orientation=add(scale(vane,(i%2===0?1:-1)*between(.64,.98)),scale(aim,between(.13,.60)));
        orientation[1]+=between(-.48,.32);
        addLeaf(position,orientation,length*between(.14,.31),fullness);
      }
      addLeaf(tip,aim,length*.20,fullness);
    }
  }
  function tree(x,z,height,radius,fullness) {
    const sign=Math.sign(x)||1;
    const root=[x,-.22,z];
    const points=[root,add(root,[between(-.42,.42),height*.35,between(-.56,.38)]),
      add(root,[-sign*between(.3,1.50),height*.74,between(-1.2,.88)]),
      add(root,[between(-1.7,1.65),height,between(-1.2,1.2)])];
    wood.tube(points,radius,.055,15,10,rand());
    const count=4+Math.round(4*fullness);
    for(let i=0;i<count;i++){
      const t=.40+.54*(i/count)+between(-.035,.03);
      const start=cubic(points,t);
      const angle=(i*.381+between(-.14,.14))*2*Math.PI;
      const reach=height*between(.14,.31)*(1-.34*i/count);
      const end=add(start,[Math.cos(angle)*reach,between(.72,2.85),Math.sin(angle)*reach]);
      if(Math.abs(x)<5.2&&z<12&&start[1]<10.8&&sign*end[0]<.91) end[0]=sign*(.96+.29*Math.abs(Math.sin(angle)));
      const controlA=add(blend(start,end,.27),[0,-between(.10,.41),0]);
      const controlB=add(blend(start,end,.64),[between(-.33,.34),between(.16,.82),between(-.28,.28)]);
      branch([start,controlA,controlB,end],radius*(.30-.13*i/count),fullness,4+Math.round(3*fullness));
    }
    for(let i=0;i<3;i++){
      const angle=between(0,2*Math.PI),extent=radius*between(2.8,5.6);
      const tip=add(root,[Math.cos(angle)*extent,.14,Math.sin(angle)*extent]);
      wood.tube([[x,.57,z],add(blend(root,tip,.24),[0,.25,0]),blend(root,tip,.66),tip],radius*.39,.017,5,6,rand());
    }
    return points;
  }
  const nearLeftTree=tree(-2.95,1.90,16.3,.71,1);
  tree(3.17,4.22,17.2,.70,1);
  const leftTree=tree(-3.81,9.31,16.5,.62,.91);
  tree(4.8,11.5,17.2,.82,.88);
  tree(-6.09,5.3,18.7,.55,.79);
  const rightTree=tree(5.55,-1.1,15.4,.54,.92);
  for(let z=-5;z<43;z+=5.25) for(const side of [-1,1]){
    tree(side*between(3.65,7.4),z+between(-1.35,1.4),between(12.4,20),between(.29,.55),between(.49,.83));
    if(z<28) tree(side*between(8.2,14.8),z+between(-1.3,1.25),between(12.7,21),between(.28,.48),between(.36,.64));
  }
  branch([cubic(rightTree,.35),[4.65,6.3,-.06],[3.63,7.04,.12],[1.5,7.7,.78]],.23,1,15,true);
  branch([cubic(leftTree,.36),[-2.91,6.14,7.16],[-2.0,6.65,5.65],[-1.89,8.75,6.02]],.108,.89,11,true);
  const crownEdge=cubic(nearLeftTree,.43);
  branch([crownEdge,[-3.0,7.55,1.58],[-2.06,8.15,1.65],[-1.09,8.43,2.09]],.14,1.0,17,true);
  branch([cubic(nearLeftTree,.49),[-3.12,8.38,2.31],[-2.12,9.14,1.19],[-1.04,9.73,1.44]],.13,.97,14,true);
  branch([cubic(nearLeftTree,.36),[-3.45,6.18,2.47],[-2.96,7.56,2.85],[-2.08,9.29,4.35]],.16,.94,11,true);
  branch([cubic(rightTree,.50),[4.71,8.30,.27],[3.68,9.79,1.36],[2.11,10.71,2.95]],.18,.94,13,true);
  for(let z=3;z<35;z+=4.05) for(const side of [-1,1]){
    const x=side*between(4.7,7.6);
    const h=between(6.1,10.5);
    const root=[x,-.22,z+between(-1.4,.9)];
    const crown=add(root,[-side*between(.21,.92),h,between(-.40,.91)]);
    const stem=[root,add(root,[0,h*.31,0]),add(crown,[side*.39,-h*.29,.18]),crown];
    wood.tube(stem,between(.12,.26),.017,9,7,rand());
    for(let j=0;j<5;j++){
      const point=cubic(stem,.35+.13*j);
      const width=between(1.33,2.51);
      const end=add(point,[-side*width*between(.44,1.0),between(.41,1.50),(j%2===0?-1:1)*width*.62]);
      branch([point,add(blend(point,end,.28),[0,-.19,0]),add(blend(point,end,.64),[0,.12,0]),end],.058,.74,6);
    }
  }
  branch([cubic(nearLeftTree,.27),[-2.91,4.89,1.32],[-2.29,5.11,.53],[-1.11,5.52,-.45]],.096,1,18,true);
  branch([cubic(nearLeftTree,.30),[-2.66,5.12,1.29],[-1.94,5.97,.72],[-1.53,6.41,-.10]],.081,.92,12,true);
  for(const site of sprigSites) sprig(site);
  const soil=(x,z)=>.08*Math.sin(x*.62+z*.89)+.08*Math.cos(x*1.4-z*.52)-.20;
  const ground=(x,z)=>[[x,soil(x,z),z],[0,1,0],[x,z]];
  for(let z=-10;z<54;z++) for(let x=-24;x<24;x++){
    wood.patch(ground(x,z),ground(x+1,z),ground(x,z+1),ground(x+1,z+1),1,rand());
  }
  return {wood:new Float32Array(wood.data),leaves:new Float32Array(leaves)};
}
function buildBird() {
  const wing=new Surface();
  wing.ellipsoid([0,0,.035],[.244,.217,.568],2,.44);
  wing.ellipsoid([0,.038,.532],[.140,.135,.200],2,.60,11,12);
  wing.ellipsoid([0,.006,.695],[.059,.075,.122],2,.87,9,10);
  const stations=[0,.13,.27,.44,.61,.77,.885,.96,1];
  function feather(a,b,width,side,id,bend,kind) {
    const forward=unit(sub(b,a));
    const right=unit(cross(forward,[0,1,0]));
    const normal=unit(cross(right,forward));
    function point(i,j) {
      const t=stations[i],u=j/2,arc=Math.sin(Math.PI*t);
      const open=Math.sqrt(Math.min(1,t/.21))*Math.sqrt(Math.min(1,(1-t)/.13));
      const asymmetry=u>.5?.91:1.09;
      const widthAt=width*Math.max(.008,open)*(1-.12*t)*asymmetry;
      const p=add(blend(a,b,t),add(scale(right,(u*2-1)*widthAt),scale(normal,bend*arc+.021*arc*(1-Math.abs(2*u-1)))));
      return [p,normal,[u,t]];
    }
    for(let i=0;i<stations.length-1;i++) for(let j=0;j<2;j++){
      wing.patch(point(i,j),point(i,j+1),point(i+1,j),point(i+1,j+1),kind,side*id);
    }
  }
  const hand=[
    [1.28,-1.11,.121], [1.50,-1.15,.120], [1.77,-1.11,.119],
    [1.99,-1.00,.112], [2.18,-.82,.104], [2.33,-.64,.099],
    [2.37,-.43,.093], [2.29,-.22,.089], [2.10,-.075,.086]
  ];
  for(const sign of [-1,1]){
    function contour(t,v){
      const x=.105+1.80*t;
      const front=.39-.21*t-.33*t*t;
      const chord=(.75-.29*t)*Math.sqrt(Math.max(.008,1-t*t));
      const y=.07+.094*Math.sin(t*Math.PI)-.22*t*t+.047*Math.sin(v*Math.PI)*(1.-.61*t);
      const n=unit([sign*.067*t,1.,.17*(v-.40)]);
      return [[sign*x,y,front-v*chord],n,[v,t]];
    }
    for(let i=0;i<16;i++) for(let j=0;j<4;j++){
      wing.patch(contour(i/16,j/4),contour(i/16,(j+1)/4),contour((i+1)/16,j/4),contour((i+1)/16,(j+1)/4),3,sign*.37);
    }
    for(const [i,[span,sweep,width]] of hand.entries()){
      const t=i/(hand.length-1);
      feather([sign*(.97+.67*t),.032-.066*t,-.18+.15*t],
        [sign*span,-.079-.124*t,sweep],width,sign,.62+.041*i,.033,4);
    }
    for(let i=0;i<10;i++){
      const t=i/9;
      feather([sign*(.197+.87*t),.028,-.17-.062*t],[sign*(.27+.86*t),-.053,-.64-.25*t],
        .086+.014*t,sign,.14+.037*i,.023,4);
    }
    for(let row=0;row<5;row++){
      const count=15-row;
      for(let i=0;i<count;i++){
        const span=.09+.80*(i+.3*(row%2))/(count-.42);
        const start=contour(span,.06+.124*row)[0].slice();
        const stop=contour(Math.min(.96,span+.044+.006*row),.31+.152*row)[0].slice();
        start[1]-=.013+.007*row;
        stop[1]-=.042+.008*row;
        const width=(.060+.005*row)*(1-.46*span);
        feather(start,stop,width,sign,.11+(i*0.071+row*.13)%1.,-.025-.005*row,6);
      }
    }
    for(let k=0;k<7;k++){
      const f=k/6;
      feather([sign*(.14+.14*f),-.108,-.01-.065*f],
        [sign*(.35+.21*f),-.163,-.25-.28*f],.079,sign,.27+.03*k,-.015,6);
    }
  }
  for(let i=-3;i<=3;i++){
    const f=i/3;
    feather([f*.079,-.024,-.42],[f*.33,-.120,-.98+.16*Math.abs(f)],.093,1,.32+i*.053,.035,5);
  }
  return new Float32Array(wing.data);
}
export function createForestGeometry() {
  const forest=buildForest();
  return {...forest,bird:buildBird()};
}
export function createMotes() {
  const rand=randomSequence(994801),motes=[];
  for(let i=0;i<11900;i++){
    const strip=Math.pow(rand(),1.6)*2.35;
    const central=(rand()<.5?-1:1)*strip;
    const layer=rand(),depth=rand();
    const y=layer<.69?2.5+rand()*12.9:rand()*19.4;
    motes.push(central+(rand()-.5)*(layer<.69?8.4:13.),y,-5+depth*54,rand(),rand());
  }
  // Sample additional particles along the clearing where the canopy lets direct light reach.
  for(let i=0;i<2500;i++){
    const y=4.5+rand()*11.4,z=-4+rand()*49;
    const axis=-.74-.06*(z-10);
    motes.push(axis+(rand()-.5)*4.9,y,z,rand(),rand());
  }
  return new Float32Array(motes);
}
