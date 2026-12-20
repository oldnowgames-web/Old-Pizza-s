import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cityFile = fs.readFileSync(path.join(root, 'js/city.js'), 'utf8');
const neighborhoodFile = fs.readFileSync(path.join(root, 'js/neighborhood.js'), 'utf8');
const managerFile = fs.readFileSync(path.join(root, 'js/buildingModules.js'), 'utf8');

function readGlbJson(file) {
  const buffer = fs.readFileSync(file);
  assert.equal(buffer.toString('ascii', 0, 4), 'glTF', `${path.basename(file)} deve ser GLB válido`);
  assert.equal(buffer.readUInt32LE(4), 2, 'GLB deve usar glTF 2.0');
  const totalLength = buffer.readUInt32LE(8);
  assert.equal(totalLength, buffer.length, 'comprimento declarado do GLB deve corresponder ao arquivo');
  const jsonLength = buffer.readUInt32LE(12);
  const jsonType = buffer.readUInt32LE(16);
  assert.equal(jsonType, 0x4e4f534a, 'primeiro chunk deve ser JSON');
  return JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength).replace(/\0+$/, '').trim());
}

test('módulos superiores do hotel e das lojas existem como GLB 2.0 compactos', () => {
  const assets = [
    'building-upper-hotel.glb',
    'building-upper-store-2f.glb',
    'building-upper-store-3f.glb',
  ];
  for (const asset of assets) {
    const file = path.join(root, 'assets/models/city', asset);
    assert.ok(fs.existsSync(file), `${asset} deve estar no projeto`);
    assert.ok(fs.statSync(file).size < 120 * 1024, `${asset} deve permanecer leve`);
    const json = readGlbJson(file);
    assert.ok(json.meshes?.length, `${asset} deve conter malhas`);
    const primitives = json.meshes.flatMap((mesh) => mesh.primitives ?? []);
    assert.equal(primitives.length, 1, `${asset} deve ser exportado como uma única primitiva para reduzir draw calls`);
    assert.ok(primitives[0].attributes?.COLOR_0 !== undefined, `${asset} deve preservar as cores originais por vértice`);
    assert.ok(primitives[0].attributes?.NORMAL !== undefined, `${asset} deve incluir normais para iluminação correta no Three.js`);
    for (const accessor of json.accessors ?? []) {
      for (const bound of [accessor.min, accessor.max]) {
        if (bound) assert.ok(bound.every(Number.isFinite), `${asset} não pode conter limites NaN/Infinity`);
      }
    }
  }
});

test('hotel usa o módulo superior do Kenney Skyscraper sobre o térreo comercial', () => {
  assert.match(cityFile, /createBuildingModuleManager\(scene\)/);
  assert.match(cityFile, /building-upper-hotel\.glb/);
  assert.match(cityFile, /const wallHeight = isHotel \|\| useUpperStoreModule[\s\S]{0,100}\? \(width - 0\.3\) \/ 2/);
  assert.match(cityFile, /upperBuildingModules\.load\(\)/);
});

test('lojas da fileira principal do outro lado da rua usam módulos de dois e três andares', () => {
  assert.match(cityFile, /!extra && rowIndex === 0 && row\.shops && !isHotel/);
  assert.match(cityFile, /building-upper-store-2f\.glb/);
  assert.match(cityFile, /building-upper-store-3f\.glb/);
  assert.match(cityFile, /currentShopIndex % 2/);
});

test('construções do bairro interno permanecem sem substituição por estes módulos', () => {
  assert.doesNotMatch(neighborhoodFile, /building-upper-store/);
  assert.doesNotMatch(neighborhoodFile, /upperBuildingModules/);
});

test('módulos compartilham geometrias e materiais por InstancedMesh', () => {
  assert.match(managerFile, /new THREE\.InstancedMesh\(source\.geometry, source\.material, instances\.length\)/);
  assert.match(managerFile, /THREE\.StaticDrawUsage/);
  assert.match(managerFile, /source\.matrixWorld/);
  assert.match(managerFile, /computeBoundingSphere\(\)/);
});

test('licença e informações dos recortes acompanham os modelos', () => {
  const readme = fs.readFileSync(path.join(root, 'assets/models/city/README_BUILDING_MODULES.md'), 'utf8');
  assert.match(readme, /Kenney/);
  assert.match(readme, /InstancedMesh/);
  assert.match(readme, /parte térrea foi removida/);
});
