import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTION, SECTION_X, STOPS, cookPath, distanceTo, pointAt } from '../js/teamBench.js';
import { isFree } from '../js/crewSpots.js';

// Móveis da cozinha, medidos no jogo: [minX, maxX, minZ, maxZ]
const furniture = [
  [-3.45, -.95, -2.17, -.82], [1.23, 3.48, -3.88, -2.13], [3.52, 4.58, -2.68, -1.68], [-4.9, -3.7, -2.97, -2.13],
  [-.1, .5, -3.8, -3.2], [-1.77, 1.77, -1.04, .54], [-2.3, 2.12, 3.56, 4.44],
  ...SECTION_X.map((x) => [x - SECTION.width / 2, x + SECTION.width / 2, SECTION.z - SECTION.depth / 2, SECTION.z + SECTION.depth / 2]),
].map(([minX, maxX, minZ, maxZ]) => ({ minX, maxX, minZ, maxZ, minY: 0 }));

test('os caminhos dos pizzaiolos não atravessam móveis', () => {
  SECTION_X.forEach((_, index) => {
    const path = cookPath(index);
    const end = distanceTo(path, STOPS.counter);
    for (let d = 0; d <= end; d += .05) {
      const { x, z } = pointAt(path, d);
      // tolerância: o balcão e o forno são pontos de encosto
      assert.ok(isFree(x, z, furniture), `trecho ${index} bloqueado em ${x.toFixed(2)}, ${z.toFixed(2)}`);
    }
  });
});
test('os trechos da bancada não se sobrepõem', () => {
  for (let i = 1; i < SECTION_X.length; i++) assert.ok(SECTION_X[i] - SECTION_X[i - 1] >= SECTION.width - 1e-9);
});
