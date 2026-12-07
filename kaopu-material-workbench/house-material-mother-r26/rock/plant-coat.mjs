import {referenceCoatFragment} from './codevember-moss.mjs';
import {shootStride,greenKinds,plantLayers} from './plant-shoots.mjs';
import {bindPlantUniforms,plantNear,plantFar} from './plant-surface.mjs';
import {fireflyLight,fireflyUniforms} from './firefly-light.mjs';

const coatVertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 root;
layout(location=1) in vec4 support;
layout(location=2) in vec4 habitat;
layout(location=3) in vec4 first;
layout(location=4) in vec4 second;
layout(location=5) in vec2 third;
uniform vec4 uPlantVariants[${greenKinds}];
uniform vec3 uPlantTraits[${greenKinds}];
uniform vec2 uPlantLayerSpecs[${greenKinds*plantLayers.length}];
uniform vec3 uCameraOrigin,uCameraTarget,iResolution;
uniform vec2 uInspectPan;
uniform float uCameraLens,uInspectZoom,uGreen,uPlantUnit,uKaopuMossGrowth;
out float vShell,vMoss,vSpecies2,vDead,vPillow,vDome,vCavity,vFibreScale,vVisible;
out vec4 vSpecies;
out vec3 vLocal,vLocalNormal,vWorldPos,vMossNormal,vPigmentScale;
void main() {
  float affinities[10]=float[10](first.x,first.y,first.z,first.w,second.x,second.y,second.z,second.w,third.x,third.y);
  vec4 w=vec4(0.);float coral=0.,sum=0.,width=0.,height=0.;
  vec3 tint=vec3(0.);
  for(int i=0;i<10;i++){
    float influence=uPlantTraits[i].z*affinities[i];
    if(influence<=0.) continue;
    vec4 species=uPlantVariants[i];
    vec2 scale=mix(vec2(.48),vec2(1.52),uPlantLayerSpecs[i*${plantLayers.length}]);
    float crownScale=mix(.14,1.72,species.z)*scale.y;
    // Secondary layers share the mantle and add their own surface shoots.
    for(int j=1;j<${plantLayers.length};j++) {
      if(float(j)>=species.w)break;
      float tierHeight=uPlantLayerSpecs[i*${plantLayers.length}+j].y;
      crownScale+=.025+.07*tierHeight;
    }
    width+=influence*mix(.12,1.9,species.y)*scale.x;
    height+=influence*crownScale;
    if(i==0)w.x+=influence;
    else if(i==1||i==5)w.y+=influence;
    else if(i==3||i==6||i==7)w.z+=influence;
    else if(i==4)coral+=influence;
    else w.w+=influence;
    vec3 dye=vec3(1.);
    if(i==3||i==6||i==7)dye=mix(vec3(.95,1.,.94),mix(vec3(.88,1.08,1.32),vec3(1.3,1.05,.69),1.-smoothstep(-.53,.74,support.y)),uPlantTraits[i].y);
    if(i==8)dye=vec3(.82,.93,1.1);
    if(i==9)dye=vec3(.20,.36,.57);
    tint+=influence*dye;
    sum+=influence;
  }
  sum=max(sum,.000001); width/=sum;height/=sum;
  vPigmentScale=tint/sum;vSpecies=w/sum;vSpecies2=coral/sum;
  vShell=float(gl_InstanceID)/15.;
  vCavity=clamp(support.w/uPlantUnit*6.,0.,.68);
  vPillow=clamp(.37+.72*habitat.x,0.,1.);vDome=habitat.y;
  vDead=.5+.5*sin(dot(root/uPlantUnit,vec3(3.4,-2.8,4.1)))*cos(dot(root/uPlantUnit,vec3(1.9,4.5,-2.4)));
  vVisible=uGreen-habitat.w+clamp(width-1.,-1.,1.)*.075;
  float maturity=smoothstep(.12,.84,uKaopuMossGrowth);
  vMoss=smoothstep(-.05,.26,vVisible)*maturity;
  float cush=vSpecies.w;
  float profile=mix(vMoss*vMoss,1.-(1.-vMoss)*(1.-vMoss),cush);
  float pil=mix(vPillow,mix(.9,1.,vPillow),cush);
  float bulge=profile*mix(.3,1.,pil)*(.068*uPlantUnit)*height*(dot(vSpecies,vec4(1.,.6,.5,1.7))+vSpecies2*.9);
  bulge*=mix(1.,mix(.5,1.,vDome),cush)*(1.-.85*vCavity);
  vec3 n=normalize(support.xyz);
  float nap=.027*uPlantUnit*height*clamp(width,.35,1.6);
  vWorldPos=root+n*(support.w*profile+bulge+nap*vShell*(1.-.6*vCavity));
  vLocal=(root+n*(support.w*profile+bulge))/uPlantUnit;vLocalNormal=n;vMossNormal=n;
  vFibreScale=max(.32,1.75*width);
  vec3 fw=normalize(uCameraTarget-uCameraOrigin),rt=normalize(cross(fw,vec3(0.,1.,0.))),up=cross(rt,fw);
  vec3 delta=vWorldPos-uCameraOrigin;
  float z=dot(fw,delta);vec2 ndc=vec2(dot(rt,delta),dot(up,delta))*uCameraLens*uInspectZoom-uInspectPan*z;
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
  const vao=gl.createVertexArray(),buffer=gl.createBuffer(),index=gl.createBuffer();
  let count=0;
  return {
    set(values,total,unit,skin) {
      const mesh=coatGeometry(values,total,unit,skin);
      gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
      let offset=0;
      for(const [i,size] of [3,4,4,4,4,2].entries()){
        gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,84,offset*4);offset+=size;
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      count=mesh.indices.length;
    },
    draw(uniforms) {
      if(!count||uniforms.uGreen<=0.)return;
      gl.useProgram(shader.program);gl.bindVertexArray(vao);
      bindPlantUniforms(gl,shader.fields,{...uniforms,'uPlantVariants[0]':uniforms['uPlantVariants[0]'].slice(0,greenKinds*4),
        'uPlantTraits[0]':uniforms['uPlantTraits[0]'].slice(0,greenKinds*3),
        'uPlantLayerSpecs[0]':uniforms['uPlantLayerSpecs[0]'].slice(0,greenKinds*plantLayers.length*2)});
      const culling=gl.isEnabled(gl.CULL_FACE);
      gl.enable(gl.CULL_FACE);
      gl.drawElementsInstanced(gl.TRIANGLES,count,gl.UNSIGNED_INT,0,16);
      if(!culling) gl.disable(gl.CULL_FACE);
    },
    dispose(){
      gl.deleteProgram(shader.program);gl.deleteVertexArray(vao);gl.deleteBuffer(buffer);gl.deleteBuffer(index);
    },
  };
}

