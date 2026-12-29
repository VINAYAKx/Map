// Trees, rooftop equipment, sidewalks and street furniture, all instanced or merged.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {instanced, chunk} from './geom.js';
import {U, sidewalkMaterial} from './materials.js';
import {leafTexture, barkTexture} from './textures.js';

const std = (color, roughness = .8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({color, roughness, metalness, ...extra});
const rnd = (a, b) => a + Math.random()*(b-a);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r0, r1, h, n, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z);
function beam(a, b, r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  return new THREE.CylinderGeometry(r*.7, r, d.length(), 5).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), d.normalize())).translate((A.x+B.x)/2, (A.y+B.y)/2, (A.z+B.z)/2); }

function scatter(geo, spacing, max) {
  const a = geo?.attributes.position.array, out = []; if (!a) return out;
  const tri = new THREE.Triangle(), p = new THREE.Vector3(); let acc = Math.random()*spacing;
  for (let i = 0; i < a.length; i += 9) {
    tri.a.fromArray(a, i); tri.b.fromArray(a, i+3); tri.c.fromArray(a, i+6); acc += tri.getArea();
    while (acc > spacing && out.length < max) { acc -= spacing; let u = Math.random(), v = Math.random(); if (u+v > 1) { u = 1-u; v = 1-v; }
      p.copy(tri.a).addScaledVector(tri.b.clone().sub(tri.a), u).addScaledVector(tri.c.clone().sub(tri.a), v); out.push([p.x, p.y, p.z]); }
  }
  return out;
}

export function trees(root, culls, spots, low) {
  const cards = [], count = low ? 10 : 16;
  for (let i = 0; i < count; i++) {
    const g = new THREE.PlaneGeometry(2.7, 2.7), a = i*2.39996, r = Math.sqrt(i/count)*2.1, y = 5.3 + Math.sin(i*1.9)*1.3 + (1 - r/2.1)*.9;
    g.rotateX(Math.sin(i*2.7)*.8); g.rotateY(a*1.7); g.translate(Math.cos(a)*r, y, Math.sin(a)*r);
    const n = g.attributes.normal, v = new THREE.Vector3(Math.cos(a)*r, 1.6, Math.sin(a)*r).normalize();
    for (let k = 0; k < n.count; k++) n.setXYZ(k, v.x, v.y, v.z);
    cards.push(g);
  }
  const leaves = std(0xffffff, .82, 0, {map: leafTexture(), alphaTest: .5, side: THREE.DoubleSide, alphaToCoverage: true, emissive: 0x6a7a30, emissiveIntensity: .06});
  leaves.onBeforeCompile = s => {
    s.uniforms.time = U.time;
    s.vertexShader = 'uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float ph=instanceMatrix[3][0]*.13+instanceMatrix[3][2]*.17;
    float sway=max(position.y-3.,0.)*.035;
    transformed.x+=sin(time*1.4+ph+position.y)*sway; transformed.z+=cos(time*1.1+ph*1.7+position.x)*sway;`);
  };
  const crown = mergeGeometries(cards);
  const trunk = mergeGeometries([beam([0,0,0], [0,3.6,0], .24), beam([0,3,0], [1.2,5,.3], .11), beam([0,3.2,0], [-1,5.3,-.5], .1), beam([0,3.5,0], [-.2,5.8,1], .09)]);
  const list = spots.map(p => [p[0], p[1], p[2], rnd(0, 6.3), rnd(.7, 1.25)]);
  const col = new THREE.Color();
  instanced(root, culls, crown, leaves, list, {cell: 500, maxDist: low ? 600 : 1500, shadow: true, color: () => col.setHSL(rnd(.14, .24), rnd(.05, .22), rnd(.62, .9))});
  instanced(root, culls, trunk, std(0xffffff, .97, 0, {map: barkTexture()}), list, {cell: 500, maxDist: low ? 250 : 500, shadow: true});
}

export function greenSpots(groups, low) { return [...scatter(groups.forest, low ? 170 : 95, low ? 1500 : 4000), ...scatter(groups.green, low ? 220 : 130, low ? 900 : 2500)]; }

export function rooftops(root, culls, geo, low) {
  const a = geo?.attributes.position.array ?? [], tri = new THREE.Triangle(), n = new THREE.Vector3(), p = new THREE.Vector3();
  const lists = {tank: [], chiller: [], vent: [], bulk: []}, edges = new Map();
  let acc = 0;
  for (let i = 0; i < a.length; i += 9) {
    tri.a.fromArray(a, i); tri.b.fromArray(a, i+3); tri.c.fromArray(a, i+6); tri.getNormal(n);
    if (Math.abs(n.y) <= .85) continue;
    for (const [s, t] of [[tri.a, tri.b], [tri.b, tri.c], [tri.c, tri.a]]) {
      const k = [s, t].map(v => Math.round(v.x*2) + ':' + Math.round(v.z*2) + ':' + Math.round(v.y)).sort().join('|');
      if (edges.has(k)) edges.delete(k); else edges.set(k, [s.x, s.y, s.z, t.x, t.y, t.z]);
    }
    const area = tri.getArea(); acc += area;
    if (acc < (low ? 1100 : 520) || area < 18) continue;
    acc = 0; tri.getMidpoint(p);
    const yaw = Math.atan2(tri.b.x-tri.a.x, tri.b.z-tri.a.z), r = Math.random(), item = [p.x, p.y, p.z, yaw, rnd(.75, 1.15)];
    (r < .1 && p.y > 14 && area > 40 ? lists.tank : r < .45 ? lists.chiller : r < .8 ? lists.vent : lists.bulk).push(item);
  }
  // water tower: wooden staves, hoops, conical roof on a braced steel trestle
  const legs = [[-1.3,-1.3], [1.3,-1.3], [1.3,1.3], [-1.3,1.3]];
  const trestle = mergeGeometries([...legs.map(([x, z]) => beam([x,0,z], [x*.85,3,z*.85], .11)),
    ...legs.flatMap(([x, z], i) => { const [u, v] = legs[(i+1)%4]; return [beam([x,.3,z], [u*.87,2.8,v*.87], .05), beam([x*.87,2.8,z*.87], [u,.3,v], .05)]; }), box(3.2, .22, 3.2, 0, 3.05, 0),
    ...[3.6, 4.7, 5.8].map(y => new THREE.TorusGeometry(1.76, .05, 3, 10).rotateX(Math.PI/2).translate(0, y, 0))]);
  const barrel = cyl(1.68, 1.76, 3.2, 12, 0, 4.75, 0), cap = new THREE.ConeGeometry(2, 1.3, 12).translate(0, 7, 0);
  const wood = std(0xffffff, .92, 0, {map: barkTexture([92, 62, 40])}), iron = std(0x2a2b2d, .5, .75), galv = std(0x777a78, .45, .65), render = std(0x5d564c, .93);
  const far = low ? 350 : 750, o = {cell: 350, maxDist: far, shadow: true};
  instanced(root, culls, barrel, wood, lists.tank, {cell: 900, maxDist: 2600, shadow: true});
  instanced(root, culls, cap, std(0x35302b, .85), lists.tank, {cell: 900, maxDist: 2600});
  instanced(root, culls, trestle, iron, lists.tank, o);
  const chiller = mergeGeometries([box(2.6, 1.1, 1.8, 0, .75, 0), box(2.8, .2, 2, 0, .1, 0), cyl(.55, .55, .25, 12, -.65, 1.42, 0), cyl(.55, .55, .25, 12, .65, 1.42, 0), box(.2, .5, 2.4, 1.55, .4, .3)]);
  instanced(root, culls, chiller, galv, lists.chiller, o);
  instanced(root, culls, mergeGeometries([cyl(.22, .22, 1.1, 8, 0, .55, 0), cyl(.42, .28, .28, 8, 0, 1.22, 0), box(.7, .5, .7, 1, .25, .4)]), galv, lists.vent, o);
  instanced(root, culls, mergeGeometries([box(3, 2.5, 2.4, 0, 1.25, 0), box(3.25, .18, 2.65, 0, 2.6, 0)]), render, lists.bulk, o);
  const rim = [...edges.values()].map(([x0,y0,z0,x1,y1,z1]) => { const L = Math.hypot(x1-x0, z1-z0); return L > 3 ? [(x0+x1)/2, (y0+y1)/2, (z0+z1)/2, Math.atan2(x1-x0, z1-z0), 1, 1, L] : null; }).filter(Boolean);
  rim.sort((p, q) => q[6] - p[6]);
  instanced(root, culls, box(.34, .7, 1, 0, .3, 0), std(0x6b655a, .9), rim.slice(0, low ? 6000 : 12000), {cell: 400, maxDist: low ? 300 : 600});
  return {tanks: lists.tank.length, units: lists.chiller.length + lists.vent.length + lists.bulk.length};
}

// Raised sidewalks with kerbs beside every road, skipped where they would cover another road.
export function sidewalks(root, culls, roads, onRoad, low) {
  const pos = [], gut = [];
  const push = (v, g) => { pos.push(v[0], v[1], v[2]); gut.push(g); };
  const quad = (a, b, c, d, ga, gd) => { push(a, ga); push(b, ga); push(c, gd); push(a, ga); push(c, gd); push(d, gd); };
  for (const s of roads) {
    const dx = (s.B.x-s.A.x)/s.L, dz = (s.B.z-s.A.z)/s.L, n = Math.ceil(s.L/8);
    for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
      const at = (f, o, lift) => [s.A.x + (s.B.x-s.A.x)*f - dz*o, s.A.y + (s.B.y-s.A.y)*f + lift, s.A.z + (s.B.z-s.A.z)*f + dx*o];
      const e = side*s.width/2, far = side*(s.width/2 + 2.6), mid = at((i+.5)/n, side*(s.width/2 + 1.1), 0);
      if (onRoad(mid[0], mid[2], mid[1])) continue;
      const f0 = i/n, f1 = (i+1)/n;
      quad(at(f0, e, .15), at(f1, e, .15), at(f1, far, .15), at(f0, far, .15), 0, 2.6);
      quad(at(f0, e, -.05), at(f1, e, -.05), at(f1, e, .15), at(f0, e, .15), 0, .2);   // kerb face
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('gutter', new THREE.Float32BufferAttribute(gut, 1));
  const mat = sidewalkMaterial();
  for (const g of chunk(geo, 350)) { g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; root.add(m); culls.push({mesh: m, maxDist: low ? 500 : 1200}); }
  return new Float32Array(pos);
}

export function furniture(root, culls, roads, onRoad, low) {
  const lamps = [], bollards = [], planters = [], heads = [];
  for (const s of roads) {
    const wide = s.width > 6, dx = (s.B.x-s.A.x)/s.L, dz = (s.B.z-s.A.z)/s.L;
    const at = (t, o) => [s.A.x + dx*t - dz*o, s.A.y + (s.B.y-s.A.y)*t/s.L + .15, s.A.z + dz*t + dx*o];
    const free = p => !onRoad(p[0], p[2], p[1]);
    if (wide) for (let t = 6, k = 0; t < s.L; t += low ? 48 : 34, k++) {
      const side = k%2 ? 1 : -1, p = at(t, side*(s.width/2 + .5)), yaw = Math.atan2(dz*side, -dx*side) - Math.PI/2;
      if (free(p)) { lamps.push([...p, yaw]); heads.push(p[0] + Math.cos(yaw)*1.9, p[1] + 6.9, p[2] - Math.sin(yaw)*1.9); }
    }
    if (s.next[1].length > 1 && wide) for (const side of [-1, 1]) for (let j = 0; j < 2; j++) { const p = at(Math.max(0, s.L - 3 - j*1.4), side*(s.width/2 + .35)); if (free(p)) bollards.push(p); }
    if (wide && s.L > 30) { const p = at(s.L*.5, s.width/2 + 1.9); if (free(p)) planters.push([...p, Math.atan2(dx, dz)]); }
  }
  const iron = std(0x1d1f22, .45, .8);
  instanced(root, culls, mergeGeometries([cyl(.08, .14, 7, 6, 0, 3.5, 0), cyl(.2, .24, .6, 6, 0, .3, 0), beam([0,6.8,0], [1,7.35,0], .06), beam([1,7.35,0], [1.9,7.15,0], .05), box(.7, .2, .34, 1.95, 7.02, 0)]), iron, lamps, {maxDist: low ? 280 : 550, shadow: true});
  instanced(root, culls, cyl(.08, .11, .95, 6, 0, .47, 0), iron, bollards, {maxDist: low ? 100 : 200});
  instanced(root, culls, mergeGeometries([box(.9, .55, 1.8, 0, .28, 0), box(1, .1, 1.9, 0, .56, 0)]), std(0x4c4a45, .9), planters, {maxDist: low ? 250 : 500, shadow: true});
  const bush = mergeGeometries([0, 1, 2, 3].map(i => new THREE.PlaneGeometry(.9, .7).rotateY(i*.79).translate(0, .85, (i%2 ? 1 : -1)*.35)));
  instanced(root, culls, bush, std(0x9aa080, .9, 0, {map: leafTexture(), alphaTest: .5, side: THREE.DoubleSide}), planters, {maxDist: low ? 180 : 400});
  return heads;
}
