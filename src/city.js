// Turns the flat-coloured OSM city into game layers. Source geometry is in centimetres.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const U={night:{value:0},time:{value:0}};

const kindOf=n=>{
 if(/bloks|Cube_Material/i.test(n))return null;            // stray helper objects in the source
 if(/water/i.test(n))return 'water';
 if(/vegetation|forest/i.test(n))return /forest/i.test(n)?'forest':'green';
 if(/roof/i.test(n))return 'roof';
 if(/roads_pedestrian|paths_/i.test(n))return 'path';
 if(/roads_(motorway|trunk|primary|secondary)/i.test(n))return 'avenue';
 if(/roads_/i.test(n))return 'street';
 if(/areas_/i.test(n))return 'plaza';
 return 'building';
};

const loader=new THREE.TextureLoader();
export function tex(name,color=true){
 const t=loader.load('./textures/'+name);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;
 if(color)t.colorSpace=THREE.SRGBColorSpace;return t;
}
// Standard material whose texture is laid out in world metres.
export function worldMaterial(file,metres,params={}){
 const m=new THREE.MeshStandardMaterial({map:tex(file),side:THREE.DoubleSide,roughness:.9,...params});
 m.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
  vMapUv=(modelMatrix*vec4(position,1.)).xz/${metres.toFixed(1)};`);
 };
 m.customProgramCacheKey=()=>'world'+metres;
 return m;
}

async function facadeArray(){
 const img=await new THREE.ImageLoader().loadAsync('./textures/facades.jpg');
 const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
 const t=new THREE.DataArrayTexture(new Uint8Array(x.getImageData(0,0,c.width,c.height).data.buffer),256,256,img.height/256);
 t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;
 return t;
}

// Give every building (connected wall triangles) one facade style and one base height.
function tagBuildings(geo){
 const a=geo.attributes.position.array,n=a.length/3,parent=[],ids=new Map(),vid=new Int32Array(n);
 const find=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;};
 for(let i=0;i<n;i++){const k=Math.round(a[i*3]*2)+','+Math.round(a[i*3+2]*2);let id=ids.get(k);if(id===undefined){id=parent.length;parent.push(id);ids.set(k,id);}vid[i]=id;}
 for(let i=0;i<n;i+=3)for(const j of [i+1,i+2])parent[find(vid[j])]=find(vid[i]);
 const lo=new Map(),hi=new Map();
 for(let i=0;i<n;i++){const r=find(vid[i]),y=a[i*3+1];lo.set(r,Math.min(lo.get(r)??y,y));hi.set(r,Math.max(hi.get(r)??y,y));}
 const out=new Float32Array(n*2);
 for(let i=0;i<n;i++){const r=find(vid[i]),h=hi.get(r)-lo.get(r),rand=Math.abs(Math.sin(r*12.9898)*43758.5453)%1;
  out[i*2]=h>75||(h>45&&rand>.6)?5:Math.floor(rand*5);out[i*2+1]=lo.get(r);}
 geo.setAttribute('building',new THREE.BufferAttribute(out,2));
}

function wallMaterial(facades){
 const m=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.85,side:THREE.DoubleSide});
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,U,{facades:{value:facades}});
  s.vertexShader='attribute vec2 building;varying vec3 vW;varying vec2 vB;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;vB=building;');
  s.fragmentShader=`varying vec3 vW;varying vec2 vB;uniform float night;uniform highp sampler2DArray facades;
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
`+s.fragmentShader
  .replace('#include <color_fragment>',`#include <color_fragment>
  vec3 fn=normalize(cross(dFdx(vW),dFdy(vW)));
  float u=dot(vW.xz,normalize(vec2(fn.z,-fn.x)+1e-5));
  float up=vW.y-vB.y,style=floor(vB.x+.5),shop=step(up,4.2);
  // metres covered by one texture tile, across and up
  vec2 size=style>4.5?vec2(8.,6.8):vec2(7.6,3.4);
  float layer=style;
  if(shop>.5){layer=mod(style,2.)<.5?6.:7.;size=vec2(10.,4.2);up=min(up,4.19);}
  vec2 q=vec2(u/size.x,up/size.y);
  vec3 face=textureGrad(facades,vec3(q.x,1.-fract(q.y),layer),dFdx(q),dFdy(q)).rgb;
  float glass=1.-smoothstep(.008,.035,dot(face,vec3(.33)));
  float wall=step(abs(fn.y),.5);
  diffuseColor.rgb=mix(vec3(.25),face*1.25+vec3(.01,.014,.02)*glass,wall);`)
  .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.15,glass*wall);')
  .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
  vec2 cell=vec2(floor(u/2.5),floor(up/3.4));
  float r=h21(cell+style*17.+floor(vB.y));
  float lit=step(shop>.5?.35:.74,r)*night;
  vec3 lamp=h21(cell.yx+7.)<.75?vec3(1.,.66,.3):vec3(.7,.82,1.);
  totalEmissiveRadiance+=lamp*lit*glass*wall*(.45+.7*h21(cell+3.));`);
 };
 return m;
}

function waterMaterial(){
 const m=new THREE.MeshStandardMaterial({color:0x15506e,roughness:.08,metalness:.55,side:THREE.DoubleSide});
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,U);
  s.vertexShader='varying vec3 vW;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader='varying vec3 vW;uniform float time;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
  vec2 p=vW.xz;
  vec2 d=vec2(cos(p.x*.21+time*1.3)+.6*cos((p.x+p.y)*.47-time*1.9),cos(p.y*.27-time*1.1)+.6*cos((p.x-p.y)*.39+time*1.6));
  float fade=clamp(1.-fwidth(p.x)*.12,0.,1.);
  normal=normalize((viewMatrix*vec4(normalize(vec3(d.x*.09*fade,1.,d.y*.09*fade)),0.)).xyz);`);
 };
 return m;
}


// Pale and dark roofs in roughly building-sized patches, as in the reference.
function roofMaterial(){
 const m=worldMaterial('roof_dark.jpg',14),pale=tex('roof_light.jpg');
 m.onBeforeCompile=s=>{
  s.uniforms.pale={value:pale};
  s.vertexShader='varying vec2 vR;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvR=(modelMatrix*vec4(position,1.)).xz;vMapUv=vR/14.;');
  s.fragmentShader='varying vec2 vR;uniform sampler2D pale;\n'+s.fragmentShader.replace('#include <map_fragment>',`vec4 dk=texture2D(map,vMapUv),lt=texture2D(pale,vMapUv);
  diffuseColor*=fract(sin(dot(floor(vR/38.),vec2(41.3,289.1)))*4375.85)<.55?lt:dk;`);
 };
 m.customProgramCacheKey=()=>'roofs';
 return m;
}

export async function buildCity(gltfScene){
 gltfScene.updateMatrixWorld(true);
 const groups={};
 gltfScene.traverse(o=>{
  if(!o.isMesh)return;const kind=kindOf(o.name);if(!kind)return;
  const src=o.geometry.index?o.geometry.toNonIndexed():o.geometry;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(src.attributes.position.array),3));
  g.applyMatrix4(o.matrixWorld);g.scale(.01,.01,.01);
  (groups[kind]??=[]).push(g);
 });
 // Centre on the median building vertex and put the median road at y=0.
 const median=(kinds,axis)=>{const v=[];for(const k of kinds)for(const g of groups[k]??[]){const a=g.attributes.position.array;for(let i=axis;i<a.length;i+=30)v.push(a[i]);}v.sort((a,b)=>a-b);return v[v.length>>1]??0;};
 const off=new THREE.Vector3(-median(['building'],0),-median(['street','avenue'],1),-median(['building'],2));
 for(const k in groups){groups[k]=mergeGeometries(groups[k]);groups[k].translate(off.x,off.y,off.z);groups[k].computeVertexNormals();}

 const root=new THREE.Group();
 tagBuildings(groups.building);
 const facades=await facadeArray();
 const mats={building:wallMaterial(facades),roof:roofMaterial(),water:waterMaterial(),
  avenue:worldMaterial('asphalt.jpg',14,{color:0xcfcfcf,roughness:.6}),street:worldMaterial('asphalt.jpg',11,{color:0xe0e0e0,roughness:.65}),
  path:worldMaterial('sidewalk.jpg',6,{color:0xf2efe8}),plaza:worldMaterial('sidewalk.jpg',8),green:worldMaterial('grass.jpg',9),forest:worldMaterial('grass.jpg',7,{color:0xb8c4a8})};
 const lift={plaza:.05,green:.1,forest:.15,path:.25,street:.4,avenue:.5};
 for(const k in groups){
  const mesh=new THREE.Mesh(groups[k],mats[k]);mesh.name=k;mesh.position.y=lift[k]??0;
  mesh.receiveShadow=true;mesh.castShadow=k==='building'||k==='roof';
  root.add(mesh);
 }
 const ground=makeGround(groups);root.add(ground.mesh);
 return {root,groups,heightAt:ground.heightAt,blocked:wallGrid(groups.building)};
}

// 1.5 m cells touched by walls, used to stop the walker passing through buildings.
function wallGrid(geo){
 const cells=new Set(),a=geo?.attributes.position.array??[],C=1.5,key=(x,z)=>Math.floor(x/C)*100003+Math.floor(z/C);
 for(let i=0;i<a.length;i+=9)for(const [p,q] of [[0,3],[3,6],[6,0]]){
  const x=a[i+p],z=a[i+p+2],dx=a[i+q]-x,dz=a[i+q+2]-z,n=Math.ceil(Math.hypot(dx,dz)/(C*.5));
  for(let k=0;k<=n;k++)cells.add(key(x+dx*k/(n||1),z+dz*k/(n||1)));
 }
 return (x,z)=>cells.has(key(x,z));
}

// The source has no terrain, so build one from the heights of roads and paths.
function makeGround(groups){
 const box=new THREE.Box3();for(const k in groups){groups[k].computeBoundingBox();box.union(groups[k].boundingBox);}
 box.expandByScalar(400);
 const S=40,nx=Math.ceil((box.max.x-box.min.x)/S)+1,nz=Math.ceil((box.max.z-box.min.z)/S)+1;
 const sum=new Float32Array(nx*nz),cnt=new Float32Array(nx*nz),h=new Float32Array(nx*nz),fixed=new Uint8Array(nx*nz);
 const idx=(x,z)=>Math.round((z-box.min.z)/S)*nx+Math.round((x-box.min.x)/S);
 for(const k of ['avenue','street','path','plaza','green']){const a=groups[k]?.attributes.position.array;if(!a)continue;
  for(let i=0;i<a.length;i+=3){const j=idx(a[i],a[i+2]);sum[j]+=a[i+1];cnt[j]++;}}
 for(let j=0;j<h.length;j++)if(cnt[j]){h[j]=sum[j]/cnt[j]-.8;fixed[j]=1;}
 for(let pass=0;pass<250;pass++)for(let z=1;z<nz-1;z++)for(let x=1;x<nx-1;x++){const j=z*nx+x;if(!fixed[j])h[j]=(h[j-1]+h[j+1]+h[j-nx]+h[j+nx])/4;}
 const w=groups.water?.attributes.position.array;                 // sink the river bed
 if(w){const p=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()],t=new THREE.Triangle(...p),q=new THREE.Vector3(),b=new THREE.Vector3();
  for(let i=0;i<w.length;i+=9){p.forEach((v,n)=>v.set(w[i+n*3],0,w[i+n*3+2]));
   const y=Math.min(w[i+1],w[i+4],w[i+7])-4;
   const x0=Math.min(p[0].x,p[1].x,p[2].x),x1=Math.max(p[0].x,p[1].x,p[2].x),z0=Math.min(p[0].z,p[1].z,p[2].z),z1=Math.max(p[0].z,p[1].z,p[2].z);
   for(let z=z0-S;z<=z1+S;z+=S)for(let x=x0-S;x<=x1+S;x+=S){q.set(x,0,z);t.closestPointToPoint(q,b);if(b.distanceTo(q)<S*1.2){const j=idx(x,z);if(j>=0&&j<h.length)h[j]=Math.min(h[j],y);}}}
 }
 const geo=new THREE.PlaneGeometry((nx-1)*S,(nz-1)*S,nx-1,nz-1);geo.rotateX(-Math.PI/2);
 geo.translate(box.min.x+(nx-1)*S/2,0,box.min.z+(nz-1)*S/2);
 const a=geo.attributes.position;for(let j=0;j<a.count;j++)a.setY(j,h[j]);
 geo.computeVertexNormals();
 const mesh=new THREE.Mesh(geo,worldMaterial('sidewalk.jpg',12,{color:0xa9a79f,roughness:1}));mesh.receiveShadow=true;mesh.name='ground';
 const heightAt=(x,z)=>{const fx=THREE.MathUtils.clamp((x-box.min.x)/S,0,nx-1.001),fz=THREE.MathUtils.clamp((z-box.min.z)/S,0,nz-1.001),i=fx|0,k=fz|0,u=fx-i,v=fz-k,j=k*nx+i;
  return (h[j]*(1-u)+h[j+1]*u)*(1-v)+(h[j+nx]*(1-u)+h[j+nx+1]*u)*v;};
 return {mesh,heightAt};
}

// The New York reference shown with its own materials, centred on the origin.
export function buildBlock(model){
 const root=new THREE.Group();root.add(model);
 const box=new THREE.Box3().setFromObject(model),c=box.getCenter(new THREE.Vector3());
 model.position.set(-c.x,0,-c.z);root.updateMatrixWorld(true);
 const walls=[];
 model.traverse(o=>{if(!o.isMesh)return;o.castShadow=o.receiveShadow=true;
  if(/Facade|stone|marble|concrete/i.test(o.material.name)){const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();g.applyMatrix4(o.matrixWorld);
   const a=g.attributes.position.array;for(let i=0;i<a.length;i+=9)if(Math.min(a[i+1],a[i+4],a[i+7])<3)walls.push(...a.slice(i,i+9));}});
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(walls,3));
 const blocked=wallGrid(geo);
 // start the walker at the open point nearest the middle
 let street={x:0,z:0};
 find:for(let r=20;r<120;r+=2)for(let k=0;k<32;k++){const x=Math.cos(k/32*6.283)*r,z=Math.sin(k/32*6.283)*r;
  if(![[0,0],[4,0],[-4,0],[0,4],[0,-4],[0,-12],[0,-24]].some(([i,j])=>blocked(x+i,z+j))){street={x,z};break find;}}
 return {root,street,heightAt:()=>0,blocked};
}
