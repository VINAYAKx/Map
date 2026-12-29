// Usage: node scripts/inspect.mjs [file.glb ...]  (no dependencies)
import {readFileSync, readdirSync} from 'node:fs';
const files = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync('.').filter(f => f.endsWith('.glb'));
for (const f of files) {
  const b = readFileSync(f);
  if (b.toString('ascii', 0, 4) !== 'glTF') { console.log(f, 'is not a GLB file'); continue; }
  const g = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
  let verts = 0, tris = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of g.meshes ?? []) for (const p of mesh.primitives) {
    const pos = g.accessors[p.attributes.POSITION];
    verts += pos.count;
    const n = p.indices === undefined ? pos.count : g.accessors[p.indices].count;
    const mode = p.mode ?? 4;
    tris += mode === 4 ? n / 3 : mode === 5 || mode === 6 ? n - 2 : 0;
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], pos.min[i]); max[i] = Math.max(max[i], pos.max[i]); }
  }
  console.log(`\n${f}  ${(b.length / 1e6).toFixed(1)} MB`);
  console.log(`  meshes ${g.meshes?.length ?? 0}, vertices ${verts}, triangles ${Math.round(tris)}`);
  console.log(`  local bounds (before node transforms): ${max.map((v, i) => (v - min[i]).toFixed(2)).join(' x ')}`);
  console.log(`  root nodes: ${(g.scenes?.[g.scene ?? 0]?.nodes ?? []).map(i => JSON.stringify({name: g.nodes[i].name, rotation: g.nodes[i].rotation, scale: g.nodes[i].scale, matrix: g.nodes[i].matrix})).join(' ')}`);
  console.log(`  materials ${g.materials?.length ?? 0}: ${(g.materials ?? []).map(m => `${m.name}[${m.alphaMode ?? 'OPAQUE'}]`).join(', ')}`);
  console.log(`  images ${g.images?.length ?? 0}: ${(g.images ?? []).map(i => `${i.mimeType} ${((g.bufferViews[i.bufferView]?.byteLength ?? 0) / 1e6).toFixed(1)}MB`).join(', ')}`);
  console.log(`  extensions: ${g.extensionsUsed?.join(', ') || 'none'}`);
  console.log(`  credit: ${JSON.stringify(g.asset?.extras ?? {})}`);
}
