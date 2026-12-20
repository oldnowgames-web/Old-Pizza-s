import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const city = fs.readFileSync(path.join(root, 'js/city.js'), 'utf8');
const manager = fs.readFileSync(path.join(root, 'js/cityBuildingInstances.js'), 'utf8');

test('hotel e lojas mantêm as construções superiores procedurais originais', () => {
  assert.doesNotMatch(city, /building-upper-hotel|building-upper-store/);
  assert.match(city, /const height = floors \* 3\.2/);
  assert.match(city, /facadeBox\(width, height, depth, floors, rnd\)/);
  assert.doesNotMatch(city, /createBuildingModuleManager/);
});

test('os dois novos edifícios são posicionados apenas na terceira fileira', () => {
  assert.match(city, /additionalBuildingSlots = \['2:2', '2:5', '2:10', '2:13'\]/);
  assert.match(city, /building-large-kenney/);
  assert.match(city, /building-skyscraper-kenney/);
  assert.match(city, /cityBuildingInstances\.add\(name/);
});

test('modelos extras usam InstancedMesh e compartilham uma carga por arquivo', () => {
  assert.match(manager, /new THREE\.InstancedMesh/);
  assert.match(manager, /\[\.\.\.placements\.entries\(\)\]\.map/);
  assert.match(manager, /instanceMatrix\.setUsage\(THREE\.StaticDrawUsage\)/);
});

test('os dois GLBs adicionais existem e não estão vazios', () => {
  for (const file of ['building-large-kenney.glb', 'building-skyscraper-kenney.glb']) {
    const stat = fs.statSync(path.join(root, 'assets/models/city', file));
    assert.ok(stat.size > 10_000, `${file} deveria conter um modelo GLB válido`);
  }
});
