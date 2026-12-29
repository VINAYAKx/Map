// Traffic, people, trees, lamps, beacons and birds, all placed from the city geometry.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const rnd=(a,b)=>a+Math.random()*(b-a);

// Road ribbons are pairs of triangles. Each pair gives one centre-line segment.
function segments(geos){
 const segs=[];
 for(const geo of geos){if(!geo)continue;const a=geo.attributes.position.array;
  for(let i=0;i+18<=a.length;i+=18){
   const pts=[];
   for(let k=0;k<6;k++){const v=new THREE.Vector3(a[i+k*3],a[i+k*3+1],a[i+k*3+2]);if(!pts.some(p=>p.distanceToSquared(v)<.01))pts.push(v);}
   if(pts.length!==4){i-=9;continue;}
   const c=pts.reduce((s,p)=>s.add(p),new THREE.Vector3()).multiplyScalar(.25);
   pts.sort((p,q)=>Math.atan2(p.z-c.z,p.x-c.x)-Math.atan2(q.z-c.z,q.x-c.x));
   const e=[0,1,2,3].map(k=>[pts[k],pts[(k+1)%4]]),len=e.map(([p,q])=>p.distanceTo(q));
   const s=len[0]+len[2]<len[1]+len[3]?0:1;
   const A=e[s][0].clone().add(e[s][1]).multiplyScalar(.5),B=e[s+2][0].clone().add(e[s+2][1]).multiplyScalar(.5);
   const L=A.distanceTo(B),width=(len[s]+len[s+2])/2;
   if(L>1.5)segs.push({A,B,L,width,next:[[],[]]});
  }}
 const nodes=new Map(),key=p=>Math.round(p.x/3)+','+Math.round(p.z/3);
 segs.forEach(s=>[s.A,s.B].forEach((p,end)=>{const k=key(p);if(!nodes.has(k))nodes.set(k,[]);nodes.get(k).push([s,end]);}));
 segs.forEach(s=>[s.A,s.B].forEach((p,end)=>{s.next[end]=nodes.get(key(p)).filter(n=>n[0]!==s);}));
 return segs;
}

// Spatial buckets so movers can be respawned near whatever the camera looks at.
function buckets(segs){
 const map=new Map();
 segs.forEach(s=>{const k=Math.floor(s.A.x/200)+','+Math.floor(s.A.z/200);if(!map.has(k))map.set(k,[]);map.get(k).push(s);});
 return (c,r)=>{const out=[];for(let x=Math.floor((c.x-r)/200);x<=Math.floor((c.x+r)/200);x++)for(let z=Math.floor((c.z-r)/200);z<=Math.floor((c.z+r)/200);z++)out.push(...map.get(x+','+z)??[]);return out;};
}

class Movers{
 constructor(segs,count,radius,speed,side){
  this.segs=segs;this.near=buckets(segs);this.radius=radius;this.speed=speed;this.side=side;
  this.list=Array.from({length:count},()=>({s:null,t:0,dir:1,v:rnd(...speed),x:0,y:0,z:0,a:0}));
  this.focus=new THREE.Vector3(1e9,0,0);this.pool=[];
 }
 update(dt,focus){
  if(!this.pool.length||this.focus.distanceTo(focus)>this.radius*.3){this.focus.copy(focus);this.pool=this.near(focus,this.radius);}
  const r2=(this.radius*1.5)**2;
  for(const m of this.list){
   if(!m.s||(m.x-focus.x)**2+(m.z-focus.z)**2>r2){
    if(!this.pool.length){m.s=null;continue;}
    m.s=this.pool[Math.random()*this.pool.length|0];m.t=Math.random()*m.s.L;m.dir=Math.random()<.5?1:-1;
   }
   m.t+=m.v*dt*m.dir;
   if(m.t>m.s.L||m.t<0){
    const options=m.s.next[m.t<0?0:1];
    if(options.length){const [s,end]=options[Math.random()*options.length|0];m.s=s;m.dir=end===0?1:-1;m.t=end===0?0:s.L;}
    else{m.dir*=-1;m.t=THREE.MathUtils.clamp(m.t,0,m.s.L);}
   }
   const {A,B,L,width}=m.s,f=m.t/L,dx=(B.x-A.x)/L*m.dir,dz=(B.z-A.z)/L*m.dir,o=Math.min(width*this.side,3);
   m.x=A.x+(B.x-A.x)*f-dz*o;m.y=A.y+(B.y-A.y)*f;m.z=A.z+(B.z-A.z)*f+dx*o;m.a=Math.atan2(dx,dz);
  }
 }
}

const box=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
const lambert=c=>new THREE.MeshLambertMaterial({color:c});
function instanced(geo,mat,n,parent){const m=new THREE.InstancedMesh(geo,mat,n);m.frustumCulled=false;parent.add(m);return m;}
function points(n,color,size,parent,pixels=false){
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));
 const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d'),r=x.createRadialGradient(16,16,0,16,16,16);
 r.addColorStop(0,'#fff');r.addColorStop(1,'#0000');x.fillStyle=r;x.fillRect(0,0,32,32);
 const p=new THREE.Points(g,new THREE.PointsMaterial({color,size,sizeAttenuation:!pixels,map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
 p.frustumCulled=false;parent.add(p);return p;
}

function scatter(geo,max){
 const a=geo?.attributes.position.array,out=[];if(!a)return out;
 const tri=new THREE.Triangle(),areas=[];let total=0;
 for(let i=0;i<a.length;i+=9){tri.a.fromArray(a,i);tri.b.fromArray(a,i+3);tri.c.fromArray(a,i+6);total+=tri.getArea();areas.push(total);}
 const n=Math.min(max,Math.floor(total/60));
 for(let k=0;k<n;k++){const r=Math.random()*total;let lo=0,hi=areas.length-1;while(lo<hi){const m=(lo+hi)>>1;areas[m]<r?lo=m+1:hi=m;}
  let u=Math.random(),v=Math.random();if(u+v>1){u=1-u;v=1-v;}
  const i=lo*9,p=new THREE.Vector3().fromArray(a,i),q=new THREE.Vector3().fromArray(a,i+3),s=new THREE.Vector3().fromArray(a,i+6);
  out.push(p.addScaledVector(q.sub(p.clone()),u).addScaledVector(s.sub(new THREE.Vector3().fromArray(a,i)),v));}
 return out;
}

export function buildLife({groups,heightAt},low){
 const root=new THREE.Group(),d=new THREE.Object3D(),col=new THREE.Color();
 const roads=segments([groups.avenue,groups.street]),walks=segments([groups.path]);
 const cars=new Movers(roads,low?350:900,700,[7,15],.22);
 const people=new Movers(walks.length?walks:roads,low?250:700,260,[.9,1.7],.2);

 const body=instanced(mergeGeometries([box(2,.8,4.4,0,.85,0),box(1.8,.1,4.2,0,.4,0)]),lambert(0xffffff),cars.list.length,root);
 const cab=instanced(mergeGeometries([box(1.8,.75,2.2,0,1.6,-.2),box(2.15,.6,.8,0,.35,1.35),box(2.15,.6,.8,0,.35,-1.35)]),lambert(0x1a2028),cars.list.length,root);
 const paints=[0xf2c414,0xd8dde3,0x20242c,0xb3231f,0x2455a8,0x8d949c];
 cars.list.forEach((_,i)=>body.setColorAt(i,col.setHex(paints[i%paints.length])));
 const head=points(cars.list.length,0xfff1c4,7,root),tail=points(cars.list.length,0xff2a1a,5,root);

 const person=instanced(mergeGeometries([new THREE.CapsuleGeometry(.24,.8,2,6).translate(0,.85,0),new THREE.SphereGeometry(.17,8,6).translate(0,1.65,0)]),lambert(0xffffff),people.list.length,root);
 people.list.forEach((_,i)=>person.setColorAt(i,col.setHSL(Math.random(),.45,rnd(.3,.6))));

 const spots=[...scatter(groups.forest,low?2500:6000),...scatter(groups.green,low?1500:3500)];
 const crown=instanced(new THREE.IcosahedronGeometry(2.6,0).scale(1,1.25,1).translate(0,5,0),lambert(0xffffff),spots.length,root);
 const trunk=instanced(new THREE.CylinderGeometry(.25,.35,3,5).translate(0,1.5,0),lambert(0x5a3f2a),spots.length,root);
 spots.forEach((p,i)=>{d.position.set(p.x,p.y,p.z);d.rotation.set(0,Math.random()*6,0);d.scale.setScalar(rnd(.7,1.4));d.updateMatrix();crown.setMatrixAt(i,d.matrix);trunk.setMatrixAt(i,d.matrix);crown.setColorAt(i,col.setHSL(rnd(.24,.34),.45,rnd(.2,.34)));});

 const lampPos=[];
 for(const s of segments([groups.avenue]))for(let t=0;t<s.L;t+=28){const f=t/s.L;lampPos.push(s.A.x+(s.B.x-s.A.x)*f-(s.B.z-s.A.z)/s.L*s.width*.5,s.A.y+(s.B.y-s.A.y)*f+7,s.A.z+(s.B.z-s.A.z)*f+(s.B.x-s.A.x)/s.L*s.width*.5);}
 const lamps=points(lampPos.length/3,0xffb45a,9,root);lamps.geometry.setAttribute('position',new THREE.Float32BufferAttribute(lampPos,3));

 const tall=new Map(),r=groups.roof?.attributes.position.array??[];
 for(let i=0;i<r.length;i+=3){if(r[i+1]-heightAt(r[i],r[i+2])<90)continue;const k=Math.round(r[i]/70)+','+Math.round(r[i+2]/70),b=tall.get(k);if(!b||b[1]<r[i+1])tall.set(k,[r[i],r[i+1]+3,r[i+2]]);}
 const beacons=points(Math.max(tall.size,1),0xff3020,7,root,true);beacons.geometry.setAttribute('position',new THREE.Float32BufferAttribute([...tall.values()].flat(),3));

 const wing=new THREE.BufferGeometry().setFromPoints([[0,0,.5],[0,0,-.5],[-2,.4,-.2],[0,0,.5],[2,.4,-.2],[0,0,-.5]].map(v=>new THREE.Vector3(...v)));wing.computeVertexNormals();
 const birds=instanced(wing,new THREE.MeshBasicMaterial({color:0x30343c,side:THREE.DoubleSide}),45,root);

 const set=(mesh,i,m,y,s=1)=>{d.position.set(m.x,m.y+y,m.z);d.rotation.set(0,m.a,0);d.scale.setScalar(m.s?s:0);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);};
 // Nearest street to a point, for placing the walker.
 const streetAt=p=>{let best=null,d=Infinity;for(const s of roads){const x=(s.A.x+s.B.x)/2,z=(s.A.z+s.B.z)/2,q=(x-p.x)**2+(z-p.z)**2;if(q<d&&s.L>12){d=q;best=s;}}
  return best&&{x:(best.A.x+best.B.x)/2,z:(best.A.z+best.B.z)/2,yaw:Math.atan2(best.A.x-best.B.x,best.A.z-best.B.z)};};

 return {root,streetAt,stats:{cars:cars.list.length,people:people.list.length,trees:spots.length,lamps:lampPos.length/3,beacons:tall.size},
  update(dt,t,focus,night){
   cars.update(dt,focus);people.update(dt,focus);
   const h=head.geometry.attributes.position,tl=tail.geometry.attributes.position;
   cars.list.forEach((m,i)=>{set(body,i,m,.6);set(cab,i,m,.6);const sx=Math.sin(m.a)*2.4,sz=Math.cos(m.a)*2.4,y=m.s?m.y+1.4:-9999;h.setXYZ(i,m.x+sx,y,m.z+sz);tl.setXYZ(i,m.x-sx,y,m.z-sz);});
   h.needsUpdate=tl.needsUpdate=true;
   const crowd=night>.5?.3:1;
   people.list.forEach((m,i)=>set(person,i,m,.3+Math.abs(Math.sin(t*6+i))*.07,i/people.list.length<crowd?1:0));
   for(const x of [body,cab,person])x.instanceMatrix.needsUpdate=true;
   for(let i=0;i<birds.count;i++){const f=Math.floor(i/15),a=t*.07*(f%2?1:-1)+f*2.1+(i%15)*.035,rad=170+f*90+(i%5)*7;
    d.position.set(focus.x+Math.cos(a)*rad,120+f*25+Math.sin(t*.7+i)*5,focus.z+Math.sin(a)*rad);d.rotation.set(0,-a+(f%2?0:Math.PI),0);d.scale.set(1,1+Math.sin(t*9+i*1.7)*2.5,1);d.updateMatrix();birds.setMatrixAt(i,d.matrix);}
   birds.instanceMatrix.needsUpdate=true;
   head.visible=tail.visible=lamps.visible=night>.15;lamps.material.opacity=night;
   beacons.visible=night>.15&&Math.sin(t*3)>0;
  }};
}
