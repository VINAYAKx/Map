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

function wallMaterial(){
 const m=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.8,side:THREE.DoubleSide});
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,U);
  s.vertexShader='varying vec3 vW;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader=`varying vec3 vW;uniform float night,time;
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
`+s.fragmentShader
  .replace('#include <color_fragment>',`#include <color_fragment>
  vec3 fn=normalize(cross(dFdx(vW),dFdy(vW)));
  float u=dot(vW.xz,normalize(vec2(-fn.z,fn.x)+1e-5));
  vec2 g=vec2(u/3.4,vW.y/3.3),cell=floor(g),f=fract(g);
  float wall=step(abs(fn.y),.5);
  float win=step(.18,f.x)*step(f.x,.82)*step(.25,f.y)*step(f.y,.8);
  float far=clamp(max(fwidth(g.x),fwidth(g.y))*1.6-.3,0.,1.);
  win=mix(win,.35,far)*wall;
  float block=h21(floor(vW.xz/45.));
  vec3 paint=block<.2?vec3(.55,.24,.17):block<.4?vec3(.72,.56,.34):block<.6?vec3(.62,.60,.55):block<.8?vec3(.78,.73,.64):vec3(.36,.44,.52);
  diffuseColor.rgb=mix(paint,vec3(.07,.11,.17),win);
  diffuseColor.rgb*=mix(1.,.86+.14*h21(cell.yy),wall);`)
  .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.12,win);')
  .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
  float r=h21(cell+floor(block*91.));
  float lit=mix(step(.74,r),.26,far)*night;
  vec3 lamp=h21(cell.yx+7.)<.75?vec3(1.,.66,.3):vec3(.7,.82,1.);
  totalEmissiveRadiance+=lamp*lit*win*(.55+.8*h21(cell+3.));`);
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

const flat=(color,roughness=.9)=>new THREE.MeshStandardMaterial({color,roughness,side:THREE.DoubleSide});
const roofMaterial=()=>new THREE.MeshStandardMaterial({color:0x6d5550,roughness:.75,side:THREE.DoubleSide,flatShading:true});

export function buildCity(gltfScene){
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
 const mats={building:wallMaterial(),roof:roofMaterial(),water:waterMaterial(),avenue:flat(0x2c2f36,.55),street:flat(0x3b3e45,.65),path:flat(0x9b958a),plaza:flat(0x8f8a80),green:flat(0x4d7a3a),forest:flat(0x36602f)};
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
 const mesh=new THREE.Mesh(geo,flat(0x5d6b4c,1));mesh.receiveShadow=true;mesh.name='ground';
 const heightAt=(x,z)=>{const fx=THREE.MathUtils.clamp((x-box.min.x)/S,0,nx-1.001),fz=THREE.MathUtils.clamp((z-box.min.z)/S,0,nz-1.001),i=fx|0,k=fz|0,u=fx-i,v=fz-k,j=k*nx+i;
  return (h[j]*(1-u)+h[j+1]*u)*(1-v)+(h[j+nx]*(1-u)+h[j+nx+1]*u)*v;};
 return {mesh,heightAt};
}
