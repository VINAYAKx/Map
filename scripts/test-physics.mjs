import assert from 'node:assert';
import {createWorld, makeWalker, stepWalker, makeCar, stepCar, bumpCars, carOverlap, FIXED_DT} from '../src/physics.js';
const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
// a wall along x=50, a road, and a 0.15 m kerb beyond z=5
const walls = new Float32Array(quad([50,0,-200], [50,0,200], [50,30,200], [50,30,-200]));
const road = new Float32Array(quad([-100,0,-100], [100,0,-100], [100,0,5], [-100,0,5]));
const walk = new Float32Array(quad([-100,.15,5], [100,.15,5], [100,.15,100], [-100,.15,100]));
const world = createWorld({walls, surfaces: [{pos: road, type: 'asphalt'}, {pos: walk, type: 'concrete'}]});

const car = makeCar(0, 0, -20, Math.PI/2);                    // facing the wall
let top = 0, maxX = -1e9;
for (let i = 0; i < 900; i++) { stepCar(world, car, {throttle: 1, steer: 0}); top = Math.max(top, car.vx); maxX = Math.max(maxX, car.x); }
assert(top > 20, 'car reaches speed: ' + top);
assert(maxX + 1.15 + 1.05 <= 50.05, 'car never passes the wall: ' + maxX);
assert(Math.abs(car.y - .4) < .25, 'suspension settles: ' + car.y);

const fast = {...makeCar(40, 0, 0, Math.PI/2), vx: 120};      // 430 km/h must not tunnel
for (let i = 0; i < 60; i++) stepCar(world, fast, {throttle: 0, steer: 0});
assert(fast.x < 50, 'no tunnelling: ' + fast.x);

const p = makeWalker(45, 0, -30);
for (let i = 0; i < 800; i++) stepWalker(world, p, 4, 3);      // diagonal into the wall
assert(p.x <= 49.61, 'walker stays outside wall: ' + p.x);
assert(p.z > -15, 'walker slides along wall: ' + p.z);
assert(Math.abs(p.y - .15) < .02, 'walker steps up the kerb: ' + p.y);
assert(world.raycast({x: 40, y: 2, z: 0}, {x: 60, y: 2, z: 0}) < .51, 'camera ray hits wall');

const turner = makeCar(0, 0, -60, 0);
for (let i = 0; i < 90; i++) stepCar(world, turner, {throttle: .6, steer: 0});
for (let i = 0; i < 60; i++) stepCar(world, turner, {throttle: .4, steer: 1});
assert(turner.yaw < -.2 && turner.x < -.3, 'right stick turns right: ' + turner.yaw);
// a 3 m alley: narrower than the car is long, so turning inside it must not push a corner into either side
const alley = createWorld({walls: new Float32Array([
  ...quad([-1.5,0,-50], [-1.5,0,50], [-1.5,8,50], [-1.5,8,-50]), ...quad([1.5,0,-50], [1.5,0,50], [1.5,8,50], [1.5,8,-50])])});
const stuck = makeCar(0, 0, 0, 0);
let deepest = 0;
for (let i = 0; i < 1200; i++) {
  stepCar(alley, stuck, {throttle: i % 200 < 100 ? 1 : -1, steer: i % 300 < 150 ? 1 : -1});
  deepest = Math.max(deepest, carOverlap(alley, stuck));
}
assert(deepest <= .031, 'car never ends a step inside a wall: ' + deepest);
assert(Math.abs(stuck.z) > 1, 'car can still drive in the alley: ' + stuck.z);
const me = {x: 0, y: 0, z: 0, vx: 5, vz: 0};
bumpCars(me, [{x: 1.5, y: 0, z: 0}]);
assert(me.x <= -.89 && me.vx <= 0, 'traffic pushes the car back');
console.log('physics tests passed', {top: top.toFixed(1), wallX: maxX.toFixed(2), dt: FIXED_DT.toFixed(4)});
