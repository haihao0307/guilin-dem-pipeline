// A coat vertex, every attached frond, and the brush read one surface height.
// Geometry, adjacency, acceleration tables and GPU arrays are temporary. Their
// source is the signed rock surface plus the species controls and local marks.
// Field and brush equations adapted from Theo Tillberg, Codevember 05 (MIT).
import {domeAt,fbm3} from './codevember-moss.mjs';
import {greenKinds,plantKinds,shootStride} from './plant-shoots.mjs';
const N=plantKinds.length, M=greenKinds;
const clamp=x=>Math.max(0,Math.min(1,x));
function ramp(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
const frac=x=>x-Math.floor(x);
const cell=(i,j,k)=>((i+256)*512+j+256)*512+k+256;
const SIZE=20;
// Index each small face by its centre. Each shoot binds to a triangle, with
// barycentric coordinates, so it rides a sloping mound and does not float.
function attachmentIndex({points,indices},unit){
  const scale=23/unit,bins=new Map();
  for(let i=0;i<indices.length;i+=3){
    const a=points[indices[i]],b=points[indices[i+1]],c=points[indices[i+2]];
    const key=cell(Math.floor((a[0]+b[0]+c[0])*scale/3),
      Math.floor((a[1]+b[1]+c[1])*scale/3),Math.floor((a[2]+b[2]+c[2])*scale/3));
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(i);
  }
  return function attach(roots){
    const count=roots.length/shootStride;
    const links=new Uint32Array(count*3),weights=new Float32Array(count*3);
    const valid=new Uint8Array(count);
    let maxDistance=0,misses=0,unsupported=0;
    for(let i=0;i<count;i++){
      const o=i*shootStride,x=roots[o],y=roots[o+1],z=roots[o+2];
      const ix=Math.floor(x*scale),iy=Math.floor(y*scale),iz=Math.floor(z*scale);
      let score=Infinity,j=-1,u=0,v=0;
      for(const radius of [1,3,6]){
        for(let a=ix-radius;a<=ix+radius;a++)for(let b=iy-radius;b<=iy+radius;b++)for(let c=iz-radius;c<=iz+radius;c++){
          const bucket=bins.get(cell(a,b,c));if(!bucket)continue;
          for(let h=0;h<bucket.length;h++){
            const f=bucket[h],A=points[indices[f]],B=points[indices[f+1]],C=points[indices[f+2]];
            const px=x-A[0],py=y-A[1],pz=z-A[2];
            const ex=B[0]-A[0],ey=B[1]-A[1],ez=B[2]-A[2];
            const fx=C[0]-A[0],fy=C[1]-A[1],fz=C[2]-A[2];
            const ee=ex*ex+ey*ey+ez*ez,ff=fx*fx+fy*fy+fz*fz,ef=ex*fx+ey*fy+ez*fz;
            const ep=ex*px+ey*py+ez*pz,fp=fx*px+fy*py+fz*pz;
            const det=ee*ff-ef*ef;
            if(det<1.e-17)continue;
            let s=(ep*ff-fp*ef)/det,t=(fp*ee-ep*ef)/det;
            if(t<0||s<0||s+t>1){
              const ab=clamp(ep/ee),ac=clamp(fp/ff),bc=clamp((fp-ep+ee-ef)/(ee+ff-2*ef));
              const d1=ab*(ab*ee-2*ep),d2=ac*(ac*ff-2*fp);
              const q=1-bc,d3=q*(q*ee+2*bc*ef-2*ep)+bc*(bc*ff-2*fp);
              if(d3<=d1&&d3<=d2){s=q;t=bc;}
              else if(d1<d2){s=ab;t=0;}else{s=0;t=ac;}
            }
            const dist=(px-s*ex-t*fx)**2+(py-s*ey-t*fy)**2+(pz-s*ez-t*fz)**2;
            if(dist<score){score=dist;j=f;u=s;v=t;}
          }
        }
        if(j>=0)break;
      }
      if(j<0){misses++;continue;}
      // Some porous fields contain features narrower than one sampling cell.
      // Never attach those roots to a separate island across the air gap.
      if(score>(unit*.036)**2){unsupported++;continue;}
      valid[i]=1;
      maxDistance=Math.max(maxDistance,Math.sqrt(score));
      for(let k=0;k<3;k++)links[3*i+k]=indices[j+k];
      weights[i*3]=1-u-v;weights[i*3+1]=u;weights[i*3+2]=v;
    }
    return {roots,links,weights,count,maxDistance,misses,unsupported,valid,buffer:new Float32Array(count*8)};
  };
}

function neighbours({points,indices}) {
  const a=points.map(()=>[]);
  for (let i=0;i<indices.length;i+=3)for(let k=0;k<3;k++){
    const u=indices[i+k],v=indices[i+(k+1)%3];
    if(!a[u].includes(v))a[u].push(v);
    if(!a[v].includes(u))a[v].push(u);
  }
  return a;
}

function rules(settings){
  return settings.variants.map((v,i)=>{
    let height=(.14+1.58*v.height)*(.48+1.04*v.layerSpecs[0].height);
    for(let k=1;k<v.tiers;k++)height+=.025+.07*v.layerSpecs[k].height;
    const width=(.12+1.78*v.size)*(.48+1.04*v.layerSpecs[0].size);
    const amount=settings.amounts[i];
    return {height,width,tone:v.tone,amount,weight:amount/(1.02-amount*amount),
      ink:clamp(amount/plantKinds[i].amount),ash:plantKinds[i].ash};
  });
}

export function createBed(skin,habitat,unit,instances){
  const {points,normals}=skin;
  const n=points.length,near=neighbours(skin),attach=attachmentIndex(skin,unit);
  const attachments=Object.fromEntries(Object.entries(instances).map(([kind,{values}])=>[kind,attach(values)]));
  const raised=points.map(p=>p.slice()),marks=new Float32Array(n*N);
  const data=new Float32Array(n*SIZE),painted=new Float32Array(n*2);
  const marksUsed=new Uint8Array(N);
  const refWeights=new Float32Array(n*5),order=[0,1,3,2,4];
  const age=new Float32Array(n),cap=new Float32Array(n),erase=new Float32Array(n);
  const puff=new Float32Array(n),push=new Float32Array(n),speed=new Float32Array(n);
  const pillow=new Float32Array(n),cavity=new Float32Array(n),bias=new Float32Array(n*2);
  const lift=new Float32Array(n),soft=new Float32Array(n),weight=new Float64Array(M);
  const amplitude=new Float32Array(n),pointBins=new Map(),grid=8/unit;
  const binsFor=p=>p.map(x=>Math.floor(x*grid));
  let paintedCount=0,stale=true,animating=false,lastTime=0,revision='',active=false;
  for(let i=0;i<n;i++){
    const p=points[i],x=p[0]/unit,y=p[1]/unit,z=p[2]/unit,o=i*SIZE,h=i*21;
    const bucket=cell(...binsFor(p));
    if(!pointBins.has(bucket))pointBins.set(bucket,[]);
    pointBins.get(bucket).push(i);
    const field=fbm3(x*9,y*9,z*9,2,5)*.65+fbm3(x*22,y*22,z*22,2,6)*.35;
    pillow[i]=ramp(-.35,.35,field);
    data[o+9]=domeAt(x,y,z);
    data[o+11]=ramp(.12,.5,fbm3(x*3.2,y*3.2,z*3.2,3,42)+.35*fbm3(x*11,y*11,z*11,2,43));
    bias[i*2]=ramp(.05,.35,fbm3(x*2.5,y*2.5,z*2.5,3,77));
    bias[i*2+1]=ramp(0,.3,fbm3(x*2.2,y*2.2,z*2.2,3,91));
    const d=habitat[h+6]/unit;
    cavity[i]=clamp(d*6)*.68;
    amplitude[i]=.72+.28*clamp(.5+.5*field);
  }
  function mark(m,replay){
    const {point,normal,radius:r,kind,velocity,seed}=m;
    const [ix,iy,iz]=binsFor(point),steps=Math.ceil(r*grid),slow=1-velocity;
    const drift=.5+.5*Math.sin(seed*.0513),choice=new Float32Array(5);
    for(let k=0;k<5;k++)choice[k]=.6+.4*frac(seed*.7123+k*.32371);
    let count=0;
    for(let a=ix-steps;a<=ix+steps;a++)for(let b=iy-steps;b<=iy+steps;b++)for(let c=iz-steps;c<=iz+steps;c++){
      const bin=pointBins.get(cell(a,b,c));if(!bin)continue;
      for(const i of bin){
        const p=points[i],v=normals[i],d2=(p[0]-point[0])**2+(p[1]-point[1])**2+(p[2]-point[2])**2;
        if(d2>=r*r||v[0]*normal[0]+v[1]*normal[1]+v[2]*normal[2]<-.18)continue;
        const f=1-d2/(r*r),o=i*N;
        count++;
        if(kind===-2){
          const present=cap[i]>0;
          const cut=.67*f;
          erase[i]=Math.min(1,erase[i]+1.4*f);
          age[i]=Math.max(0,age[i]-cut);cap[i]=Math.max(0,cap[i]-cut);
          push[i]=Math.max(0,push[i]-.4*f);
          if(cap[i]<.03){marks.fill(0,o,o+N);age[i]=cap[i]=push[i]=0;}
          if(present&&cap[i]===0)paintedCount--;
          if(replay)puff[i]=push[i];
          continue;
        }
        if(!cap[i])paintedCount++;
        if(kind>=0)marksUsed[kind]=1;
        else marksUsed.fill(1,0,5);
        if(age[i]>.2){
          const offset=(seed%10931)*.087;
          const shift=fbm3(p[0]*9/unit+offset,p[1]*9/unit+offset*.73,p[2]*9/unit+offset*.61,2,5);
          pillow[i]=clamp(pillow[i]+shift*f*.12);
          push[i]=Math.min(.30,push[i]+.02*f);
          if(!replay)speed[i]=Math.min(1.5,speed[i]+f*.5);
        }
        // The cap and elastic pressure act on the whole rooted colony. Different
        // species blend at the same point instead of replacing a screen colour.
        const target=(.10+.90*f)*(kind===-1?.55+.45*slow:1);
        cap[i]=Math.max(cap[i],target);
        age[i]=replay?cap[i]:Math.max(age[i],.75*cap[i]);
        if(replay)puff[i]=push[i];
        const group=kind>=M?M:0,end=kind>=M?N:M;
        const ink=.50*f;
        if(kind===-1){
          const up=v[1];
          const w0=(.5+.5*choice[0])*(.6+.4*velocity)*(.6+.4*(1-drift));
          const w1=(.4+.6*choice[1])*ramp(.2,1,.6-up);
          const w2=(.4+.6*choice[3])*ramp(.1,.8,up)*(.3+.7*slow)*(.5+.5*drift);
          const w3=(.3+.7*choice[2])*bias[2*i]*(.4+.6*velocity)*ramp(-.2,.5,up);
          const w4=(.3+.7*choice[4])*bias[2*i+1]*ramp(-.4,.4,up);
          const den=ink/(w0+w1+w2+w3+w4);
          marks[o]+=w0*den;marks[o+1]+=w1*den;marks[o+2]+=w2*den;marks[o+3]+=w3*den;marks[o+4]+=w4*den;
        }else marks[o+kind]+=ink;
        let total=0;
        for(let k=group;k<end;k++)total+=marks[o+k];
        if(total>0)for(let k=group;k<end;k++)marks[o+k]/=total;
      }
    }
    stale=true;
    if(!replay)animating=true;
    return count;
  }

  function simulate(dt){
    let moving=false;
    for(let i=0;i<n;i++){
      if(age[i]<cap[i]){
        age[i]=Math.min(cap[i],age[i]+dt*.12*amplitude[i]);
        moving=true;
      }
      if(Math.abs(puff[i]-push[i])<.0002&&Math.abs(speed[i])<.002)continue;
      const count=Math.max(1,Math.ceil(dt*240)),h=dt/count;
      let v=speed[i],x=puff[i];
      for(let k=0;k<count;k++){v+=((push[i]-x)*400-40*v)*h;x+=v*h;}
      puff[i]=x;speed[i]=v;moving=true;
    }
    animating=moving;
  }

  function compute(settings,rules){
    const growth=ramp(.12,.84,settings.mossGrowth);
    const green=settings.greenMoss;
    active=false;
    for(let i=0;i<n;i++){
      const h=i*21,o=i*SIZE,m=i*N;
      let sum=0,hand=0,gold=0;
      for(let j=0;j<M;j++){
        weight[j]=habitat[h+11+j]*rules[j].weight;
        sum+=weight[j];hand+=marks[m+j]*rules[j].ink;
      }
      for(let j=M;j<N;j++)gold+=marks[m+j]*rules[j].ink;
      const coverage=clamp(hand*age[i]);
      painted[2*i]=coverage;painted[2*i+1]=clamp(gold*age[i]);
      const paintedShare=hand>0?(green>0&&sum>0?ramp(.02,.60,coverage):1):0;
      const original=sum>0?(1-paintedShare)/sum:0,added=hand>0?paintedShare/hand:0;
      let feather=0,star=0,ash=0,cush=0,coral=0,width=0,height=0,red=0,gr=0,blue=0;
      for(let j=0;j<M;j++){
        const r=rules[j],influence=weight[j]*original+marks[m+j]*r.ink*added;
        if(j<5)refWeights[5*i+order[j]]=influence;
        if(influence<=0)continue;
        height+=r.height*influence;width+=r.width*influence;
        if(j===0)feather+=influence;else if(j===1||j===5)star+=influence;
        else if(r.ash)ash+=influence;else if(j===4)coral+=influence;else cush+=influence;
        let a=1,b=1,c=1;
        if(r.ash){
          const warm=1-ramp(-.53,.74,habitat[h+4]);
          a=.95+r.tone*(-.07+.42*warm);b=1+r.tone*(.08-.03*warm);c=.94+r.tone*(.38-.63*warm);
        }else if(j===8){a=.82;b=.93;c=1.1;}else if(j===9){a=.20;b=.36;c=.57;}
        red+=influence*a;gr+=influence*b;blue+=influence*c;
      }
      const rank=green-habitat[h+10]+Math.max(-1,Math.min(1,width-1))*.075;
      const base=green>0&&sum>0?ramp(-.028,.235,rank)*(1-erase[i]):0;
      const mass=Math.max(base,coverage)*growth;
      data[o]=mass;
      data[o+2]=unit*.0140*height*Math.max(.35,Math.min(1.6,width));
      data[o+3]=Math.max(.25,.96*width);
      data[o+4]=feather;data[o+5]=star;data[o+6]=ash;data[o+7]=cush;
      data[o+8]=pillow[i];data[o+10]=cavity[i];
      data[o+12]=red;data[o+13]=gr;data[o+14]=blue;
      data[o+19]=mass>.01?Math.max(rank*(1-erase[i]),coverage*.3):-.02;
      const profile=mass*mass*(1-cush)+mass*(2-mass)*cush;
      const pil=pillow[i]*(1-cush)+(.9+.1*pillow[i])*cush;
      const pillowLift=profile*(.3+.7*pil)*(feather+.6*star+.5*ash+1.7*cush+.9*coral)*(1-.5*(1-data[o+9])*cush);
      const pressure=puff[i]*1.4*ramp(0,.30,mass);
      lift[i]=profile*habitat[h+6]+.079*unit*height*(pillowLift+pressure)*(1-.85*cavity[i]);
      if(mass>.012)active=true;
    }
    // One geodesic smoothing step rounds brush shoulders. Accents inside the
    // velvet remain at their original three frequencies in the fragment pass.
    for(let i=0;i<n;i++){
      const ring=near[i];let mean=0;
      for(let k=0;k<ring.length;k++)mean+=lift[ring[k]];
      soft[i]=lift[i]*.63+.37*mean/Math.max(1,ring.length);
      const h=i*21,p=points[i],q=raised[i];
      for(let c=0;c<3;c++)q[c]=p[c]+habitat[h+3+c]*soft[i];
    }
    for(let i=0;i<n;i++){
      const h=i*21,o=i*SIZE,ring=near[i],p=raised[i];
      let dx=0,dy=0,dz=0,cup=0;
      for(let k=0;k<ring.length;k++){
        const j=ring[k],q=points[j],a=points[i],s=soft[j]-soft[i];
        const x=q[0]-a[0],y=q[1]-a[1],z=q[2]-a[2];
        const inv=s/Math.max(.000015*unit*unit,x*x+y*y+z*z);
        dx+=x*inv;dy+=y*inv;dz+=z*inv;
        const b=raised[j];
        cup+=Math.max(0,(b[0]-p[0])*habitat[h+3]+(b[1]-p[1])*habitat[h+4]+(b[2]-p[2])*habitat[h+5]-.001*unit);
      }
      const k=1.42/Math.max(1,ring.length);
      const x=habitat[h+3]-dx*k,y=habitat[h+4]-dy*k,z=habitat[h+5]-dz*k;
      const inv=1/(Math.sqrt(x*x+y*y+z*z)||1);
      data[o+1]=soft[i];
      data[o+15]=1-.48*ramp(.001,.015,cup/(unit*Math.max(1,ring.length)));
      data[o+16]=x*inv;data[o+17]=y*inv;data[o+18]=z*inv;
    }
  }
  function transfer(group,set,rules){
    const {roots,links,weights,buffer,count}=set;
    const grass=group!=='green',start=grass?M:0,end=grass?N:M;
    for(let i=0;i<count;i++){
      let level=0,mass=0,clump=0,shade=0,smudge=0,coat=0;
      const r=i*shootStride,o=8*i;
      if(!set.valid[i]){buffer[o+3]=-1;continue;}
      for(let k=0;k<3;k++){
        const a=links[3*i+k],w=weights[3*i+k],d=SIZE*a,p=raised[a];
        level+=w*((p[0]-roots[r])*roots[r+31]+(p[1]-roots[r+1])*roots[r+32]+(p[2]-roots[r+2])*roots[r+33]);
        mass+=w*data[d];clump+=w*pillow[a];shade+=w*data[d+15];
        coat+=w*painted[2*a+(grass?1:0)];
        smudge+=w*erase[a];
      }
      const chance=frac(roots[r+10]*7.113+roots[r+14]*3.173);
      let form=-1;
      if(coat>.015&&group!=='capsule'){
        let total=0;
        for(let j=start;j<end;j++){
          let wt=0;
          for(let k=0;k<3;k++)wt+=weights[i*3+k]*marks[links[i*3+k]*N+j];
          weight[j-start]=wt*rules[j].ink;total+=weight[j-start];
        }
        let choice=total*chance;
        for(let j=start;j<end;j++){choice-=weight[j-start];if(choice<0){form=j;break;}}
      }
      buffer[o]=Math.max(-.012*unit,Math.min(.45*unit,level))-.0025*unit;
      buffer[o+1]=mass;buffer[o+2]=clump;buffer[o+3]=shade;
      buffer[o+4]=form;buffer[o+5]=coat;buffer[o+6]=smudge;buffer[o+7]=chance;
    }
  }
  return {
    skin,unit,raised,data,attachments,mark,refWeights,
    get hasPaint(){return paintedCount>0;},get active(){return active;},
    get moving(){return animating;},
    update(settings){
      const key=JSON.stringify([settings.greenMoss,settings.yellowGrass,settings.mossGrowth,settings.soloKind,settings.variants]);
      if(!stale&&!animating&&revision===key)return false;
      const now=performance.now();
      if(animating)simulate(Math.min(.067,Math.max(.003,(now-lastTime)*.001)));
      lastTime=now;revision=key;stale=false;
      const controls=rules(settings);
      compute(settings,controls);
      // The five source brushes already have their own eight-ribbon renderer.
      // When painting them on bare rock, the additional grass and local variants
      // have no live roots. Don't resubmit those meshes on each spring tick.
      const green=settings.greenMoss>0, gold=settings.yellowGrass>0;
      const hasStroke=(start,end)=>paintedCount>0&&marksUsed.subarray(start,end).some(Boolean);
      attachments.green.enabled=green||hasStroke(5,M)||(hasStroke(2,3)&&settings.variants[2].tiers>1);
      attachments.gold.enabled=gold||hasStroke(M,N);
      attachments.capsule.enabled=green&&gold;
      for(const [name,group] of Object.entries(attachments))if(group.enabled)transfer(name,group,controls);
      return true;
    }
  };
}

