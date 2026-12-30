// Orbit, drone, on-foot and driving controls. Walking and driving run at a fixed 60 Hz.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {FIXED_DT, makeWalker, stepWalker, makeCar, stepCar, bumpCars, CAR} from './physics.js';
import {poseWheels} from './traffic.js';

export function makeControls(camera, canvas, {world, heightAt, streetAt, car, traffic = () => [], night = {value: 0}}) {
  const orbit = new OrbitControls(camera, canvas);
  Object.assign(orbit, {enableDamping: true, maxPolarAngle: Math.PI*.47, minDistance: 30, maxDistance: 4500, autoRotate: true, autoRotateSpeed: .35});
  orbit.addEventListener('start', () => orbit.autoRotate = false);
  const keys = new Set(), stick = {x: 0, y: 0}, vel = new THREE.Vector3(), focus = new THREE.Vector3(), dir = new THREE.Vector3();
  let mode = 'orbit', yaw = 0, pitch = 0, look = null, lift = 0, brake = false;
  let walker, body, prev, acc = 0, camYaw = 0, boom = 8, boomV = 0, lookOffset = 0;
  addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  canvas.addEventListener('pointerdown', e => { if (mode !== 'orbit' && !look) { look = {id: e.pointerId, x: e.clientX, y: e.clientY}; canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener('pointermove', e => { if (!look || look.id !== e.pointerId) return; const dx = (e.clientX-look.x)*.005; yaw -= dx; lookOffset -= dx; pitch = THREE.MathUtils.clamp(pitch - (e.clientY-look.y)*.004, -1.4, 1.2); look.x = e.clientX; look.y = e.clientY; });
  const end = e => { if (look?.id === e.pointerId) look = null; }; canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  const pad = document.getElementById('stick'), knob = pad.firstElementChild; let padId = null;
  const move = e => { const r = pad.getBoundingClientRect(); let x = (e.clientX-r.left)/r.width*2-1, y = (e.clientY-r.top)/r.height*2-1; const l = Math.max(Math.hypot(x, y), 1); x /= l; y /= l; stick.x = x; stick.y = y; knob.style.transform = `translate(${x*35}px,${y*35}px)`; };
  pad.onpointerdown = e => { padId = e.pointerId; pad.setPointerCapture(padId); move(e); };
  pad.onpointermove = e => { if (e.pointerId === padId) move(e); };
  pad.onpointerup = pad.onpointercancel = () => { padId = null; stick.x = stick.y = 0; knob.style.transform = ''; };
  const hold = (id, on, off) => { const b = document.getElementById(id); b.onpointerdown = on; b.onpointerup = b.onpointerleave = b.onpointercancel = off; };
  hold('rise', () => lift = 1, () => lift = 0); hold('sink', () => lift = -1, () => lift = 0); hold('brake', () => brake = true, () => brake = false);

  function setMode(next) {
    camera.getWorldDirection(dir);
    const from = mode === 'drive' ? new THREE.Vector3(body.x, body.y, body.z) : mode === 'walk' ? camera.position.clone() : orbit.target.clone();
    mode = next; orbit.enabled = next === 'orbit'; acc = 0; vel.set(0, 0, 0);
    yaw = Math.atan2(-dir.x, -dir.z); pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    car.visible = next === 'drive'; car.userData.beam.visible = false;
    if (next === 'walk' || next === 'drive') {
      const s = streetAt(from) ?? {x: from.x, z: from.z, yaw: 0}, y = world.ground(s.x, s.z).y;
      if (next === 'walk') { walker = makeWalker(s.x, y, s.z); prev = {...walker}; yaw = s.yaw + Math.PI; pitch = 0; }
      else { body = makeCar(s.x, y, s.z, s.yaw); prev = {...body}; camYaw = s.yaw; lookOffset = 0; boom = 8; }
    }
    if (next === 'orbit') { const t = camera.position.clone().addScaledVector(dir, 250); t.y = heightAt(t.x, t.z); orbit.target.copy(t); camera.position.set(t.x+170, t.y+190, t.z+230); }
    pad.hidden = next === 'orbit'; document.getElementById('lift').hidden = next !== 'fly'; document.getElementById('brake').hidden = next !== 'drive';
  }
  function reset() { setMode('orbit'); orbit.target.set(0, 20, 0); camera.position.set(320, 260, 420); orbit.autoRotate = true; orbit.update(); }

  function update(dt) {
    if (mode === 'orbit') { orbit.update(); focus.copy(orbit.target); return focus; }
    const k = c => keys.has(c) ? 1 : 0;
    const fwd = -stick.y + k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'), side = stick.x + k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft');
    const run = keys.has('ShiftLeft') ? 3 : 1;
    const wx = -Math.sin(yaw)*fwd + Math.cos(yaw)*side, wz = -Math.cos(yaw)*fwd - Math.sin(yaw)*side;
    if (mode === 'fly') {
      const want = new THREE.Vector3(wx, Math.sin(pitch)*fwd + lift + k('KeyE') - k('KeyQ'), wz).multiplyScalar(90*run);
      vel.lerp(want, 1 - Math.exp(-6*dt)); camera.position.addScaledVector(vel, dt);
      const g = heightAt(camera.position.x, camera.position.z); camera.position.y = THREE.MathUtils.clamp(camera.position.y, g+3, 2000);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      return focus.set(camera.position.x - Math.sin(yaw)*120, g, camera.position.z - Math.cos(yaw)*120);
    }
    // fixed-timestep accumulator with interpolation between the last two states
    acc += Math.min(dt, .25);
    while (acc >= FIXED_DT) {
      if (mode === 'walk') { prev = {...walker}; stepWalker(world, walker, wx*4.5*run, wz*4.5*run); }
      else { prev = {...body}; stepCar(world, body, {throttle: THREE.MathUtils.clamp(fwd, -1, 1), steer: THREE.MathUtils.clamp(side, -1, 1), handbrake: brake || keys.has('Space')}); bumpCars(body, traffic(), 2.4, world); }
      acc -= FIXED_DT;
    }
    const a = acc/FIXED_DT, L = THREE.MathUtils.lerp;
    if (mode === 'walk') {
      const bob = Math.sin(performance.now()*.011)*Math.min(Math.hypot(walker.vx, walker.vz)/4, 1)*.04;
      camera.position.set(L(prev.x, walker.x, a), L(prev.y, walker.y, a) + 1.7 + bob, L(prev.z, walker.z, a));
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      return focus.set(camera.position.x - Math.sin(yaw)*30, walker.y, camera.position.z - Math.cos(yaw)*30);
    }
    const x = L(prev.x, body.x, a), y = L(prev.y, body.y, a), z = L(prev.z, body.z, a), h = L(prev.yaw, body.yaw, a);
    car.position.set(x, y - CAR.rest, z); car.rotation.set(-L(prev.pitch, body.pitch, a), h, -L(prev.roll, body.roll, a), 'YXZ');
    poseWheels(car, L(prev.steer, body.steer, a), L(prev.spin, body.spin, a), body.comp);
    const dark = night.value, {mats, beam} = car.userData;
    mats.tail.emissiveIntensity = fwd < 0 || brake ? 4 : .4 + dark*1.6; mats.head.emissiveIntensity = dark*6;
    // lay the beam along the road just ahead of the car
    beam.visible = dark > .15; beam.material.opacity = dark*.3;
    if (beam.visible) {
      const fx = Math.sin(h), fz = Math.cos(h), at = d => world.ground(x + fx*d, z + fz*d, y).y, y4 = at(4), y14 = at(14);
      beam.position.set(x + fx*9.5, (y4 + y14)/2 + .2, z + fz*9.5); beam.rotation.set(-THREE.MathUtils.clamp(Math.atan2(y14 - y4, 10), -.2, .2), h, 0);
    }
    // spring-arm camera: ease behind the car, pull in as soon as a wall is in the way
    if (!look) lookOffset *= Math.exp(-1.5*dt);
    camYaw += Math.atan2(Math.sin(h - camYaw), Math.cos(h - camYaw))*(1 - Math.exp(-4*dt));
    const cy = camYaw + lookOffset, pivot = {x, y: y + 1.1, z}, want = {x: x - Math.sin(cy)*8.5, y: y + 3.1, z: z - Math.cos(cy)*8.5};
    const clear = world.raycast(pivot, want), target = Math.max(1.2, 8.5*clear - .5);
    if (target < boom) { boom = target; boomV = 0; } else { const w = 5; boomV += ((target - boom)*w*w - 2*w*boomV)*Math.min(dt, .05); boom += boomV*Math.min(dt, .05); }
    const f = boom/8.5;
    camera.position.set(pivot.x + (want.x - pivot.x)*f, pivot.y + (want.y - pivot.y)*(.55 + .45*f), pivot.z + (want.z - pivot.z)*f);
    camera.lookAt(x + Math.sin(h)*3, y + 1, z + Math.cos(h)*3);
    return focus.set(x, y - CAR.rest, z);
  }
  return {update, setMode, reset, get mode() { return mode; }, get car() { return body; }, get speed() { return mode === 'drive' ? Math.hypot(body.vx, body.vz)*3.6 : 0; }};
}
