import test from 'node:test';
import assert from 'node:assert/strict';
import { getSkyBlend, SKY_PRELOAD_MINUTES, SKY_TRANSITION_MINUTES } from '../js/skyTimeline.js';

test('cinco estados do céu seguem a ordem amanhecer, dia, pôr do sol quente, crepúsculo e noite', () => {
  assert.equal(getSkyBlend(480).from, 'dawn');
  assert.equal(getSkyBlend(540).from, 'day');
  assert.equal(getSkyBlend(1000).from, 'sunsetWarm');
  assert.equal(getSkyBlend(1080).from, 'sunsetPink');
  assert.equal(getSkyBlend(1150).from, 'night');
});

test('as transições duram 30 minutos de jogo e têm interpolação contínua', () => {
  assert.equal(SKY_TRANSITION_MINUTES, 30);
  assert.equal(getSkyBlend(510).blend, 0);
  assert.equal(getSkyBlend(525).blend, 0.5);
  assert.ok(Math.abs(getSkyBlend(539).blend - (29 / 30)) < 1e-9);
  assert.equal(getSkyBlend(540).blend, 0);
  assert.equal(getSkyBlend(985).blend, 0.5);
  assert.equal(getSkyBlend(1065).blend, 0.5);
  assert.equal(getSkyBlend(1135).blend, 0.5);
});

test('o panorama seguinte só é pré-carregado três minutos antes da transição', () => {
  assert.equal(SKY_PRELOAD_MINUTES, 3);
  assert.equal(getSkyBlend(506).preload, false);
  assert.equal(getSkyBlend(507).preload, true);
  assert.equal(getSkyBlend(966).preload, false);
  assert.equal(getSkyBlend(967).preload, true);
});

test('o céu noturno permanece único depois que a transição termina', () => {
  const state = getSkyBlend(1200);
  assert.equal(state.from, 'night');
  assert.equal(state.to, 'night');
  assert.equal(state.preload, false);
  assert.equal(state.blend, 0);
});

test('minutos inválidos usam o horário inicial e valores são limitados ao dia', () => {
  assert.equal(getSkyBlend(Number.NaN).from, 'dawn');
  assert.equal(getSkyBlend(-50).from, 'dawn');
  assert.equal(getSkyBlend(2000).from, 'night');
});

test('cinco arquivos WebP panorâmicos existem e permanecem compactos', async () => {
  const { stat } = await import('node:fs/promises');
  const { resolve } = await import('node:path');
  const root = resolve('assets/skies');
  const files = [
    'sky_dawn_pastel.webp',
    'sky_day_cumulus.webp',
    'sky_sunset_warm.webp',
    'sky_sunset_pink.webp',
    'sky_night_moon.webp',
  ];
  const sizes = await Promise.all(files.map(async (file) => (await stat(resolve(root, file))).size));
  assert.equal(sizes.length, 5);
  assert.ok(sizes.every((size) => size > 0 && size < 250 * 1024));
});

test('licença CC0 e notas dos panoramas acompanham os assets', async () => {
  const { readFile } = await import('node:fs/promises');
  const license = await readFile('assets/skies/LICENSE-Soft-Skies-CC0.txt', 'utf8');
  const readme = await readFile('assets/skies/README.txt', 'utf8');
  assert.match(license, /CC0 1\.0 Universal/);
  assert.match(readme, /Sheetwise Studio/);
  assert.match(readme, /2048x1024/);
});
