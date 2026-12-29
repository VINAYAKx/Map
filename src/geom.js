// Road analysis and geometry helpers.
import * as THREE from 'three';

// Road ribbons are pairs of triangles. Each pair gives one centre-line segment.
export function segments(geos) {
  const segs = [];
  for (const geo of geos) {
    if (!geo) continue; const a = geo.attributes.position.array;
    for (let i = 0; i + 18 <= a.length; i += 18) {
      const pts = [];
      for (let k = 0; k < 6; k++) { const v = new THREE.Vector3().fromArray(a, i + k*3); if (!pts.some(p => p.distanceToSquared(v) < .01)) pts.push(v); }
      if (pts.length !== 4) { i -= 9; continue; }
      const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(.25);
      pts.sort((p, q) => Math.atan2(p.z-c.z, p.x-c.x) - Math.atan2(q.z-c.z, q.x-c.x));
      const e = [0,1,2,3].map(k => [pts[k], pts[(k+1)%4]]), len = e.map(([p, q]) => p.distanceTo(q));
      const s = len[0] + len[2] < len[1] + len[3] ? 0 : 1;
      const A = e[s][0].clone().add(e[s][1]).multiplyScalar(.5), B = e[s+2][0].clone().add(e[s+2][1]).multiplyScalar(.5);
      const L = A.distanceTo(B), width = (len[s] + len[s+2]) / 2;
      if (L > 1.5) segs.push({A, B, L, width, geo, first: i, next: [[], []]});
    }
  }
  const nodes = new Map(), key = p => Math.round(p.x/3) + ',' + Math.round(p.z/3);
  segs.forEach(s => [s.A, s.B].forEach((p, end) => { const k = key(p); if (!nodes.has(k)) nodes.set(k, []); nodes.get(k).push([s, end]); }));
  segs.forEach(s => [s.A, s.B].forEach((p, end) => { s.next[end] = nodes.get(key(p)).filter(n => n[0] !== s); }));
  return segs;
}

// Per-vertex road coordinates so markings are drawn by the shader: lateral, along, width, length + junction flags.
export function addRoadCoords(geo, segs) {
  const n = geo.attributes.position.count, road = new Float32Array(n*4), junc = new Float32Array(n*2), a = geo.attributes.position.array;
  for (const s of segs) {
    if (s.geo !== geo) continue;
    const dx = (s.B.x-s.A.x)/s.L, dz = (s.B.z-s.A.z)/s.L;
    for (let v = s.first/3; v < s.first/3 + 6; v++) {
      const px = a[v*3] - s.A.x, pz = a[v*3+2] - s.A.z;
      road.set([-px*dz + pz*dx, px*dx + pz*dz, s.width, s.L], v*4);
      junc.set([s.next[0].length > 1 ? 1 : 0, s.next[1].length > 1 ? 1 : 0], v*2);
    }
  }
  geo.setAttribute('road', new THREE.BufferAttribute(road, 4)); geo.setAttribute('junction', new THREE.BufferAttribute(junc, 2));
}

// Split a big non-indexed geometry into square cells so off-screen parts are culled.
export function chunk(geo, size) {
  const pos = geo.attributes.position.array, cells = new Map();
  for (let i = 0; i < geo.attributes.position.count; i += 3) {
    const k = Math.floor(pos[i*3]/size) + ',' + Math.floor(pos[i*3+2]/size);
    if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i);
  }
  return [...cells.values()].map(list => {
    const g = new THREE.BufferGeometry();
    for (const [name, at] of Object.entries(geo.attributes)) {
      const n = at.itemSize, out = new Float32Array(list.length*3*n);
      list.forEach((v, j) => out.set(at.array.subarray(v*n, (v+3)*n), j*3*n));
      g.setAttribute(name, new THREE.BufferAttribute(out, n));
    }
    g.computeBoundingSphere(); return g;
  });
}

// Instances grouped by cell, hidden beyond maxDist. Returns the meshes for distance culling.
export function instanced(root, culls, geo, mat, list, {cell = 600, maxDist = 0, shadow = false, color} = {}) {
  const cells = new Map(), d = new THREE.Object3D(), meshes = [];
  if (maxDist) cell = Math.min(cell, Math.max(250, maxDist*.6));
  list.forEach((p, i) => { const k = Math.floor(p[0]/cell) + ',' + Math.floor(p[2]/cell); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); });
  for (const ids of cells.values()) {
    const m = new THREE.InstancedMesh(geo, mat, ids.length);
    ids.forEach((id, j) => {
      const p = list[id];
      d.position.set(p[0], p[1], p[2]); d.rotation.set(0, p[3] ?? 0, 0); d.scale.set(p[4] ?? 1, p[5] ?? p[4] ?? 1, p[6] ?? p[4] ?? 1); d.updateMatrix();
      m.setMatrixAt(j, d.matrix); if (color) m.setColorAt(j, color(id));
    });
    m.computeBoundingSphere(); m.castShadow = shadow; m.receiveShadow = true; root.add(m); meshes.push(m);
    if (maxDist) culls.push({mesh: m, maxDist});
  }
  return meshes;
}
