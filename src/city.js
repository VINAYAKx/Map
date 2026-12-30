// Turns the flat-coloured OSM city into game layers. Source geometry is in centimetres.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {segments, addRoadCoords, chunk} from './geom.js';
import * as M from './materials.js';

const kindOf = n => {
  if (/bloks|Cube_Material/i.test(n)) return null;
  if (/water/i.test(n)) return 'water';
  if (/vegetation|forest/i.test(n)) return /forest/i.test(n) ? 'forest' : 'green';
  if (/roof/i.test(n)) return 'roof';
  if (/roads_pedestrian|paths_/i.test(n)) return 'path';
  if (/roads_(motorway|trunk|primary|secondary)/i.test(n)) return 'avenue';
  if (/roads_/i.test(n)) return 'street';
  if (/areas_/i.test(n)) return 'plaza';
  return 'building';
};

// One archetype, base height, height and seed per connected building.
function tagBuildings(geos) {
  const ids = new Map(), parent = [], find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const verts = geos.map(geo => {
    const a = geo.attributes.position.array, out = new Int32Array(a.length/3);
    for (let i = 0; i < out.length; i++) { const k = Math.round(a[i*3]*2) + ',' + Math.round(a[i*3+2]*2); let id = ids.get(k); if (id === undefined) { id = parent.length; parent.push(id); ids.set(k, id); } out[i] = id; }
    for (let i = 0; i < out.length; i += 3) for (const j of [i+1, i+2]) parent[find(out[j])] = find(out[i]);
    return out;
  });
  const lo = new Map(), hi = new Map(), at = new Map();
  geos.forEach((geo, g) => { const a = geo.attributes.position.array; verts[g].forEach((v, i) => { const r = find(v), y = a[i*3+1]; lo.set(r, Math.min(lo.get(r) ?? y, y)); hi.set(r, Math.max(hi.get(r) ?? y, y)); if (!at.has(r)) at.set(r, [a[i*3], a[i*3+2]]); }); });
  geos.forEach((geo, g) => {
    const out = new Float32Array(verts[g].length*4);
    verts[g].forEach((v, i) => {
      const r = find(v), [x, z] = at.get(r), h = hi.get(r) - lo.get(r);
      const frac = n => n - Math.floor(n);
      const rand = frac(Math.sin(Math.floor(x/8)*12.9898 + Math.floor(z/8)*78.233)*43758.5453);
      const pick = frac(rand*91.7);
      const style = h > 70 ? (pick < .55 ? 0 : pick < .75 ? 5 : 1) : h > 35 ? [0,1,3,5,1,2][pick*6|0] : [1,2,2,3,4,4,2,1,5,0][pick*10|0];
      out.set([style, lo.get(r), h, Math.floor(rand*997)], i*4);   // whole-number seed
    });
    geo.setAttribute('building', new THREE.BufferAttribute(out, 4));
  });
}

export function buildCity(gltfScene) {
  gltfScene.updateMatrixWorld(true);
  const groups = {};
  gltfScene.traverse(o => {
    if (!o.isMesh) return; const kind = kindOf(o.name); if (!kind) return;
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(src.attributes.position.array), 3));
    g.applyMatrix4(o.matrixWorld); g.scale(.01, .01, .01);
    (groups[kind] ??= []).push(g);
  });
  const median = (kinds, axis) => { const v = []; for (const k of kinds) for (const g of groups[k] ?? []) { const a = g.attributes.position.array; for (let i = axis; i < a.length; i += 30) v.push(a[i]); } v.sort((a, b) => a - b); return v[v.length >> 1] ?? 0; };
  const off = new THREE.Vector3(-median(['building'], 0), -median(['street', 'avenue'], 1), -median(['building'], 2));
  for (const k in groups) { groups[k] = mergeGeometries(groups[k]); groups[k].translate(off.x, off.y, off.z); groups[k].computeVertexNormals(); }
  const lift = {plaza: .03, green: .05, forest: .07, path: .1, street: .14, avenue: .16};
  for (const k in lift) groups[k]?.translate(0, lift[k], 0);

  tagBuildings([groups.building, groups.roof].filter(Boolean));
  const roads = segments([groups.avenue, groups.street]);
  for (const k of ['avenue', 'street']) if (groups[k]) addRoadCoords(groups[k], roads);
  for (const k of ['path', 'plaza']) if (groups[k]) groups[k].setAttribute('gutter', new THREE.BufferAttribute(new Float32Array(groups[k].attributes.position.count).fill(10), 1));

  const building = M.buildingMaterial(), road = M.roadMaterial(), paving = M.sidewalkMaterial(), turf = M.turfMaterial();
  const mats = {building, roof: building, water: M.waterMaterial(), avenue: road, street: road, path: paving, plaza: paving, green: turf, forest: turf};
  const root = new THREE.Group();
  for (const k in groups) for (const g of chunk(groups[k], 700)) {
    const mesh = new THREE.Mesh(g, mats[k]); mesh.receiveShadow = true; mesh.castShadow = k === 'building' || k === 'roof';
    root.add(mesh);
  }
  const ground = makeGround(groups); root.add(ground.mesh);
  const walls = mergeGeometries([groups.building, groups.roof].filter(Boolean).map(g => { const c = new THREE.BufferGeometry(); c.setAttribute('position', g.attributes.position); return c; })).attributes.position.array;
  return {root, groups, roads, heightAt: ground.heightAt, walls};
}

// The source has no terrain, so build one from the heights of roads and paths.
function makeGround(groups) {
  const box = new THREE.Box3(); for (const k in groups) { groups[k].computeBoundingBox(); box.union(groups[k].boundingBox); }
  box.expandByScalar(400);
  const S = 30, nx = Math.ceil((box.max.x-box.min.x)/S)+1, nz = Math.ceil((box.max.z-box.min.z)/S)+1;
  const low = new Float32Array(nx*nz).fill(1e9), h = new Float32Array(nx*nz), fixed = new Uint8Array(nx*nz);
  const idx = (x, z) => Math.round((z-box.min.z)/S)*nx + Math.round((x-box.min.x)/S);
  for (const k of ['avenue', 'street', 'path', 'plaza', 'green']) { const a = groups[k]?.attributes.position.array; if (!a) continue;
    for (let i = 0; i < a.length; i += 3) { const j = idx(a[i], a[i+2]); low[j] = Math.min(low[j], a[i+1]); } }
  for (let j = 0; j < h.length; j++) if (low[j] < 1e9) { h[j] = low[j]-.2; fixed[j] = 1; }
  for (let pass = 0; pass < 300; pass++) for (let z = 1; z < nz-1; z++) for (let x = 1; x < nx-1; x++) { const j = z*nx+x; if (!fixed[j]) h[j] = (h[j-1]+h[j+1]+h[j-nx]+h[j+nx])/4; }
  const w = groups.water?.attributes.position.array;
  if (w) { const t = new THREE.Triangle(), q = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < w.length; i += 9) { t.a.set(w[i], 0, w[i+2]); t.b.set(w[i+3], 0, w[i+5]); t.c.set(w[i+6], 0, w[i+8]);
      const y = Math.min(w[i+1], w[i+4], w[i+7]) - 4;
      for (let z = Math.min(w[i+2], w[i+5], w[i+8]); z <= Math.max(w[i+2], w[i+5], w[i+8]); z += S*.7)
        for (let x = Math.min(w[i], w[i+3], w[i+6]); x <= Math.max(w[i], w[i+3], w[i+6]); x += S*.7) {
          q.set(x, 0, z); t.closestPointToPoint(q, b); if (b.distanceTo(q) < S*.3) { const j = idx(x, z); h[j] = Math.min(h[j], y); } } } }
  const geo = new THREE.PlaneGeometry((nx-1)*S, (nz-1)*S, nx-1, nz-1); geo.rotateX(-Math.PI/2);
  geo.translate(box.min.x+(nx-1)*S/2, 0, box.min.z+(nz-1)*S/2);
  const a = geo.attributes.position; for (let j = 0; j < a.count; j++) a.setY(j, h[j]);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, M.groundMaterial()); mesh.receiveShadow = true;
  const heightAt = (x, z) => { const fx = THREE.MathUtils.clamp((x-box.min.x)/S, 0, nx-1.001), fz = THREE.MathUtils.clamp((z-box.min.z)/S, 0, nz-1.001), i = fx|0, k = fz|0, u = fx-i, v = fz-k, j = k*nx+i;
    return u + v < 1 ? h[j] + (h[j+1]-h[j])*u + (h[j+nx]-h[j])*v : h[j+nx+1] + (h[j+nx]-h[j+nx+1])*(1-u) + (h[j+1]-h[j+nx+1])*(1-v); };
  return {mesh, heightAt};
}

// The New York reference shown with its own materials, centred on the origin.
export function buildBlock(model) {
  const root = new THREE.Group(); root.add(model);
  const box = new THREE.Box3().setFromObject(model), c = box.getCenter(new THREE.Vector3());
  model.position.set(-c.x, 0, -c.z); root.updateMatrixWorld(true);
  const walls = [];
  model.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true;
    if (/Facade|stone|marble|concrete/i.test(o.material.name)) { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
      const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 9) if (Math.min(a[i+1], a[i+4], a[i+7]) < 3) for (let k = 0; k < 9; k++) walls.push(a[i+k]); } });
  return {root, walls: new Float32Array(walls), heightAt: () => 0};
}
