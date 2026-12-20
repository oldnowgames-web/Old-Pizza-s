import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'js/shopDetails.js'), 'utf8');

test('barbearia mantém a cadeira vazia e somente o barbeiro na estação', () => {
  const barberShop = source.split("'BARBEARIA'(c) {")[1]?.split("'SORVETERIA'(c) {")[0] || '';
  assert.ok(barberShop, 'bloco da barbearia deve existir');
  assert.doesNotMatch(barberShop, /person\(P,\s*chairX/);
  assert.doesNotMatch(barberShop, /seated:\s*true/);
  assert.match(barberShop, /person\(P,\s*cx\s*\+\s*0\.70/);
  assert.match(barberShop, /modelKey:\s*'man-casual',\s*h:\s*1\.68,\s*ry:\s*-1\.05/);
  // Outras lojas ainda podem usar personagens sentados, se houver animações compatíveis.
  assert.match(source, /const sittingAssets = usable\.filter\(\(asset\) => bodyOf\(asset\.animations, \/sit\/i\)\)/);
});

test('capa da barbearia é pano trapezoidal anexado ao cliente, não um cone volumoso', () => {
  assert.match(source, /const barberCapeGeometry = \(\(\) =>/);
  assert.match(source, /cape\.name = 'Capa de barbeiro do cliente'/);
  assert.doesNotMatch(source, /M\.cone\(cape,\s*0\.34,\s*0\.9/);
});

test('barbearia possui uma estação de corte alinhada ao espelho', () => {
  assert.match(source, /const chairX = cx - 0\.28/);
  assert.match(source, /const mirrorY = yf \+ 1\.03/);
  assert.match(source, /Cadeira única de barbeiro/);
  assert.doesNotMatch(source, /\[cx - 0\.5, cx \+ 0\.35\]\.forEach/);
});
