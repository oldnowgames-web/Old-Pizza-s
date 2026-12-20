import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'js/shopDetails.js'), 'utf8');

test('personagens internos são ancorados no nível real do piso da vitrine', () => {
  assert.match(source, /const floorY = Number\.isFinite\(M\.floorY\) \? M\.floorY : 0/);
  assert.match(source, /const y = Number\.isFinite\(o\.y\) \? o\.y : floorY/);
  assert.match(source, /P\.floorY = c\.yf/);
});

test('pessoas externas preservam a altura explícita da calçada', () => {
  assert.match(source, /person\(R, px, pz, \{/);
  assert.match(source, /y: gy\(pz\)/);
});

test('os personagens das vitrines continuam posicionados nos seus locais originais', () => {
  const interiorCalls = source.match(/person\(P,/g) || [];
  assert.equal(interiorCalls.length, 10);
  assert.match(source, /place\(shop\.peopleSpots \|\| \[\], shop\.people, true\)/);
});


test('piso interno das lojas fica rebaixado próximo ao nível da calçada', () => {
  assert.match(source, /const interiorFloorY = Math\.max\(0\.02, gy\(0\) - 0\.02\)/);
  assert.match(source, /yf: interiorFloorY/);
  assert.match(source, /M\.box\(dark, vx1 - vx0, 0\.1, D, c\.cx, c\.yf - 0\.05/);
  assert.match(source, /M\.box\(0x6a5c4e, vx1 - vx0, 0\.06, D, c\.cx, c\.yf, D \/ 2\)/);
});

test('vidros e esquadrias descem junto com o piso interno', () => {
  assert.match(source, /F\.box\(0x2a2522, fw \+ 0\.06, 0\.06, 0\.06, c\.cx, c\.yf, D\)/);
  assert.match(source, /vy1 - c\.yf/);
  assert.match(source, /pane\(vx0, vx1, c\.yf \+ 0\.03/);
  assert.match(source, /pane\(doorL, doorR, c\.yf \+ 0\.03/);
});
