import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cityPath = path.join(root, 'js', 'city.js');
const texturePath = path.join(root, 'assets', 'textures', 'asphalt-road.webp');

test('rua usa a textura WebP pronta em vez de gerar dois mapas procedurais', async () => {
  const source = await readFile(cityPath, 'utf8');
  assert.match(source, /assets\/textures\/asphalt-road\.webp/);
  assert.match(source, /new THREE\.TextureLoader\(\)\.load/);
  assert.match(source, /asphaltTex\.colorSpace = THREE\.SRGBColorSpace/);
  assert.match(source, /asphaltTex\.wrapS = asphaltTex\.wrapT = THREE\.RepeatWrapping/);
  assert.match(source, /asphaltTex\.repeat\.set\(46, 2\.07\)/);
  assert.match(source, /new THREE\.MeshStandardMaterial\(\{ map: asphaltTex, roughness: 0\.94 \}\)/);
  assert.doesNotMatch(source, /function makeAsphaltTextures\(/);
  assert.doesNotMatch(source, /bumpMap: asphaltTex/);
});

test('textura do asfalto existe em WebP e está abaixo de 250 KB', async () => {
  const data = await readFile(texturePath);
  const info = await stat(texturePath);
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  assert.ok(info.size < 250 * 1024, `arquivo tem ${(info.size / 1024).toFixed(1)} KB`);
});


test('asfalto não cria placas retangulares escuras sobre a textura', async () => {
  const source = await readFile(cityPath, 'utf8');
  assert.doesNotMatch(source, /const patch = new THREE\.MeshStandardMaterial\(\{ color: 0x2b3236/);
  assert.doesNotMatch(source, /makeBox\(scene, \[w, 0\.008, d\], \[x, 0\.008, z\], patch\)/);
  assert.match(source, /Bueiros permanecem como detalhes 3D/);
});
