// Street furniture matching the New York reference: sidewalks, markings, crossings, lamps, trees, rooftop gear.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {tex,worldMaterial} from './city.js';

const d=new THREE.Object3D(),col=new THREE.Color();
function instances(root,geo,mat,list){
 const m=new THREE.InstancedMesh(geo,mat,list.length);
 list.forEach((p,i)=>{d.position.set(p[0],p[1],p[2]);d.rotation.set(0,p[3]??0,0);d.scale.set(p[4]??1,p[5]??1,p[6]??1);d.updateMatrix();m.setMatrixAt(i,d.matrix);});
 m.frustumCulled=false;m.receiveShadow=true;root.add(m);return m;
}
// Point on a road segment: f along it, o metres to the side.
const at=(s,f,o,y)=>{const dx=(s.B.x-s.A.x)/s.L,dz=(s.B.z-s.A.z)/s.L;return [s.A.x+(s.B.x-s.A.x)*f-dz*o,s.A.y+(s.B.y-s.A.y)*f+y,s.A.z+(s.B.z-s.A.z)*f+dx*o,Math.atan2(dx,dz)];};

export function addStreets(root,roads,avenues,low){
 // sidewalks on both sides, kept just below the road surface so junctions stay clean
 const pos=[];
 for(const s of roads)for(const side of [-1,1]){
  const a=at(s,0,side*s.width/2,.3),b=at(s,1,side*s.width/2,.3),c=at(s,1,side*(s.width/2+2.6),.3),e=at(s,0,side*(s.width/2+2.6),.3);
  for(const v of [a,b,c,a,c,e])pos.push(v[0],v[1],v[2]);
 }
 const walk=new THREE.BufferGeometry();walk.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 walk.setAttribute('normal',new THREE.Float32BufferAttribute(pos.map((_,i)=>i%3===1?1:0),3));
 walk.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(pos.length/3*2),2));
 const w=new THREE.Mesh(walk,worldMaterial('sidewalk.jpg',5,{color:0xffffff}));w.receiveShadow=true;root.add(w);

 const white=[],orange=[];
 for(const s of roads){
  if(s.width>5)for(let t=1;t<s.L-2;t+=7)white.push(at(s,(t+1.5)/s.L,0,.56));
  if(s.width>7.5)for(const side of [-1,1])white.push([...at(s,.5,side*(s.width/2-.4),.56),1,1,s.L/3]);
  // striped crossing where three or more roads meet
  for(const end of [0,1])if(s.next[end].length>1&&s.L>14&&s.width>4){
   const along=end?1-5/s.L:5/s.L;
   for(let o=-s.width/2+.6;o<s.width/2-.4;o+=1.1)orange.push(at(s,along,o,.58));
  }
 }
 const paint=c=>new THREE.MeshStandardMaterial({color:c,roughness:.6,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 const flatBox=(x,z)=>new THREE.PlaneGeometry(x,z).rotateX(-Math.PI/2);
 instances(root,flatBox(.16,3),paint(0xe8e8e4),white);
 instances(root,flatBox(.55,3.2),paint(0xc46a3c),orange);

 const poles=[];
 for(const s of avenues)for(let t=4;t<s.L;t+=low?80:45)poles.push(at(s,t/s.L,s.width/2+.6,0));
 const pole=mergeGeometries([new THREE.BoxGeometry(.24,7.4,.24).translate(0,3.7,0),new THREE.BoxGeometry(2,.12,.12).translate(1,7.3,0),new THREE.BoxGeometry(.6,.18,.3).translate(2,7.22,0)]);
 instances(root,pole,new THREE.MeshStandardMaterial({color:0x34373b,roughness:.5,metalness:.5}),poles);
}

export function leafTrees(root,spots,low){
 const cards=[];
 for(let i=0;i<(low?7:14);i++){const g=new THREE.PlaneGeometry(2.6,2.6);g.rotateX(Math.sin(i*2.3)*.9);g.rotateY(i*2.4);
  g.translate(Math.cos(i*2.4)*1.5*(i%3)/2,4.6+Math.sin(i*1.7)*1.6,Math.sin(i*2.4)*1.5*(i%3)/2);
  const n=g.attributes.normal;for(let k=0;k<n.count;k++)n.setXYZ(k,0,1,0);cards.push(g);}
 const list=spots.map(p=>{const s=.7+Math.random()*.7;return [p.x,p.y,p.z,Math.random()*6,s,s,s];});
 const crown=instances(root,mergeGeometries(cards),new THREE.MeshLambertMaterial({map:tex('leaf.png'),alphaTest:.4,side:THREE.DoubleSide,emissive:0x182410}),list);
 list.forEach((_,i)=>crown.setColorAt(i,col.setHSL(.22+Math.random()*.1,.25,.75+Math.random()*.2)));
 instances(root,new THREE.CylinderGeometry(.18,.3,4.4,5).translate(0,2.2,0),new THREE.MeshStandardMaterial({map:tex('bark.jpg'),roughness:1}),list);
}

export function addRoofs(root,geo,low){
 const a=geo?.attributes.position.array??[],units=[],tanks=[],tri=new THREE.Triangle(),p=new THREE.Vector3();
 let acc=0;const every=low?420:220,max=low?2500:6000;
 for(let i=0;i<a.length;i+=9){
  tri.a.fromArray(a,i);tri.b.fromArray(a,i+3);tri.c.fromArray(a,i+6);acc+=tri.getArea();
  if(acc<every)continue;acc%=every;
  tri.getMidpoint(p);const s=.8+Math.random()*.8,yaw=Math.atan2(tri.b.x-tri.a.x,tri.b.z-tri.a.z);
  if(Math.random()<.12&&p.y>18)tanks.push([p.x,p.y,p.z]);else if(units.length<max)units.push([p.x,p.y,p.z,yaw,s,s,s]);
 }
 instances(root,new THREE.BoxGeometry(2.2,1.3,1.4).translate(0,.65,0),new THREE.MeshStandardMaterial({map:tex('ac.jpg'),roughness:.7}),units);
 const tank=mergeGeometries([new THREE.CylinderGeometry(1.7,1.7,3,10).translate(0,3.3,0),new THREE.ConeGeometry(1.9,1.1,10).translate(0,5.35,0),
  ...[[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,z])=>new THREE.CylinderGeometry(.1,.1,1.8,4).translate(x,.9,z))]);
 instances(root,tank,new THREE.MeshStandardMaterial({color:0x6b4a35,roughness:.95}),tanks);
}
