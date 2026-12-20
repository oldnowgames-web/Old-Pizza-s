import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { disposeObjectResources } from '../js/resourceUtils.js';

function resource(extra = {}) {
  return { ...extra, disposed: 0, dispose() { this.disposed++; } };
}

function makeTree(nodes) {
  return {
    traverse(callback) {
      for (const node of nodes) callback(node);
    },
  };
}

test('disposeObjectResources libera recursos compartilhados dentro da árvore uma única vez', () => {
  const texture = resource({ isTexture: true });
  const geometry = resource();
  const material = resource({ map: texture });
  const result = disposeObjectResources(makeTree([
    { geometry, material },
    { geometry, material },
  ]));

  assert.deepEqual(result, { geometries: 1, materials: 1, textures: 1 });
  assert.equal(geometry.disposed, 1);
  assert.equal(material.disposed, 1);
  assert.equal(texture.disposed, 1);
});

test('disposeObjectResources aceita materiais em array e nós sem recursos', () => {
  const first = resource();
  const second = resource();
  const geometry = resource();
  const result = disposeObjectResources(makeTree([
    { geometry, material: [first, second] },
    {},
  ]));

  assert.deepEqual(result, { geometries: 1, materials: 2, textures: 0 });
  assert.equal(first.disposed, 1);
  assert.equal(second.disposed, 1);
  assert.equal(geometry.disposed, 1);
});

test('as fusões liberam geometria temporária somente depois de gerar o resultado', async () => {
  const staticBatch = await readFile(new URL('../js/staticBatch.js', import.meta.url), 'utf8');
  const characterBatch = await readFile(new URL('../js/characterBatch.js', import.meta.url), 'utf8');
  assert.match(staticBatch, /geometry\.dispose\(\)/);
  assert.match(staticBatch, /geometries\.forEach\(\(geometry\) => geometry\.dispose\(\)\)/);
  assert.match(characterBatch, /for \(const geometry of temporary\) geometry\.dispose\(\)/);
  assert.match(characterBatch, /if \(outputGeometry && !outputAttached\) outputGeometry\.dispose\(\)/);
});

test('recursos exclusivos de pedestres e da tela inicial são liberados após a substituição/saída', async () => {
  const city = await readFile(new URL('../js/city.js', import.meta.url), 'utf8');
  const startScreen = await readFile(new URL('../js/startScreen.js', import.meta.url), 'utf8');
  const pizza = await readFile(new URL('../js/pizza.js', import.meta.url), 'utf8');
  assert.match(city, /disposeObjectResources\(walker\.g\)/);
  assert.match(startScreen, /renderer\.forceContextLoss\(\)/);
  assert.match(startScreen, /disposeObjectResources\(scene\)/);
  assert.match(pizza, /copy\.userData\.pizzaCycleOwned = true/);
});
