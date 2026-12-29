import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

const $=id=>document.getElementById(id);
const renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:true});
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
let low=false;
const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x8899bb,0.0015);
const camera=new THREE.PerspectiveCamera(50,1,0.1,6000);
const controls=new OrbitControls(camera,$('c'));controls.enableDamping=true;controls.maxPolarAngle=Math.PI*0.49;controls.autoRotateSpeed=0.6;

const skyU={top:{value:new THREE.Color()},hor:{value:new THREE.Color()},sunDir:{value:new THREE.Vector3()},sunCol:{value:new THREE.Color()},night:{value:0}};
const skyMat=new THREE.ShaderMaterial({uniforms:skyU,side:THREE.BackSide,depthWrite:false,fog:false,
 vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform vec3 top,hor,sunDir,sunCol;uniform float night;varying vec3 d;
 void main(){vec3 n=normalize(d);vec3 c=mix(hor,top,pow(max(n.y,0.),.55));
 float s=max(dot(n,sunDir),0.);c+=sunCol*(pow(s,900.)*6.+pow(s,12.)*.25);
 float h=fract(sin(dot(floor(n*320.),vec3(12.9,78.2,37.7)))*43758.5);
 c+=night*step(.997,h)*step(.05,n.y)*.7;gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(3000,32,16),skyMat);scene.add(sky);
const sun=new THREE.DirectionalLight();sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-130,right:130,top:130,bottom:-130,near:1,far:800});
sun.shadow.bias=-0.0004;sun.shadow.normalBias=0.6;
const hemi=new THREE.HemisphereLight();scene.add(sun,hemi);
const ground=new THREE.Mesh(new THREE.CircleGeometry(2500,64),new THREE.MeshStandardMaterial({color:0x1b2a3a,roughness:0.35,metalness:0.2}));
ground.rotation.x=-Math.PI/2;ground.position.y=-0.3;ground.receiveShadow=true;scene.add(ground);

const pmrem=new THREE.PMREMGenerator(renderer);const envScene=new THREE.Scene();envScene.add(new THREE.Mesh(sky.geometry,skyMat));
let envRT,envTimer;
function refreshEnv(){clearTimeout(envTimer);envTimer=setTimeout(()=>{const next=pmrem.fromScene(envScene,0,1,5000);scene.environment=next.texture;envRT?.dispose();envRT=next;},120);}

// hour, zenith, horizon, sun colour, sun power, fill, exposure
const K=[[0,0x050a1f,0x121c3a,0xaabbee,.5,.35,1.15],[5,0x0b1438,0x2a2f55,0xaabbee,.4,.35,1.15],[6.5,0x4a5f9e,0xf2a672,0xffb066,2,.6,1],[12,0x3d7fd6,0xbcd6ee,0xfff4e0,3.2,1,.9],[17,0x4a6fb8,0xf0c08a,0xffc27a,2.6,.7,1],[18.4,0x35306e,0xef6a6a,0xff7840,1.4,.55,1.05],[20,0x0b1438,0x2a2f55,0xaabbee,.45,.35,1.15],[24,0x050a1f,0x121c3a,0xaabbee,.5,.35,1.15]];
const cA=new THREE.Color(),cB=new THREE.Color();
const mixC=(t,a,b,f)=>t.copy(cA.setHex(a)).lerp(cB.setHex(b),f);
function setTime(h){
 let i=0;while(i<K.length-2&&h>K[i+1][0])i++;
 const a=K[i],b=K[i+1],f=(h-a[0])/(b[0]-a[0]),L=THREE.MathUtils.lerp;
 mixC(skyU.top.value,a[1],b[1],f);mixC(skyU.hor.value,a[2],b[2],f);mixC(skyU.sunCol.value,a[3],b[3],f);
 const day=h>5.5&&h<19.2;
 const ang=day?(h-5.5)/13.7*Math.PI:((h-19.2+24)%24)/10.3*Math.PI;
 const dir=new THREE.Vector3(Math.cos(ang),Math.max(Math.sin(ang),.08),.35).normalize();
 skyU.sunDir.value.copy(dir);skyU.night.value=day?0:1;
 sun.position.copy(dir).multiplyScalar(300);sun.color.copy(skyU.sunCol.value);sun.intensity=L(a[4],b[4],f);
 hemi.color.copy(skyU.top.value);hemi.groundColor.copy(skyU.hor.value);hemi.intensity=L(a[5],b[5],f);
 renderer.toneMappingExposure=L(a[6],b[6],f);scene.fog.color.copy(skyU.hor.value);
 $('clock').textContent=String(Math.floor(h)%24).padStart(2,'0')+':'+String(Math.floor((h%1)*60)).padStart(2,'0');
 $('time').value=h;refreshEnv();
}

const draco=new DRACOLoader().setDecoderPath('/node_modules/three/examples/jsm/libs/draco/');
const loader=new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
loader.register(p=>{p.textureLoader=new THREE.TextureLoader(p.options.manager);return{name:'img_textures'};});
// Colour OpenStreetMap layers by name (the source has one plain material)
const layer=(color,roughness,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness,side:THREE.DoubleSide});
const LAYERS=[[/water/i,0x1e5f86,.12,.3],[/forest|vegetation/i,0x3f6b3a,.95],[/roof/i,0x8a4f43,.8],[/wall|building/i,0xcfc6b8,.75],[/road/i,0x33363c,.6],[/path|area/i,0x8d8a82,.9]];
function paintLayers(root){
 const made=new Map();
 root.traverse(o=>{if(!o.isMesh||!/osm_|roads_/i.test(o.name))return;
  const hit=LAYERS.find(l=>l[0].test(o.name));if(!hit)return;
  if(!made.has(hit))made.set(hit,layer(...hit.slice(1)));
  o.material=made.get(hit);});
}

let pivot,model,zUp=false,info='';

function place(){
 pivot.rotation.x=zUp?-Math.PI/2:0;pivot.scale.setScalar(1);pivot.position.set(0,0,0);pivot.updateMatrixWorld(true);
 let box=new THREE.Box3().setFromObject(pivot);const s=box.getSize(new THREE.Vector3());
 pivot.scale.setScalar(200/Math.max(s.x,s.z,1e-6));pivot.updateMatrixWorld(true);
 box.setFromObject(pivot);const c=box.getCenter(new THREE.Vector3());
 pivot.position.set(-c.x,-box.min.y,-c.z);
}
function resetView(){camera.position.set(150,100,170);controls.target.set(0,12,0);}
function disposeModel(){
 if(!pivot)return;scene.remove(pivot);
 pivot.traverse(o=>{if(!o.isMesh)return;o.geometry.dispose();[].concat(o.material).forEach(m=>{Object.values(m).forEach(v=>v?.isTexture&&v.dispose());m.dispose();});});
 pivot=null;
}
async function open(name,size,read){
 $('status').textContent='Loading '+name+' ...';
 try{
  const data=await read();
  const gltf=await loader.parseAsync(data,'');
  disposeModel();model=gltf.scene;
  const raw=new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  let meshes=0,verts=0,tris=0,unlit=0;const mats=new Set(),tex=new Set(),names=[];
  model.traverse(o=>{if(!o.isMesh)return;meshes++;const g=o.geometry,n=g.attributes.position.count;verts+=n;tris+=(g.index?g.index.count:n)/3;
   o.castShadow=o.receiveShadow=true;if(names.length<15)names.push(o.name||'(unnamed)');
   [].concat(o.material).forEach(m=>{mats.add(m);if(m.isMeshBasicMaterial)unlit++;Object.values(m).forEach(v=>v?.isTexture&&tex.add(v));});});
  const sizes=[...tex].map(t=>(t.image?.width||0)+'x'+(t.image?.height||0));
  const alpha=[...mats].filter(m=>m.transparent||m.alphaTest>0).length;
  info=[name+'  '+((size??data.byteLength)/1e6).toFixed(1)+' MB',
   'Size (file units): '+[raw.x,raw.y,raw.z].map(v=>v.toFixed(2)).join(' x '),
   'Meshes '+meshes+', vertices '+verts.toLocaleString()+', triangles '+Math.round(tris).toLocaleString(),
   'Materials '+mats.size+' (unlit '+unlit+', alpha '+alpha+')',
   'Textures '+tex.size+': '+sizes.slice(0,20).join(', '),
   'Extensions: '+((gltf.parser.json.extensionsUsed||[]).join(', ')||'none'),
   'First mesh names: '+names.join(', ')].join('\n');
  $('report').textContent=info;
  paintLayers(model);
  zUp=false;$('up').setAttribute('aria-pressed','false');
  pivot=new THREE.Group();pivot.add(model);scene.add(pivot);place();resetView();
  $('status').textContent='Loaded. Drag to orbit, pinch to zoom. If the map stands on its edge, tap Rotate Z-up.';
 }catch(err){$('status').textContent='Could not load this file: '+err.message;}
}
$('file').onchange=e=>{const f=e.target.files[0];if(f)open(f.name,f.size,()=>f.arrayBuffer());e.target.value='';};
const maps={'/city_test.glb':'/city_test.glb','/dynjandi_iceland_waterfall_scan.glb':'/dynjandi_iceland_waterfall_scan.glb','/snowy_mountain_-_terrain.glb':'/snowy_mountain_-_terrain.glb'};
for(const [path,url] of Object.entries(maps))$('maps').add(new Option(path.slice(1),url));
$('maps').onchange=e=>{const o=e.target.selectedOptions[0];if(o.value)open(o.text,null,()=>fetch(o.value).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer();}));};
const toggle=(id,fn)=>$(id).onclick=()=>{const on=$(id).getAttribute('aria-pressed')!=='true';$(id).setAttribute('aria-pressed',on);fn(on);};
toggle('up',on=>{zUp=on;if(pivot)place();});
toggle('spin',on=>controls.autoRotate=on);
toggle('qual',on=>{low=on;sun.castShadow=!on;resize();});
$('reset').onclick=resetView;
$('hide').onclick=()=>{const m=$('more');m.hidden=!m.hidden;$('hide').textContent=m.hidden?'Show controls':'Hide controls';};
$('copy').onclick=()=>{if(!info){$('status').textContent='Open a map first.';return;}
 navigator.clipboard.writeText(info).then(()=>$('status').textContent='Report copied.').catch(()=>$('status').textContent='Press and hold the report to copy it.');};
$('time').oninput=e=>setTime(+e.target.value);
document.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>setTime(+b.dataset.t));
function resize(){renderer.setPixelRatio(Math.min(devicePixelRatio,low?1:1.75));renderer.setSize(innerWidth,document.body.clientHeight,false);camera.aspect=innerWidth/document.body.clientHeight;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();resetView();setTime(17.5);
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
