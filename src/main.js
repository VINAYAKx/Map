import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {buildCity,buildBlock} from './city.js';
import {U} from './materials.js';
import {setAnisotropy,noiseTexture} from './textures.js';
import {segments} from './geom.js';
import {trees,greenSpots,rooftops,sidewalks,furniture} from './props.js';
import {buildTraffic,makePlayerCar} from './traffic.js';
import {createWorld} from './physics.js';
import {makeAudio} from './audio.js';
import {makeControls} from './controls.js';

const NY=new URLSearchParams(location.search).get('map')==='newyork';
const $=id=>document.getElementById(id),mobile=matchMedia('(pointer:coarse)').matches;
const canvas=$('c'),renderer=new THREE.WebGLRenderer({canvas,antialias:true});
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x8899bb,.00028);
const camera=new THREE.PerspectiveCamera(55,1,1,30000);

const skyU={top:{value:new THREE.Color()},hor:{value:new THREE.Color()},sunDir:{value:new THREE.Vector3(0,1,0)},sunCol:{value:new THREE.Color()},night:U.night,time:U.time};
const skyMat=new THREE.ShaderMaterial({uniforms:skyU,side:THREE.BackSide,depthWrite:false,fog:false,
 vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform vec3 top,hor,sunDir,sunCol;uniform float night,time;varying vec3 d;
 float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
 float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
 void main(){vec3 n=normalize(d);vec3 c=mix(hor,top,pow(max(n.y,0.),.5));
 float s=max(dot(n,sunDir),0.);c+=sunCol*(pow(s,900.)*5.+pow(s,10.)*.22)*(1.-night*.6);
 c+=night*step(.998,h(floor(n.xz*260./(n.y+1.))))*step(.05,n.y)*.8;
 vec2 p=n.xz/(n.y+.12)*1.6+time*.006;float cl=n2(p)*.6+n2(p*2.7)*.3+n2(p*6.)*.1;
 c=mix(c,mix(hor,sunCol,.55)*(1.-night*.75),smoothstep(.52,.82,cl)*smoothstep(.0,.2,n.y)*.8);
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(12000,32,16),skyMat);sky.frustumCulled=false;scene.add(sky);
const sun=new THREE.DirectionalLight();sun.castShadow=true;sun.shadow.mapSize.set(mobile?1024:2048,mobile?1024:2048);
sun.shadow.bias=-.0002;sun.shadow.normalBias=.35;
const hemi=new THREE.HemisphereLight();scene.add(sun,sun.target,hemi);
const horizon=new THREE.Mesh(new THREE.CircleGeometry(20000,48).rotateX(-Math.PI/2),new THREE.MeshLambertMaterial({color:0x4d5a45}));horizon.position.y=-140;scene.add(horizon);

const pmrem=new THREE.PMREMGenerator(renderer),envScene=new THREE.Scene();envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100,32,16),skyMat));
// a ring of dark towers so glass and wet streets reflect a city, not just sky
const skylineMat=new THREE.MeshBasicMaterial({color:0x20242a});
for(let i=0;i<70;i++){const a=i/70*6.283,h=3+((i*37)%19);const m=new THREE.Mesh(new THREE.BoxGeometry(5,h,4),skylineMat);m.position.set(Math.cos(a)*48,h/2-2,Math.sin(a)*48);m.lookAt(0,h/2-2,0);envScene.add(m);}
const floorMat=new THREE.MeshBasicMaterial({color:0x2a2a28});const envFloor=new THREE.Mesh(new THREE.CircleGeometry(60,24).rotateX(-Math.PI/2),floorMat);envFloor.position.y=-2;envScene.add(envFloor);
let envRT,envHour=-9;
function refreshEnv(){const day=1-U.night.value*.85;skylineMat.color.setRGB(.06*day+.004,.07*day+.004,.085*day+.006);floorMat.color.setRGB(.12*day,.11*day,.095*day);const next=pmrem.fromScene(envScene,0,1,200);scene.environment=next.texture;envRT?.dispose();envRT=next;}

// hour, zenith, horizon, sun colour, sun power, fill, exposure
const K=[[0,0x040920,0x17213f,0x9fb4ee,.55,.9,1.2],[5,0x0b1438,0x333a63,0x9fb4ee,.55,.9,1.2],[6.5,0x4a639f,0xf2a672,0xffb066,2,.7,1],[12,0x6e8db3,0xc3ced8,0xffedd2,3.0,1.9,1.15],[17,0x3f66b0,0xf0c08a,0xffbd70,2.6,.8,.95],[18.6,0x35306e,0xef6a6a,0xff7440,1.3,.65,1.05],[20,0x0b1438,0x333a63,0x9fb4ee,.55,.9,1.2],[24,0x040920,0x17213f,0x9fb4ee,.55,.9,1.2]];
const cA=new THREE.Color(),cB=new THREE.Color(),mixC=(t,a,b,f)=>t.copy(cA.setHex(a)).lerp(cB.setHex(b),f);
const sunDir=skyU.sunDir.value;let hour=11;
function setTime(h){
 hour=h=(h+24)%24;let i=0;while(i<K.length-2&&h>K[i+1][0])i++;
 const a=K[i],b=K[i+1],f=(h-a[0])/(b[0]-a[0]),L=THREE.MathUtils.lerp,S=THREE.MathUtils.smoothstep;
 mixC(skyU.top.value,a[1],b[1],f);mixC(skyU.hor.value,a[2],b[2],f);mixC(skyU.sunCol.value,a[3],b[3],f);
 const day=h>5.5&&h<19.4,ang=day?(h-5.5)/13.9*Math.PI:((h-19.4+24)%24)/10.1*Math.PI;
 sunDir.set(Math.cos(ang),Math.max(Math.sin(ang),.12),.4).normalize();
 U.night.value=Math.max(S(h,17.4,19.8),1-S(h,5,7));
 sun.color.copy(skyU.sunCol.value);sun.intensity=L(a[4],b[4],f);
 hemi.color.copy(skyU.top.value).lerp(skyU.hor.value,.5).lerp(cA.setHex(0x7488b8),U.night.value*.85);hemi.groundColor.setHex(0x6d685e);hemi.intensity=L(a[5],b[5],f)+U.night.value*.6;
 renderer.toneMappingExposure=L(a[6],b[6],f);scene.fog.color.copy(skyU.hor.value);
 $('clock').textContent=String(Math.floor(h)).padStart(2,'0')+':'+String(Math.floor(h%1*60)).padStart(2,'0');$('time').value=h;
 if(Math.abs(h-envHour)>.25){envHour=h;refreshEnv();}
}

const composer=new EffectComposer(renderer,new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:4}));
composer.addPass(new RenderPass(scene,camera));
const bloom=new UnrealBloomPass(new THREE.Vector2(512,512),.45,.4,1.0);composer.addPass(bloom);composer.addPass(new OutputPass());

const QUALITY=['High','Balanced','Low'];let quality=mobile?1:0;
function applyQuality(){
 const dpr=Math.min(devicePixelRatio,[2,1.5,1][quality]),w=canvas.clientWidth,h=canvas.clientHeight;
 renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);composer.setPixelRatio(dpr);composer.setSize(w,h);
 camera.aspect=w/h;camera.updateProjectionMatrix();sun.castShadow=quality<2;$('quality').textContent='Graphics: '+QUALITY[quality];
}

let life,controls,city,auto=false;const audio=makeAudio();
const culls=[];
const pause=text=>{$('loading').textContent=text;return new Promise(r=>setTimeout(r,30));};
// nearest road segment, used to place the walker and the car
const nearestStreet=roads=>p=>{let best=null,d=Infinity;for(const s of roads){const x=(s.A.x+s.B.x)/2,z=(s.A.z+s.B.z)/2,q=(x-p.x)**2+(z-p.z)**2;if(q<d&&s.L>12&&s.width>4){d=q;best=s;}}
 return best&&{x:(best.A.x+best.B.x)/2,z:(best.A.z+best.B.z)/2,yaw:Math.atan2(best.B.x-best.A.x,best.B.z-best.A.z)};};
async function start(){
 setAnisotropy(renderer.capabilities.getMaxAnisotropy());
 await pause('Making textures…');U.noiseTex.value=noiseTexture(1024);
 const gltf=await new GLTFLoader().loadAsync(NY?'./new_york_city.glb':'./city_test.glb',e=>$('loading').textContent='Loading city… '+(e.loaded/1e6).toFixed(0)+' MB');
 await pause('Building streets…');
 let world,streetAt;
 if(NY){
  city=buildBlock(gltf.scene);scene.add(city.root);horizon.position.y=-.6;horizon.material.color.setHex(0x55524c);
  life={update(){},stats:{}};world=createWorld({walls:city.walls,heightAt:city.heightAt});
  streetAt=()=>({x:-40,z:0,yaw:0});
  // find an open spot and a clear heading
  for(let r=20;r<110;r+=3){let found=null;for(let k=0;k<32&&!found;k++){const x=Math.cos(k/32*6.283)*r,z=Math.sin(k/32*6.283)*r;
    for(const yaw of [0,1.571,3.142,4.712])if([[0,0],[3,0],[-3,0],[0,3],[0,-3]].every(([i,j])=>world.raycast({x,y:1,z},{x:x+i,y:1,z:z+j})>=1)&&world.raycast({x,y:1,z},{x:x+Math.sin(yaw)*40,y:1,z:z+Math.cos(yaw)*40})>=1){found={x,z,yaw};break;}}
   if(found){streetAt=()=>found;break;}}
 }else{
  city=buildCity(gltf.scene);scene.add(city.root);
  const g=city.groups,surfaces=[];
  const add=(k,type)=>g[k]&&surfaces.push({pos:g[k].attributes.position.array,type});
  add('avenue','asphalt');add('street','asphalt');const roadWorld=createWorld({walls:[],surfaces:[...surfaces],heightAt:()=>-1e9});
  const onRoad=(x,z,y)=>roadWorld.ground(x,z,y+.5).y>-1e8;
  await pause('Paving and planting…');
  const curbs=sidewalks(city.root,culls,city.roads,onRoad,mobile);
  add('path','concrete');add('plaza','concrete');add('green','turf');add('forest','turf');surfaces.push({pos:curbs,type:'concrete'});
  trees(city.root,culls,greenSpots(g,mobile),mobile);
  const roofStats=rooftops(city.root,culls,g.roof,mobile);
  const lampHeads=furniture(city.root,culls,city.roads,onRoad,mobile);
  life=buildTraffic({roads:city.roads,walkways:segments([g.path]),lampHeads,roofGeo:g.roof,heightAt:city.heightAt},mobile);scene.add(life.root);
  Object.assign(life.stats,roofStats);
  await pause('Building collision grid…');
  world=createWorld({walls:city.walls,surfaces,heightAt:city.heightAt});
  streetAt=nearestStreet(city.roads);
 }
 const car=makePlayerCar();car.visible=false;scene.add(car,car.userData.beam);
 controls=makeControls(camera,canvas,{world,heightAt:city.heightAt,streetAt,car,traffic:()=>life.carList?.filter(m=>m.s)??[],night:U.night});controls.reset();
 if(NY){camera.position.set(190,150,230);camera.lookAt(0,20,0);}
 applyQuality();addEventListener('resize',applyQuality);setTime(hour);$('loading').hidden=true;
 window.game={city,life,camera,controls,setTime,renderer,scene,world,culls};
 const clock=new THREE.Clock();let frames=0,since=0;
 renderer.info.autoReset=false;
 renderer.setAnimationLoop(()=>{
  const raw=clock.getDelta(),dt=Math.min(raw,.05);U.time.value+=dt;
  if(auto)setTime(hour+dt*.25);
  const focus=controls.update(dt),alt=camera.position.y-city.heightAt(camera.position.x,camera.position.z);
  life.update(dt,U.time.value,focus,U.night.value);audio.update(U.time.value,alt,U.night.value);
  sky.position.copy(camera.position);
  const onFoot=controls.mode==='walk'||controls.mode==='drive',span=onFoot?70:THREE.MathUtils.clamp(camera.position.distanceTo(focus)*.9,120,900),sc=sun.shadow.camera;
  if(Math.abs(sc.right-span)>span*.1){Object.assign(sc,{left:-span,right:span,top:span,bottom:-span,near:10,far:4000});sc.updateProjectionMatrix();}
  const texel=span*2/sun.shadow.mapSize.x;focus.x=Math.round(focus.x/texel)*texel;focus.z=Math.round(focus.z/texel)*texel;sun.target.position.copy(focus);sun.position.copy(focus).addScaledVector(sunDir,1800);
  camera.near=controls.mode==='drive'||controls.mode==='walk'?.3:THREE.MathUtils.clamp(alt*.03,.8,12);camera.updateProjectionMatrix();
  scene.fog.density=alt>600?.00012:.00022;
  for(const c of culls){const b=c.mesh.boundingSphere??c.mesh.geometry.boundingSphere;c.mesh.visible=camera.position.distanceTo(b.center)-b.radius<c.maxDist;}
  renderer.info.reset();
  bloom.enabled=quality===0||U.night.value>.2;
  quality===0||(quality===1&&bloom.enabled)?composer.render():renderer.render(scene,camera);
  frames++;since+=raw;if(since>.5){$('stats').textContent=(controls.mode==='drive'?Math.round(controls.speed)+' km/h · ':'')+Math.round(frames/since)+' fps · '+renderer.info.render.calls+' draws · '+(renderer.info.render.triangles/1000|0)+'k tris';frames=since=0;}
 });
}

$('time').oninput=e=>{setTime(+e.target.value);};
document.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>setTime(+b.dataset.t));
$('auto').onclick=()=>{auto=!auto;$('auto').setAttribute('aria-pressed',auto);};
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{controls?.setMode(b.dataset.mode);document.querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',x===b));if(b.dataset.mode!=='orbit'&&innerWidth<700)$('panel').hidden=true;});
$('reset').onclick=()=>{controls?.reset();document.querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.mode==='orbit'));};
$('quality').onclick=()=>{quality=(quality+1)%3;applyQuality();};
$('sound').onclick=()=>$('sound').setAttribute('aria-pressed',audio.toggle());
$('menu').onclick=()=>{$('panel').hidden=!$('panel').hidden;};
start().catch(e=>{$('loading').textContent='Could not start: '+e.message;console.error(e);});
