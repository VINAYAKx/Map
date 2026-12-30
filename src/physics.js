// Fixed-step physics for a static city. Pure JavaScript so it can be tested in Node.
export const FIXED_DT = 1 / 60, STEP_HEIGHT = 0.35;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const SURFACE = {asphalt: {mu: .82, roll: .012, grip: 9}, concrete: {mu: .95, roll: .015, grip: 11}, turf: {mu: .55, roll: .06, grip: 5}};

class Grid {
  constructor(size) { this.size = size; this.map = new Map(); }
  key(i, j) { return i * 100003 + j; }
  add(item, x0, z0, x1, z1) {
    const s = this.size;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++)
      for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
        const k = this.key(i, j); let a = this.map.get(k);
        if (!a) this.map.set(k, a = []);
        a.push(item);
      }
  }
  at(x, z) { return this.map.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))); }
}

// walls: triangle positions of buildings. surfaces: [{pos, type}]. heightAt: terrain fallback.
export function createWorld({walls, surfaces = [], heightAt = () => 0}) {
  const wallGrid = new Grid(8), seen = new Set();
  const w = walls;
  for (let i = 0; i + 8 < w.length; i += 9) {
    const ux = w[i+3]-w[i], uy = w[i+4]-w[i+1], uz = w[i+5]-w[i+2], vx = w[i+6]-w[i], vy = w[i+7]-w[i+1], vz = w[i+8]-w[i+2];
    const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx, len = Math.hypot(nx, ny, nz);
    if (!len || Math.abs(ny) / len > .3) continue;              // only near-vertical faces block
    let best = -1, a = 0, b = 3;
    for (const [p, q] of [[0,3],[3,6],[6,0]]) { const d = (w[i+p]-w[i+q])**2 + (w[i+p+2]-w[i+q+2])**2; if (d > best) { best = d; a = p; b = q; } }
    const s = {ax: w[i+a], az: w[i+a+2], bx: w[i+b], bz: w[i+b+2], y0: Math.min(w[i+1], w[i+4], w[i+7]), y1: Math.max(w[i+1], w[i+4], w[i+7])};
    const key = [s.ax, s.az, s.bx, s.bz].map(v => Math.round(v * 4)).join();
    if (seen.has(key)) continue; seen.add(key);
    wallGrid.add(s, Math.min(s.ax, s.bx) - 2, Math.min(s.az, s.bz) - 2, Math.max(s.ax, s.bx) + 2, Math.max(s.az, s.bz) + 2);
  }
  const floorGrid = new Grid(8);
  for (const {pos, type} of surfaces) for (let i = 0; i + 8 < pos.length; i += 9)
    floorGrid.add({p: pos, i, type}, Math.min(pos[i], pos[i+3], pos[i+6]), Math.min(pos[i+2], pos[i+5], pos[i+8]), Math.max(pos[i], pos[i+3], pos[i+6]), Math.max(pos[i+2], pos[i+5], pos[i+8]));

  // Highest surface at (x,z) that is not far above yRef (so bridges overhead are ignored).
  function ground(x, z, yRef = 1e9) {
    let y = heightAt(x, z), type = 'concrete';
    for (const {p, i, type: t} of floorGrid.at(x, z) ?? []) {
      const d = (p[i+5]-p[i+8])*(p[i]-p[i+6]) + (p[i+6]-p[i+3])*(p[i+2]-p[i+8]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((p[i+5]-p[i+8])*(x-p[i+6]) + (p[i+6]-p[i+3])*(z-p[i+8])) / d;
      const v = ((p[i+8]-p[i+2])*(x-p[i+6]) + (p[i]-p[i+6])*(z-p[i+8])) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const h = u*p[i+1] + v*p[i+4] + (1-u-v)*p[i+7];
      if (h >= y - .05 && h <= yRef + 1) { y = h; type = t; }
    }
    return {y, type};
  }

  // Push a vertical capsule (circle from y0 to y1) out of walls and cancel velocity into them.
  function collide(o, r, y0, y1) {
    let hit = null;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const s of wallGrid.at(o.x, o.z) ?? []) {
        if (s.y1 <= y0 + STEP_HEIGHT || s.y0 >= y1) continue;
        const dx = s.bx - s.ax, dz = s.bz - s.az, t = clamp(((o.x-s.ax)*dx + (o.z-s.az)*dz) / (dx*dx + dz*dz || 1), 0, 1);
        let nx = o.x - s.ax - dx*t, nz = o.z - s.az - dz*t, d = Math.hypot(nx, nz);
        if (d >= r) continue;
        if (d < 1e-6) { const l = Math.hypot(dx, dz) || 1; nx = -dz/l; nz = dx/l; if (nx*o.vx + nz*o.vz > 0) { nx = -nx; nz = -nz; } d = 0; }
        else { nx /= d; nz /= d; }
        o.x += nx*(r-d); o.z += nz*(r-d);
        const into = o.vx*nx + o.vz*nz;
        if (into < 0) { o.vx -= nx*into; o.vz -= nz*into; }         // slide along the wall
        hit = {nx, nz, speed: Math.max(-into, 0)}; moved = true;
      }
      if (!moved) break;
    }
    return hit;
  }

  // How far a vertical capsule is inside the nearest wall (0 = clear).
  function overlap(x, z, r, y0, y1) {
    let worst = 0;
    for (const s of wallGrid.at(x, z) ?? []) {
      if (s.y1 <= y0 + STEP_HEIGHT || s.y0 >= y1) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az, t = clamp(((x-s.ax)*dx + (z-s.az)*dz) / (dx*dx + dz*dz || 1), 0, 1);
      worst = Math.max(worst, r - Math.hypot(x - s.ax - dx*t, z - s.az - dz*t));
    }
    return worst;
  }

  // Fraction of the way from a to b before the first wall (1 = clear).
  function raycast(a, b) {
    let best = 1;
    const dx = b.x - a.x, dz = b.z - a.z, steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 4)), done = new Set();
    for (let k = 0; k <= steps; k++) for (const s of wallGrid.at(a.x + dx*k/steps, a.z + dz*k/steps) ?? []) {
      if (done.has(s)) continue; done.add(s);
      const ex = s.bx - s.ax, ez = s.bz - s.az, den = dx*ez - dz*ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((s.ax-a.x)*ez - (s.az-a.z)*ex) / den, u = ((s.ax-a.x)*dz - (s.az-a.z)*dx) / den, y = a.y + (b.y-a.y)*t;
      if (t >= 0 && t < best && u >= 0 && u <= 1 && y >= s.y0 && y <= s.y1) best = t;
    }
    return best;
  }
  return {ground, collide, overlap, raycast};
}

export function makeWalker(x, y, z) { return {x, y, z, vx: 0, vy: 0, vz: 0, surface: 'concrete'}; }
export function stepWalker(world, p, wishX, wishZ, dt = FIXED_DT) {
  const R = .4, g = SURFACE[p.surface], k = 1 - Math.exp(-g.grip * dt);
  p.vx += (wishX - p.vx) * k; p.vz += (wishZ - p.vz) * k;
  const under = world.ground(p.x, p.z, p.y); p.surface = under.type;
  if (p.y > under.y + STEP_HEIGHT) { p.vy -= 9.81 * dt; p.y = Math.max(under.y, p.y + p.vy * dt); }
  else { p.vy = 0; p.y += (under.y - p.y) * Math.min(1, 18 * dt); }
  const n = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vz) * dt / (R * .5)));   // sub-steps stop tunnelling
  for (let i = 0; i < n; i++) {
    const ox = p.x, oz = p.z;
    p.x += p.vx * dt / n; p.z += p.vz * dt / n;
    world.collide(p, R, p.y, p.y + 1.8);
    const rise = world.ground(p.x, p.z, p.y).y - p.y;
    const steep = rise > STEP_HEIGHT + Math.hypot(p.x-ox, p.z-oz) && rise > .9;
    // a gap narrower than the body cannot be solved by pushing, so stay where we were
    const squeezed = world.overlap(p.x, p.z, R, p.y, p.y + 1.8) > .02 && world.overlap(ox, oz, R, p.y, p.y + 1.8) <= .02;
    if (steep || squeezed) { p.x = ox; p.z = oz; p.vx = p.vz = 0; }
  }
}

// Four spring-damper wheels for ride, two slipping axles for handling.
export const CAR = {mass: 1350, front: 1.35, rear: 1.35, half: .82, rest: .55, spring: 38000, damper: 4200, wheel: .34, power: 9200, brake: 14000, drag: .9, steer: .58};
export function makeCar(x, y, z, yaw) { return {x, y: y + CAR.rest, z, yaw, vx: 0, vy: 0, vz: 0, r: 0, pitch: 0, roll: 0, pv: 0, rv: 0, steer: 0, spin: 0, surface: 'asphalt', slip: 0, comp: [0,0,0,0]}; }
export function stepCar(world, c, input, dt = FIXED_DT) {
  const C = CAR, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -fz, rz = fx;   // forward and right
  let u = c.vx*fx + c.vz*fz, v = c.vx*rx + c.vz*rz;
  const target = clamp(input.steer, -1, 1) * C.steer / (1 + Math.abs(u) / 22);
  c.steer += clamp(target - c.steer, -2.2*dt, 2.2*dt);
  // suspension
  let lift = 0, pt = 0, rt = 0, grounded = 0; const types = {};
  [[C.front, -C.half], [C.front, C.half], [-C.rear, -C.half], [-C.rear, C.half]].forEach(([l, s], i) => {
    const hy = c.y + c.pitch*l - c.roll*s;                        // body height at this corner
    const gr = world.ground(c.x + fx*l + rx*s, c.z + fz*l + rz*s, c.y - C.rest);
    const comp = clamp(C.rest - (hy - gr.y), 0, C.rest), vel = c.vy + c.pv*l - c.rv*s;
    c.comp[i] = comp;
    if (comp <= 0) return;
    const f = Math.max(0, C.spring*comp - C.damper*vel);
    lift += f; pt += f*l; rt -= f*s; grounded++; types[gr.type] = (types[gr.type] || 0) + 1;
  });
  c.surface = Object.keys(types).sort((a, b) => types[b] - types[a])[0] || c.surface;
  const S = SURFACE[c.surface], traction = grounded / 4;
  c.vy += (lift / C.mass - 9.81) * dt;
  c.pv += (pt / (C.mass * 1.6) - c.pv * 3 - c.pitch * 6) * dt; c.rv += (rt / (C.mass * .8) - c.rv * 4 - c.roll * 10) * dt;
  c.pitch = clamp(c.pitch + c.pv*dt, -.35, .35); c.roll = clamp(c.roll + c.rv*dt, -.3, .3);
  // drivetrain, drag and tyres
  let drive = 0;
  if (input.throttle > 0) drive = u < -.5 ? C.brake*input.throttle : C.power*input.throttle*clamp(1 - u/45, 0, 1);
  else if (input.throttle < 0) drive = u > .5 ? C.brake*input.throttle : C.power*.5*input.throttle*clamp(1 + u/9, 0, 1);
  const resist = C.drag*u*Math.abs(u) + S.roll*C.mass*9.81*Math.sign(u);
  const load = C.mass*9.81*.5, dir = u >= 0 ? 1 : -1;
  const slipF = Math.atan2(v + C.front*c.r, Math.abs(u) + .5) - c.steer*dir;
  const slipR = Math.atan2(v - C.rear*c.r, Math.abs(u) + .5);
  const rearGrip = input.handbrake ? .35 : 1;
  const fyF = -S.mu*load*clamp(slipF*7, -1, 1)*traction, fyR = -S.mu*load*rearGrip*clamp(slipR*8, -1, 1)*traction;
  c.slip = Math.abs(slipR);
  const du = (drive*traction - resist - (input.handbrake ? Math.sign(u)*4000 : 0)) / C.mass + c.r*v;
  const dv = (fyF + fyR)/C.mass - c.r*u;
  const u0 = u; u += du*dt; v += dv*dt;
  c.r += (C.front*fyF - C.rear*fyR) / (C.mass*1.7) * dt;
  const slow = clamp(1 - Math.abs(u)/4, 0, 1);                      // kinematic steering when crawling
  const kin = u * Math.tan(c.steer) / (C.front + C.rear);
  c.r += (kin - c.r)*slow*Math.min(1, 12*dt); v *= 1 - slow*Math.min(1, 10*dt);
  if (!input.throttle && Math.abs(u0) < .3) u *= .9;
  c.yaw -= c.r*dt;
  const nfx = Math.sin(c.yaw), nfz = Math.cos(c.yaw);
  c.vx = nfx*u - nfz*v; c.vz = nfz*u + nfx*v;
  c.spin += u/C.wheel*dt;
  // ride height first, so walls are tested against the height the car ends the step at
  c.y += c.vy*dt;
  const floor = world.ground(c.x, c.z, c.y - C.rest).y + .12;
  if (c.y < floor) { c.y = floor; c.vy = Math.max(c.vy, 0); }
  // continuous collision: sub-step so the car never moves more than half a radius at once
  const n = Math.max(1, Math.ceil(Math.hypot(c.vx, c.vz)*dt / (BODY.radius*.4)));
  for (let k = 0; k < n; k++) {
    c.x += c.vx*dt/n; c.z += c.vz*dt/n;
    pushCar(world, c);
  }
  keepClear(world, c);
}

// The car's collision shape: three circles along its length.
const BODY = {radius: 1.05, offsets: [1.15, 0, -1.15], top: 1};
const span = c => [c.y - CAR.rest, c.y + BODY.top];
function pushCar(world, c) {
  // pushing one end out can push the other in, so repeat until all three are clear
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const off of BODY.offsets) {
      const q = {x: c.x + Math.sin(c.yaw)*off, z: c.z + Math.cos(c.yaw)*off, vx: c.vx, vz: c.vz}, ox = q.x, oz = q.z;
      const hit = world.collide(q, BODY.radius, ...span(c));
      if (!hit) continue;
      moved = true;
      c.x += q.x - ox; c.z += q.z - oz; c.vx = q.vx; c.vz = q.vz;
      c.r += clamp(off*(hit.nx*Math.cos(c.yaw) - hit.nz*Math.sin(c.yaw))*hit.speed*.02, -.6, .6);
    }
    if (!moved) break;
  }
}
// Deepest any part of the car is inside a wall.
export function carOverlap(world, c) {
  return Math.max(...BODY.offsets.map(off => world.overlap(c.x + Math.sin(c.yaw)*off, c.z + Math.cos(c.yaw)*off, BODY.radius, ...span(c))));
}
// Never leave the car inside a wall: a turn or squeeze that pushing cannot solve is undone.
function keepClear(world, c) {
  if (carOverlap(world, c) <= .03) { c.safe = {x: c.x, z: c.z, yaw: c.yaw}; return; }
  const s = c.safe;
  if (!s || Math.hypot(s.x - c.x, s.z - c.z) > 3 || carOverlap(world, {...c, ...s}) > .03) return;
  c.x = s.x; c.z = s.z; c.yaw = s.yaw; c.vx = c.vz = c.r = 0;
}

// Bump off other cars: push apart and lose the closing speed.
export function bumpCars(c, others, radius = 2.4, world) {
  let bumped = false;
  for (const o of others) {
    const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz);
    if (d >= radius || d < 1e-6 || Math.abs(c.y - o.y) > 3) continue;
    const nx = dx/d, nz = dz/d, into = c.vx*nx + c.vz*nz;
    c.x += nx*(radius-d); c.z += nz*(radius-d);
    if (into < 0) { c.vx -= nx*into*1.3; c.vz -= nz*into*1.3; }
    bumped = true;
  }
  if (bumped && world) { pushCar(world, c); keepClear(world, c); }
}
