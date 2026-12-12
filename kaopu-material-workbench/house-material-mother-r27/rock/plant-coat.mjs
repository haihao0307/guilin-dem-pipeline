import {referenceCoatFragment} from './codevember-moss.mjs';
import {createBed} from './plant-bed.mjs';
import {shootStride,greenKinds,plantMeshKinds} from './plant-shoots.mjs';
import {bindPlantUniforms,plantNear,plantFar} from './plant-surface.mjs';
import {fireflyLight,fireflyUniforms} from './firefly-light.mjs';

const coatVertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 root;
layout(location=1) in vec4 support;
layout(location=2) in vec4 shape;
layout(location=3) in vec4 species;
layout(location=4) in vec4 terrain;
layout(location=5) in vec4 tint;
layout(location=6) in vec4 slope;
uniform vec3 uCameraOrigin,uCameraTarget,iResolution;
uniform vec2 uInspectPan;
uniform float uCameraLens,uInspectZoom,uPlantUnit;
out float vShell,vMoss,vSpecies2,vDead,vPillow,vDome,vCavity,vFibreScale,vVisible;
out vec4 vSpecies;
out vec3 vLocal,vLocalNormal,vWorldPos,vMossNormal,vPigmentScale;
void main() {
  vMoss=shape.x;
  vVisible=slope.w;
  vSpecies=species; vSpecies2=max(0.,1.-dot(species,vec4(1.)));
  vShell=float(gl_InstanceID)/15.;
  vPillow=terrain.x; vDome=terrain.y; vCavity=terrain.z; vDead=terrain.w;
  vFibreScale=shape.w;
  vPigmentScale=tint.rgb*tint.w;
  vec3 n=normalize(support.xyz);
  vec3 surfacePoint=root+n*shape.y;
  vWorldPos=surfacePoint+n*(shape.z*vShell*(1.-.6*vCavity));
  vLocal=root/uPlantUnit; vLocalNormal=n; vMossNormal=normalize(slope.xyz);
  vec3 fw=normalize(uCameraTarget-uCameraOrigin),rt=normalize(cross(fw,vec3(0.,1.,0.))),up=cross(rt,fw);
  vec3 delta=vWorldPos-uCameraOrigin;
  float z=dot(fw,delta); vec2 ndc=vec2(dot(rt,delta),dot(up,delta))*uCameraLens*uInspectZoom-uInspectPan*z;
  ndc.x*=iResolution.y/iResolution.x;
  gl_Position=vec4(ndc,z*(${plantFar}.0+${plantNear})/(${plantFar}.0-${plantNear})-2.*${plantFar}.0*${plantNear}/(${plantFar}.0-${plantNear}),z);
}`;

const fragment=referenceCoatFragment.replace('vec3 encodeCoat(vec3 c){',`
uniform vec3 uPlantLightScale,uPlantLightCentre,iResolution;
uniform float uKaopuGlowAmount,uCameraLens,uInspectZoom,uKaopuLeafFilm,uKaopuFilmRoughness;
${fireflyUniforms}
float studioFootprint(vec3 p){return max(.0001,length(p-uCameraOrigin)/(iResolution.y*uCameraLens*max(uInspectZoom,.35)));}
${fireflyLight}
vec3 encodeCoat(vec3 c){
 vec3 view=normalize(uCameraOrigin-vWorldPos),n=normalize(vMossNormal);
 if(uKaopuLeafFilm>0.){
   vec3 sun=angleLight(4.*normalize(vec3(1.,.6,.1)),uKeyAngles);
   float gloss=pow(max(dot(n,normalize(sun+view)),0.),mix(104.,16.,uKaopuFilmRoughness));
   c=c*(1.-.12*uKaopuLeafFilm)+uKeyTint*gloss*uKaopuLeafFilm*.23*uKeyPower;
 }
 if(uKaopuGlowAmount>0.){
   c+=kaopuLanterns(vWorldPos,n,view,c,.83,uPlantLightScale,uPlantLightCentre);
   c+=kaopuFireflies(uCameraOrigin,-view,length(uCameraOrigin-vWorldPos),uPlantLightScale,uPlantLightCentre);
 }`);

// Surface nets on the carrier's signed field give all shells one connected
// surface, including cavities and the regions between projected rock faces.
export function coatSkin({n,extent,field}) {
  const cells=new Int32Array(n*n*n).fill(-1),points=[],normals=[],indices=[];
  const step=2*extent/(n-1),stride=[1,n,n*n];
  const corner=[0,1,n,n+1,n*n,n*n+1,n*n+n,n*n+n+1];
  const ds=new Float32Array(8);
  for(let z=0;z<n-1;z++)for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){
    const cell=(z*n+y)*n+x;
    let mask=0;
    for(let c=0;c<8;c++){
      ds[c]=field[cell+corner[c]];
      if(ds[c]<0)mask|=1<<c;
    }
    if(!mask||mask===255)continue;
    const offset=[0,0,0],gradient=[0,0,0];let hits=0;
    for(let c=0;c<8;c++)for(let a=0;a<3;a++){
      const bit=1<<a;if(c&bit)continue;
      const d=c|bit;gradient[a]+=ds[d]-ds[c];
      if((ds[c]<0)===(ds[d]<0))continue;
      const t=ds[c]/(ds[c]-ds[d]);
      for(let k=0;k<3;k++)offset[k]+=((c>>k)&1)+(k===a?t:0);
      hits++;
    }
    const index=points.length;cells[cell]=index;
    points.push([x,y,z].map((k,a)=>(k+offset[a]/hits)*step-extent));
    const len=Math.hypot(...gradient)||1;
    normals.push(gradient.map(k=>k/len));
    for(let a=0;a<3;a++){
      if((ds[0]<0)===(ds[1<<a]<0))continue;
      const u=(a+1)%3,v=(a+2)%3,coord=[x,y,z];
      if(!coord[u]||!coord[v])continue;
      const b=cells[cell-stride[u]],c=cells[cell-stride[u]-stride[v]],d=cells[cell-stride[v]];
      if(b<0||c<0||d<0)continue;
      if(ds[0]<0)indices.push(index,b,c,index,c,d);
      else indices.push(index,d,c,index,c,b);
    }
  }
  return {points,normals,indices:new Uint32Array(indices)};
}

function coatGeometry(values,count,unit,skin) {
  const step=unit*.082,cells=new Map();
  const key=(x,y,z)=>((x+128)*257+y+128)*257+z+128;
  for(let i=0;i<count;i++){
    const o=i*shootStride;
    const k=key(Math.floor(values[o]/step),Math.floor(values[o+1]/step),Math.floor(values[o+2]/step));
    let cell=cells.get(k);
    if(!cell){cell=new Float64Array(22);cells.set(k,cell);}
    cell[21]++;
    for(let a=0;a<3;a++)cell[a]+=values[o+a];
    for(let a=0;a<4;a++)cell[3+a]+=values[o+21+greenKinds+a];
    cell[7]+=values[o+11];cell[8]+=values[o+12];cell[9]+=values[o+17];cell[10]+=values[o+shootStride-1];
    for(let a=0;a<greenKinds;a++)cell[11+a]+=values[o+21+a];
  }
  for(const cell of cells.values())for(let i=0;i<21;i++)cell[i]/=cell[21];
  const verts=new Float32Array(skin.points.length*21),occupancy=[];
  for(const [i,p] of skin.points.entries()){
    const n=skin.normals[i],ix=Math.floor(p[0]/step),iy=Math.floor(p[1]/step),iz=Math.floor(p[2]/step);
    const o=i*21;verts.set(p,o);let total=0;
    for(let x=ix-2;x<=ix+2;x++)for(let y=iy-2;y<=iy+2;y++)for(let z=iz-2;z<=iz+2;z++){
      const c=cells.get(key(x,y,z));if(!c)continue;
      const align=n[0]*c[3]+n[1]*c[4]+n[2]*c[5];
      if(align<=.10)continue;
      const d=((p[0]-c[0])**2+(p[1]-c[1])**2+(p[2]-c[2])**2)/(step*step);
      const w=align*align*Math.exp(-.92*d);total+=w;
      for(let a=3;a<21;a++)verts[o+a]+=w*c[a];
    }
    if(total<.0001){verts.set(n,o+3);verts[o+10]=2;continue;}
    for(let a=3;a<21;a++)verts[o+a]/=total;
    const mag=Math.hypot(verts[o+3],verts[o+4],verts[o+5])||1;
    for(let a=0;a<3;a++)verts[o+3+a]/=mag;
    occupancy.push(i);
  }
  // Preserve the artist's 0→100% coverage range after spatial smoothing.
  // An entirely covered swatch deliberately has one uniform zero rank.
  occupancy.sort((a,b)=>verts[a*21+10]-verts[b*21+10]);
  if(occupancy.length&&verts[occupancy.at(-1)*21+10]-verts[occupancy[0]*21+10]>.01){
    for(const [rank,i] of occupancy.entries())verts[i*21+10]=(rank+.5)/occupancy.length;
  }
  return {vertices:verts,indices:skin.indices};
}

export function createCoat(gl,link) {
  const shader=link(gl,coatVertex,fragment);
  const vao=gl.createVertexArray(),buffer=gl.createBuffer(),index=gl.createBuffer(),shape=gl.createBuffer();
  let count=0,bed,version=0;
  return {
    set(instances,unit,skin) {
      const {green}=instances;
      const mesh=coatGeometry(green.values,green.counts[0],unit,skin);
      bed=createBed(skin,mesh.vertices,unit,instances);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,84,0);
      gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,84,12);
      gl.bindBuffer(gl.ARRAY_BUFFER,shape);
      gl.bufferData(gl.ARRAY_BUFFER,bed.data.byteLength,gl.DYNAMIC_DRAW);
      for(let i=0;i<5;i++){
        gl.enableVertexAttribArray(2+i);
        gl.vertexAttribPointer(2+i,4,gl.FLOAT,false,80,i*16);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      count=mesh.indices.length;
      return bed;
    },
    update(settings,draws,fronds) {
      if(bed.update(settings)){
        version++;
        fronds.update(settings);
        gl.bindBuffer(gl.ARRAY_BUFFER,shape);
        gl.bufferSubData(gl.ARRAY_BUFFER,0,bed.data);
        for(const [i,k] of plantMeshKinds.entries()){
          if(!bed.attachments[k].enabled)continue;
          gl.bindBuffer(gl.ARRAY_BUFFER,draws[i].attachment);
          gl.bufferSubData(gl.ARRAY_BUFFER,0,bed.attachments[k].buffer);
        }
      }
      return bed.moving;
    },
    hasRoots(i){return bed.attachments[plantMeshKinds[i]||'green'].enabled;},
    get version(){return version;},
    cast(){gl.bindVertexArray(vao);gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);},
    draw(uniforms) {
      if(!count||!bed.active)return;
      gl.useProgram(shader.program);gl.bindVertexArray(vao);
      bindPlantUniforms(gl,shader.fields,uniforms);
      const culling=gl.isEnabled(gl.CULL_FACE);
      gl.enable(gl.CULL_FACE);
      gl.drawElementsInstanced(gl.TRIANGLES,count,gl.UNSIGNED_INT,0,16);
      if(!culling) gl.disable(gl.CULL_FACE);
    },
    dispose(){
      gl.deleteProgram(shader.program);gl.deleteVertexArray(vao);
      gl.deleteBuffer(shape);gl.deleteBuffer(buffer);gl.deleteBuffer(index);
      bed=null;
    },
  };
}

