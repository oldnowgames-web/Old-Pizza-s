import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShape, shapeFromBox, penetration, segmentHitsBox, floorHeight } from '../js/collision.js';
import { Crowd, blocksMove } from '../js/crowd.js';
import { walkLimits, CITY_EDGE_MIN_X, CITY_EDGE_MAX_X } from '../js/worldLimits.js';

const long = { min: { x: -.5, y: 0, z: -.07 }, max: { x: .5, y: .15, z: .07 } };
const wall = shapeFromBox({ minX: .3, maxX: .5, minZ: -1, maxZ: 1, minY: 0, maxY: 2.6 });

test('objeto comprido: a caixa acompanha o giro', () => {
  assert.ok(penetration(makeShape(long, { x: 0, y: 0, z: 0 }, 0), wall) > 0);
  assert.equal(penetration(makeShape(long, { x: 0, y: 0, z: 0 }, Math.PI / 2), wall), 0);
});

test('objeto apoiado em cima de um móvel não colide com ele', () => {
  const table = shapeFromBox({ minX: -1, maxX: 1, minZ: -1, maxZ: 1, minY: 0, maxY: .86 });
  assert.equal(penetration(makeShape(long, { x: 0, y: .866, z: 0 }, 0), table), 0);
});

test('parede entre dois pontos é detectada', () => {
  const box = { minX: -1, maxX: 1, minZ: -.1, maxZ: .1 };
  assert.ok(segmentHitsBox(0, -1, 0, 1, box));
  assert.ok(!segmentHitsBox(0, -1, 0, -.5, box));
});

test('limites acessíveis mudam entre cozinha, pátio e rua', () => {
  assert.ok(walkLimits(0).maxX < walkLimits(20).maxX);
  assert.ok(walkLimits(20).maxX < walkLimits(40).maxX);
  assert.equal(floorHeight(0, 0), 0);
});

test('personagens em corredor se cruzam sem sobrepor nem travar', () => {
  const crowd = new Crowd();
  const a = { key: {}, position: { x: 0, z: 0 }, radius: .23, movable: true };
  const b = { key: {}, position: { x: 0, z: 3 }, radius: .23, movable: true };
  let closest = 9;
  for (let i = 0; i < 300; i++) {
    if (a.position.z < 3) a.position.z += .02;
    if (b.position.z > 0) b.position.z -= .02;
    crowd.update(1 / 60, [a, b]);
    closest = Math.min(closest, Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z));
  }
  assert.ok(closest > .36, `aproximação mínima ${closest}`);
  assert.ok(a.position.z >= 3 && b.position.z <= 0);
});

test('jogador não atravessa personagem, mas sempre consegue se afastar', () => {
  const bodies = [{ x: 0, z: 0, radius: .23 }];
  assert.ok(blocksMove(0, 1, 0, .4, bodies, .28));
  assert.ok(!blocksMove(0, .3, 0, .4, bodies, .28));
});

test('barreira invisível no fim da fileira de prédios da cidade', () => {
  assert.equal(walkLimits(40).maxX, CITY_EDGE_MAX_X);
  assert.equal(walkLimits(40).minX, CITY_EDGE_MIN_X);
  assert.ok(walkLimits(40, .3).maxX < CITY_EDGE_MAX_X);
});

function referencePenetration(a, b, epsilon = .003) {
  let depth = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (depth <= epsilon) return 0;
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const axes = [];
  for (const shape of [a, b]) {
    const c = Math.cos(shape.yaw);
    const s = Math.sin(shape.yaw);
    axes.push([c, -s], [s, c]);
  }
  const radius = (shape, [ax, az]) => {
    const c = Math.cos(shape.yaw);
    const s = Math.sin(shape.yaw);
    return shape.hx * Math.abs(ax * c - az * s) + shape.hz * Math.abs(ax * s + az * c);
  };
  for (const axis of axes) {
    const overlap = radius(a, axis) + radius(b, axis) - Math.abs(dx * axis[0] + dz * axis[1]);
    if (overlap <= epsilon) return 0;
    depth = Math.min(depth, overlap);
  }
  return depth;
}

test('SAT otimizado mantém o mesmo resultado da implementação de referência', () => {
  let seed = 0x12345678;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 0; i < 12000; i++) {
    const a = {
      x: random() * 4 - 2,
      z: random() * 4 - 2,
      hx: .015 + random() * .6,
      hz: .015 + random() * .6,
      yaw: random() * Math.PI * 2 - Math.PI,
      minY: random() * 2,
      maxY: 2 + random() * 2,
    };
    const b = {
      x: random() * 4 - 2,
      z: random() * 4 - 2,
      hx: .015 + random() * .6,
      hz: .015 + random() * .6,
      yaw: random() * Math.PI * 2 - Math.PI,
      minY: random() * 2,
      maxY: 2 + random() * 2,
    };
    const expected = referencePenetration(a, b);
    const actual = penetration(a, b);
    assert.ok(Math.abs(actual - expected) < 1e-10, `caso ${i}: ${actual} != ${expected}`);
  }
});

test('crowd reutiliza o buffer de corpos entre atualizações', () => {
  const crowd = new Crowd();
  const a = { key: {}, position: { x: 0, z: 0 }, radius: .23, movable: false };
  const b = { key: {}, position: { x: 2, z: 0 }, radius: .23, movable: false };
  const bodies = [a, b];
  const obstacles = [{ key: {}, position: { x: 4, z: 0 }, radius: .28, movable: false }];

  crowd.update(1 / 60, bodies, obstacles);
  const buffer = crowd.allBodies;
  assert.equal(buffer.length, 3);
  assert.equal(buffer[0], a);
  assert.equal(buffer[2], obstacles[0]);

  crowd.update(1 / 60, bodies, obstacles);
  assert.equal(crowd.allBodies, buffer);
  assert.equal(buffer.length, 3);
});
