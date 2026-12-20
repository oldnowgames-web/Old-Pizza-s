import test from 'node:test';
import assert from 'node:assert/strict';
import { ToppingSpatialGrid } from '../js/toppingSpatialGrid.js';

const CELL = .041 * 1.45;

test('grade encontra uma cobertura próxima mesmo atravessando a borda entre células', () => {
  const grid = new ToppingSpatialGrid(CELL);
  grid.insert({ type: 'pepperoni', x: .059, z: .01 });
  assert.equal(grid.hasNearby('pepperoni', .061, .01, .05945), true);
});

test('grade verifica somente o mesmo tipo de ingrediente', () => {
  const grid = new ToppingSpatialGrid(CELL);
  grid.insert({ type: 'pepperoni', x: 0, z: 0 });
  assert.equal(grid.hasNearby('olive', .001, .001, .04), false);
  assert.equal(grid.hasNearby('pepperoni', .001, .001, .04), true);
});

test('limite de distância mantém a regra estrita menor que o mínimo', () => {
  const grid = new ToppingSpatialGrid(CELL);
  grid.insert({ type: 'mushroom', x: 0, z: 0 });
  assert.equal(grid.hasNearby('mushroom', .06, 0, .06), false);
  assert.equal(grid.hasNearby('mushroom', .059, 0, .06), true);
});

test('remoção atualiza a grade e permite recolocar a cobertura', () => {
  const grid = new ToppingSpatialGrid(CELL);
  const spot = { type: 'bacon', x: -.03, z: .02 };
  grid.insert(spot);
  assert.equal(grid.size, 1);
  assert.equal(grid.hasNearby('bacon', -.031, .02, .05), true);
  assert.equal(grid.remove(spot), true);
  assert.equal(grid.size, 0);
  assert.equal(grid.hasNearby('bacon', -.031, .02, .05), false);
  assert.equal(grid.remove(spot), false);
});

test('clear remove todas as células e reseta a contagem', () => {
  const grid = new ToppingSpatialGrid(CELL);
  grid.insert({ type: 'olive', x: -.1, z: -.1 });
  grid.insert({ type: 'olive', x: .1, z: .1 });
  grid.clear();
  assert.equal(grid.size, 0);
  assert.equal(grid.cells.size, 0);
  assert.equal(grid.hasNearby('olive', .1, .1, .05), false);
});

test('resultado da grade corresponde à busca linear original em posições variadas', () => {
  const grid = new ToppingSpatialGrid(CELL);
  const spots = [];
  let seed = 123456789;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const types = ['pepperoni', 'calabresa', 'mushroom', 'olive', 'pepper', 'bacon'];
  const minimumByType = {
    pepperoni: .041 * 1.45,
    calabresa: .041 * 1.45,
    mushroom: .036 * 1.45,
    olive: .028 * 1.45,
    pepper: .037 * 1.45,
    bacon: .039 * 1.45,
  };

  for (let i = 0; i < 650; i++) {
    const spot = {
      type: types[Math.floor(random() * types.length)],
      x: (random() - .5) * .48,
      z: (random() - .5) * .48,
    };
    spots.push(spot);
    grid.insert(spot);
  }

  for (let i = 0; i < 1200; i++) {
    const type = types[Math.floor(random() * types.length)];
    const x = (random() - .5) * .56;
    const z = (random() - .5) * .56;
    const minimum = minimumByType[type];
    const originalResult = spots.some((spot) => spot.type === type
      && Math.hypot(spot.x - x, spot.z - z) < minimum);
    assert.equal(grid.hasNearby(type, x, z, minimum), originalResult, `consulta ${i}`);
  }
});

test('tamanho de célula inválido é rejeitado', () => {
  assert.throws(() => new ToppingSpatialGrid(0), RangeError);
  assert.throws(() => new ToppingSpatialGrid(Number.NaN), RangeError);
});
