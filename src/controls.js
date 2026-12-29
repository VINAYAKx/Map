// Orbit, drone flight and street walking, for touch and keyboard.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

export function makeControls(camera,canvas,heightAt,blocked,streetAt){
 const orbit=new OrbitControls(camera,canvas);
 Object.assign(orbit,{enableDamping:true,maxPolarAngle:Math.PI*.47,minDistance:30,maxDistance:4500,autoRotate:true,autoRotateSpeed:.4});
 orbit.addEventListener('start',()=>orbit.autoRotate=false);
 const keys=new Set(),stick={x:0,y:0},vel=new THREE.Vector3(),focus=new THREE.Vector3(),dir=new THREE.Vector3();
 let mode='orbit',yaw=0,pitch=0,look=null,lift=0;
 addEventListener('keydown',e=>keys.add(e.code));addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
 canvas.addEventListener('pointerdown',e=>{if(mode!=='orbit'&&!look){look={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);}});
 canvas.addEventListener('pointermove',e=>{if(!look||look.id!==e.pointerId)return;yaw-=(e.clientX-look.x)*.005;pitch=THREE.MathUtils.clamp(pitch-(e.clientY-look.y)*.004,-1.4,1.2);look.x=e.clientX;look.y=e.clientY;});
 const end=e=>{if(look?.id===e.pointerId)look=null;};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);

 const pad=document.getElementById('stick'),knob=pad.firstElementChild;let padId=null;
 const move=e=>{const r=pad.getBoundingClientRect();let x=(e.clientX-r.left)/r.width*2-1,y=(e.clientY-r.top)/r.height*2-1;const l=Math.max(Math.hypot(x,y),1);x/=l;y/=l;stick.x=x;stick.y=y;knob.style.transform=`translate(${x*35}px,${y*35}px)`;};
 pad.onpointerdown=e=>{padId=e.pointerId;pad.setPointerCapture(padId);move(e);};
 pad.onpointermove=e=>{if(e.pointerId===padId)move(e);};
 pad.onpointerup=pad.onpointercancel=()=>{padId=null;stick.x=stick.y=0;knob.style.transform='';};
 for(const [id,v] of [['rise',1],['sink',-1]]){const b=document.getElementById(id);b.onpointerdown=()=>lift=v;b.onpointerup=b.onpointerleave=b.onpointercancel=()=>lift=0;}

 function setMode(next){
  camera.getWorldDirection(dir);const target=orbit.target.clone();
  mode=next;orbit.enabled=next==='orbit';
  yaw=Math.atan2(-dir.x,-dir.z);pitch=Math.asin(THREE.MathUtils.clamp(dir.y,-1,1));vel.set(0,0,0);
  if(next==='walk'){const s=streetAt(target)??{x:target.x,z:target.z,yaw};camera.position.set(s.x,heightAt(s.x,s.z)+2.3,s.z);yaw=s.yaw;pitch=0;}
  if(next==='orbit'){const t=camera.position.clone().addScaledVector(dir,250);t.y=heightAt(t.x,t.z);orbit.target.copy(t);camera.position.set(t.x+170,t.y+190,t.z+230);}
  pad.hidden=next==='orbit';document.getElementById('lift').hidden=next!=='fly';
 }
 function reset(){setMode('orbit');orbit.target.set(0,20,0);camera.position.set(320,260,420);orbit.autoRotate=true;orbit.update();}
 function update(dt){
  if(mode==='orbit'){orbit.update();focus.copy(orbit.target);return focus;}
  const k=c=>keys.has(c)?1:0;
  const fwd=-stick.y+k('KeyW')+k('ArrowUp')-k('KeyS')-k('ArrowDown'),side=stick.x+k('KeyD')+k('ArrowRight')-k('KeyA')-k('ArrowLeft');
  const speed=(mode==='fly'?90:8)*(keys.has('ShiftLeft')?3:1);
  const want=new THREE.Vector3(-Math.sin(yaw)*fwd+Math.cos(yaw)*side,mode==='fly'?Math.sin(pitch)*fwd+lift+k('KeyE')-k('KeyQ'):0,-Math.cos(yaw)*fwd-Math.sin(yaw)*side).multiplyScalar(speed);
  vel.lerp(want,1-Math.exp(-6*dt));
  const p=camera.position,from=p.clone();p.addScaledVector(vel,dt);
  if(mode==='walk'&&!blocked(from.x,from.z)){ // slide along walls
   if(blocked(p.x,from.z))p.x=from.x;
   if(blocked(p.x,p.z))p.z=from.z;
  }
  const g=heightAt(camera.position.x,camera.position.z);
  if(mode==='walk')camera.position.y=g+2.3+Math.sin(performance.now()*.011)*Math.min(vel.length()/8,1)*.06;
  else camera.position.y=THREE.MathUtils.clamp(camera.position.y,g+3,2000);
  camera.rotation.set(pitch,yaw,0,'YXZ');
  focus.set(camera.position.x-Math.sin(yaw)*120,g,camera.position.z-Math.cos(yaw)*120);return focus;
 }
 return {update,setMode,reset,get mode(){return mode;}};
}
