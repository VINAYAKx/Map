// Every texture is generated here; nothing is downloaded.
import * as THREE from 'three';

let aniso = 8;
export const setAnisotropy = v => { aniso = v; };
function finish(t, srgb) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
const hash = (x, y, s) => { let h = x*374761393 + y*668265263 + s*1442695041; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

// Tileable noise. r: fine grain, g: broad patches, b: medium fbm, a: speckle.
export function noiseTexture(size = 1024) {
  const data = new Uint8Array(size*size*4);
  const layer = (cells, seed) => {
    const grid = new Float32Array(cells*cells); for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) grid[y*cells+x] = hash(x, y, seed);
    return (x, y) => {
      const fx = x*cells/size, fy = y*cells/size, i = fx|0, j = fy|0, u = fx-i, v = fy-j, su = u*u*(3-2*u), sv = v*v*(3-2*v), i1 = (i+1)%cells, j1 = (j+1)%cells;
      return (grid[j*cells+i]*(1-su) + grid[j*cells+i1]*su)*(1-sv) + (grid[j1*cells+i]*(1-su) + grid[j1*cells+i1]*su)*sv;
    };
  };
  const a = layer(256, 1), b = layer(8, 2), c = layer(20, 3), d = layer(48, 4), e = layer(112, 5);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y*size+x)*4;
    data[i] = 255*(a(x,y)*.65 + e(x,y)*.35); data[i+1] = 255*(b(x,y)*.65 + c(x,y)*.35);
    data[i+2] = 255*(c(x,y)*.5 + d(x,y)*.3 + e(x,y)*.2); data[i+3] = 255*hash(x, y, 9);
  }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), false);
}

function canvas(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); return finish(new THREE.CanvasTexture(c), true); }

export const leafTexture = () => canvas(1024, (g, s) => {
  for (let i = 0; i < 1500; i++) {
    const r = Math.sqrt(Math.random())*s*.44, a = Math.random()*6.283, x = s/2 + Math.cos(a)*r, y = s/2 + Math.sin(a)*r, l = 22 + Math.random()*20;
    g.save(); g.translate(x, y); g.rotate(Math.random()*6.283);
    g.fillStyle = `hsl(${72 + Math.random()*28},${24 + Math.random()*16}%,${17 + Math.random()*20}%)`;
    g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l*.62, l, 0); g.quadraticCurveTo(0, l*.62, -l, 0); g.fill();
    g.strokeStyle = 'rgba(190,200,120,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); g.restore();
  }
});
export const barkTexture = (base = [72, 60, 48]) => canvas(512, (g, s) => {
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2200; i++) { const k = .55 + Math.random()*.8; g.fillStyle = `rgb(${base.map(v => v*k|0)})`; g.fillRect(Math.random()*s, Math.random()*s, 3 + Math.random()*7, 18 + Math.random()*70); }
});
export const glowTexture = () => canvas(64, g => { const r = g.createRadialGradient(32,32,0,32,32,32); r.addColorStop(0, '#fff'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
