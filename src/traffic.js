// Vehicles, pedestrians, birds, lamp glow and beacons.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {glowTexture} from './textures.js';

const rnd = (a, b) => a + Math.random()*(b-a);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// Side profile (z along the car, y up) extruded across its width.
function profile(points, width, arches = []) {
  const s = new THREE.Shape(); s.moveTo(...points[0]);
  for (const [z, r] of arches) { s.lineTo(z - r, points[0][1]); s.absarc(z, points[0][1], r, Math.PI, 0, true); }
  for (const p of points.slice(1)) s.lineTo(...p);
  return new THREE.ExtrudeGeometry(s, {depth: width - .12, bevelEnabled: true, bevelThickness: .06, bevelSize: .05, bevelSegments: 1, curveSegments: 5})
    .translate(0, 0, -(width - .12)/2).rotateY(-Math.PI/2);
}
const WHEELS = [[-.87, 1.4], [.87, 1.4], [-.87, -1.4], [.87, -1.4]];   // x, z: front pair first
const tyreGeo = () => new THREE.CylinderGeometry(.34, .34, .25, 16).rotateZ(Math.PI/2);
const hubGeo = () => mergeGeometries([new THREE.CylinderGeometry(.09, .09, .28, 10).rotateZ(Math.PI/2), ...[0, 1, 2].map(i => box(.268, .055, .46).rotateX(i*Math.PI/3))]);
// Pull the cabin sides in towards the roof and round off nose and tail, so it does not read as boxes.
function shape(g) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i)*(1 - Math.max(0, p.getY(i) - .95)*.34)*(1 - Math.max(0, Math.abs(p.getZ(i)) - 1.6)*.13));
  g.computeVertexNormals(); return g;
}
export function carParts(withWheels = true) {
  const body = shape(profile([[-2.25,.34], [2.25,.34], [2.3,.66], [2.12,.82], [1.05,.95], [-1.5,1.0], [-2.2,.94], [-2.3,.6]], 1.86, [[-1.4,.43], [1.4,.43]]));
  const glass = shape(profile([[-1.55,.97], [1.05,.93], [.45,1.4], [-.95,1.43]], 1.66));
  const roof = shape(profile([[-.98,1.41], [.47,1.38], [.3,1.5], [-.8,1.52]], 1.66));
  const paint = mergeGeometries([body, roof, box(.2, .12, .12, -.98, 1.02, .8), box(.2, .12, .12, .98, 1.02, .8)].map(g => g.index ? g.toNonIndexed() : g));
  // dark plastic: bumpers, grille, sills. Bright metal: number plates and exhaust tips.
  const dark = [box(1.72, .2, .14, 0, .47, -2.31), box(1.72, .2, .14, 0, .47, 2.29), box(.7, .14, .05, 0, .68, 2.33), box(1.9, .09, 1.9, 0, .38, 0)];
  const metal = [box(.52, .13, .02, 0, .5, -2.39), box(.52, .11, .02, 0, .47, 2.37), ...[-.55, .55].map(x => new THREE.CylinderGeometry(.055, .055, .14, 8).rotateX(Math.PI/2).translate(x, .36, -2.34))];
  if (withWheels) for (const [x, z] of WHEELS) { dark.push(tyreGeo().translate(x, .34, z)); metal.push(hubGeo().translate(x, .34, z)); }
  return {paint, glass, tyre: mergeGeometries(dark), hub: mergeGeometries(metal),
    head: mergeGeometries([box(.42, .13, .06, -.6, .7, 2.3), box(.42, .13, .06, .6, .7, 2.3)]),
    tail: mergeGeometries([box(.42, .12, .06, -.6, .76, -2.34), box(.42, .12, .06, .6, .76, -2.34), box(.78, .035, .04, 0, .8, -2.34)])};
}
export function carMaterials() {
  return {paint: new THREE.MeshStandardMaterial({color: 0xffffff, roughness: .24, metalness: .65}),
    glass: new THREE.MeshStandardMaterial({color: 0x0b1016, roughness: .05, metalness: .85}),
    tyre: new THREE.MeshStandardMaterial({color: 0x0c0c0d, roughness: .92}),
    hub: new THREE.MeshStandardMaterial({color: 0x9aa0a6, roughness: .3, metalness: .9}),
    head: new THREE.MeshStandardMaterial({color: 0x555555, emissive: 0xfff0c8, emissiveIntensity: 0}),
    tail: new THREE.MeshStandardMaterial({color: 0x300404, emissive: 0xff1408, emissiveIntensity: .3})};
}
export function makePlayerCar() {
  const parts = carParts(false), mats = carMaterials(), g = new THREE.Group();
  mats.paint.color.setHex(0x8a1712);
  const mesh = (geo, mat, parent) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; parent.add(m); };
  for (const k in parts) mesh(parts[k], mats[k], g);
  const wheels = WHEELS.map(([x, z]) => { const w = new THREE.Group(); w.position.set(x, .34, z); w.rotation.order = 'YXZ'; mesh(tyreGeo(), mats.tyre, w); mesh(hubGeo(), mats.hub, w); g.add(w); return w; });
  // headlight beam: a soft patch on the road, placed by the controls, shown at night
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(8, 17).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({color: 0xfff0cc, map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false}));
  beam.rotation.order = 'YXZ'; beam.visible = false;
  Object.assign(g.userData, {mats, wheels, beam}); return g;
}
// Roll all four wheels, give the front pair Ackermann angles and let each ride on its own spring.
export function poseWheels(car, steer, spin, comp) {
  const L = 2.8, t = Math.tan(steer);
  car.userData.wheels.forEach((w, i) => {
    w.rotation.x = spin; w.rotation.y = i < 2 ? -Math.atan(L*t / (L + WHEELS[i][0]*t)) : 0;
    w.position.y = .34 + comp[i ^ 1];                       // the physics lists left before right
  });
}

function buckets(segs) {
  const map = new Map();
  segs.forEach(s => { const k = Math.floor(s.A.x/200) + ',' + Math.floor(s.A.z/200); if (!map.has(k)) map.set(k, []); map.get(k).push(s); });
  return (c, r) => { const out = []; for (let x = Math.floor((c.x-r)/200); x <= Math.floor((c.x+r)/200); x++) for (let z = Math.floor((c.z-r)/200); z <= Math.floor((c.z+r)/200); z++) for (const s of map.get(x + ',' + z) ?? []) out.push(s); return out; };
}
class Movers {
  constructor(segs, count, radius, speed, side) {
    this.near = buckets(segs); this.radius = radius; this.side = side;
    this.list = Array.from({length: count}, () => ({s: null, t: 0, dir: 1, v: rnd(...speed), x: 0, y: 0, z: 0, a: 0}));
    this.focus = new THREE.Vector3(1e9, 0, 0); this.pool = [];
  }
  update(dt, focus) {
    if (!this.pool.length || this.focus.distanceTo(focus) > this.radius*.3) { this.focus.copy(focus); this.pool = this.near(focus, this.radius); }
    const r2 = (this.radius*1.5)**2;
    for (const m of this.list) {
      if (!m.s || (m.x-focus.x)**2 + (m.z-focus.z)**2 > r2) {
        if (!this.pool.length) { m.s = null; continue; }
        m.s = this.pool[Math.random()*this.pool.length|0]; m.t = Math.random()*m.s.L; m.dir = Math.random() < .5 ? 1 : -1;
      }
      m.t += m.v*dt*m.dir;
      if (m.t > m.s.L || m.t < 0) {
        const options = m.s.next[m.t < 0 ? 0 : 1];
        if (options.length) { const [s, end] = options[Math.random()*options.length|0]; m.s = s; m.dir = end === 0 ? 1 : -1; m.t = end === 0 ? 0 : s.L; }
        else { m.dir *= -1; m.t = THREE.MathUtils.clamp(m.t, 0, m.s.L); }
      }
      const {A, B, L, width} = m.s, f = m.t/L, dx = (B.x-A.x)/L*m.dir, dz = (B.z-A.z)/L*m.dir, o = Math.min(width*this.side, 3.4);
      m.x = A.x + (B.x-A.x)*f - dz*o; m.y = A.y + (B.y-A.y)*f; m.z = A.z + (B.z-A.z)*f + dx*o; m.a = Math.atan2(dx, dz);
    }
  }
}

function points(n, color, size, parent, map, pixels = false) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(n, 1)*3), 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({color, size, sizeAttenuation: !pixels, map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}));
  p.frustumCulled = false; parent.add(p); return p;
}

export function buildTraffic({roads, walkways, lampHeads, roofGeo, heightAt}, low) {
  const root = new THREE.Group(), d = new THREE.Object3D(), col = new THREE.Color();
  const cars = new Movers(roads, low ? 90 : 220, low ? 300 : 500, [7, 14], .23);
  const people = new Movers(walkways.length ? walkways : roads, low ? 90 : 220, 180, [.9, 1.6], .2);
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.receiveShadow = true; root.add(m); return m; };
  const parts = carParts(), mats = carMaterials();
  const carMeshes = Object.keys(parts).map(k => inst(parts[k], mats[k], cars.list.length));
  const paints = [0xd9a514, 0x8f959b, 0x14171c, 0x5e1512, 0x172c52, 0xb9bcbc, 0x2f3b33];
  cars.list.forEach((_, i) => carMeshes[0].setColorAt(i, col.setHex(paints[i % paints.length])));
  carMeshes[0].castShadow = true;

  const personGeo = mergeGeometries([box(.17, .82, .2, -.12, .41, 0), box(.17, .82, .2, .12, .41, 0),
    new THREE.CylinderGeometry(.2, .25, .66, 8).translate(0, 1.15, 0), box(.1, .6, .12, -.31, 1.12, 0), box(.1, .6, .12, .31, 1.12, 0), new THREE.IcosahedronGeometry(.14, 1).translate(0, 1.64, 0).toNonIndexed()].map(g => g.index ? g.toNonIndexed() : g));
  const person = inst(personGeo, new THREE.MeshStandardMaterial({roughness: .9}), people.list.length);
  people.list.forEach((_, i) => person.setColorAt(i, col.setHSL(Math.random(), rnd(.08, .3), rnd(.08, .32))));

  const glow = glowTexture();
  const lamps = points(lampHeads.length/3, 0xffa048, 5, root, glow);
  if (lampHeads.length) lamps.geometry.setAttribute('position', new THREE.Float32BufferAttribute(lampHeads, 3));
  const pools = inst(new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({color: 0xff9a40, map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false}), lampHeads.length/3);
  for (let i = 0; i < pools.count; i++) { d.position.set(lampHeads[i*3], lampHeads[i*3+1] - 6.84, lampHeads[i*3+2]); d.updateMatrix(); pools.setMatrixAt(i, d.matrix); }
  pools.receiveShadow = false;
  const tall = new Map(), r = roofGeo?.attributes.position.array ?? [];
  for (let i = 0; i < r.length; i += 3) { if (r[i+1] - heightAt(r[i], r[i+2]) < 90) continue; const k = Math.round(r[i]/70) + ',' + Math.round(r[i+2]/70), b = tall.get(k); if (!b || b[1] < r[i+1]) tall.set(k, [r[i], r[i+1]+3, r[i+2]]); }
  const beacons = points(tall.size, 0xff3020, 6, root, glow, true);
  if (tall.size) beacons.geometry.setAttribute('position', new THREE.Float32BufferAttribute([...tall.values()].flat(), 3));
  const wing = new THREE.BufferGeometry().setFromPoints([[0,0,.5], [0,0,-.5], [-2,.4,-.2], [0,0,.5], [2,.4,-.2], [0,0,-.5]].map(v => new THREE.Vector3(...v))); wing.computeVertexNormals();
  const birds = inst(wing, new THREE.MeshBasicMaterial({color: 0x23262b, side: THREE.DoubleSide}), 45);

  const set = (mesh, i, m, y, show) => { d.position.set(m.x, m.y + y, m.z); d.rotation.set(0, m.a, 0); d.scale.setScalar(show && m.s ? 1 : 0); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); };
  return {root, carList: cars.list.filter(Boolean), stats: {cars: cars.list.length, people: people.list.length},
    update(dt, t, focus, night) {
      cars.update(dt, focus); people.update(dt, focus);
      cars.list.forEach((m, i) => { for (const mesh of carMeshes) set(mesh, i, m, 0, true); });
      mats.head.emissiveIntensity = night*6; mats.tail.emissiveIntensity = .3 + night*2.5;
      const crowd = night > .5 ? .3 : 1;
      people.list.forEach((m, i) => set(person, i, m, .15 + Math.abs(Math.sin(t*6+i))*.05, i/people.list.length < crowd));
      for (const x of [...carMeshes, person]) x.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < birds.count; i++) { const f = Math.floor(i/15), a = t*.07*(f%2 ? 1 : -1) + f*2.1 + (i%15)*.035, rad = 170 + f*90 + (i%5)*7;
        d.position.set(focus.x + Math.cos(a)*rad, 120 + f*25 + Math.sin(t*.7+i)*5, focus.z + Math.sin(a)*rad); d.rotation.set(0, -a + (f%2 ? 0 : Math.PI), 0); d.scale.set(1, 1 + Math.sin(t*9 + i*1.7)*2.5, 1); d.updateMatrix(); birds.setMatrixAt(i, d.matrix); }
      birds.instanceMatrix.needsUpdate = true;
      lamps.visible = pools.visible = night > .15; lamps.material.opacity = night; pools.material.opacity = night*.3; beacons.visible = night > .15 && Math.sin(t*3) > 0;
    }};
}
