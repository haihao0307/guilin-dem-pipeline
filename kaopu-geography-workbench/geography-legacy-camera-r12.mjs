import {bindCamera,cameraGLSL} from './geography-camera-r04.mjs';

const routeCamera=(basis,sx,sy,forward,origin,ray)=>`
if(uGeoOn>.5){
  vec3 displaced=geoLens(vec3(${sx},${sy},1.));
  ${ray}=normalize(${basis}*displaced);
  ${origin}+=${basis}*uGeoOffset;
}`;
const edits={
 more:['rd=normalize(mat3(rx,ry,rz)*rd);',routeCamera('mat3(rx,ry,rz)','uvn.x*tan(60.*RADIAN)','uvn.y*tan(60.*RADIAN)','rz','ro','rd'),[4,2,12],.4],
 cave:['rd.xy = rot2(path(lookAt.z).x/32.)*rd.xy;',routeCamera('mat3(right,up,forward)','FOV*u.x','FOV*u.y','forward','ro','rd'),[1.5,1.0,12],.25],
 canyon:['rd.xy = rot2(path(lookAt.z).x/64.)*rd.xy;',routeCamera('mat3(right,up,forward)','FOV*u.x','FOV*u.y','forward','ro','rd'),[5,3,32],.8],
 crater:['vec3 rd = normalize(scrCoord - ro),hit;',routeCamera('mat3(u,v,vpn)','uv.x*iResolution.x/iResolution.y','uv.y','vpn','ro','rd'),[22,16,40],2],
 snow:['vec3 from=origin+move(dir);','if(uGeoOn>.5){dir=normalize(geoLens(dir));from+=uGeoOffset;}',[4,4,10],.3],
 endless:['vec3 Dir=normalize(vec3(uv*vec2(aspect,1.0),1.0))*cam;','if(uGeoOn>.5){Dir=normalize(geoLens(vec3(uv*vec2(aspect,1.0),1.0))*cam);Pos+=uGeoOffset;oPos=Pos;}',[.025,.025,.13],.021],
 submarineOriginal10:['vec3 dir = camMat * normalize( vec3(uv,cos((length(uv)))));','if(uGeoOn>.5){dir=normalize(camMat*geoLens(vec3(uv,cos(length(uv)))));camPos+=camMat*uGeoOffset;}',[15,10,55],1.6]
};
window.KaoLegacyCameraR12={
 mount(key,panel,canvas,invalidate){
  const edit=edits[key];
  return edit?bindCamera(panel,canvas,{travel:edit[2],stride:edit[3]},invalidate):null;
 },
 adapt(key,source){
  const edit=edits[key];
  if(!edit)return source;
  const e=source.indexOf(edit[0]);
  if(e<0)throw Error('未找到本场景的 3D 相机接口');
  const newline=source.indexOf('\n')+1;
  return source.slice(0,newline)+'precision highp float;\n'+cameraGLSL+'\n'+source.slice(newline,e)+edit[0]+edit[1]+source.slice(e+edit[0].length);
 }
};

