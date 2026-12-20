// Junta peças estáticas (que usam o mesmo material) em poucas malhas grandes. O resultado na tela é
// idêntico, mas cada malha vira uma chamada de desenho só: prédios com dezenas de peças passam a
// custar quase nada para o processador. As peças são agrupadas por região para que o corte pelo
// campo de visão continue funcionando.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ATTRS = ['position', 'normal', 'uv'];

function worldSlices(mesh) {
  let geometry = mesh.geometry;
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  geometry = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  try {
    geometry.applyMatrix4(mesh.matrixWorld);
    const total = geometry.attributes.position.count;
    const groups = Array.isArray(mesh.material) && geometry.groups.length
      ? geometry.groups
      : [{ start: 0, count: total, materialIndex: 0 }];
    return groups.map((group) => {
      const slice = new THREE.BufferGeometry();
      for (const name of ATTRS) {
        const attr = geometry.attributes[name];
        const size = name === 'uv' ? 2 : 3;
        const array = new Float32Array(group.count * size);
        if (attr) array.set(attr.array.subarray(group.start * size, (group.start + group.count) * size));
        slice.setAttribute(name, new THREE.BufferAttribute(array, size));
      }
      return { material: materials[group.materialIndex] ?? materials[0], geometry: slice };
    });
  } finally {
    // Esta cópia intermediária só serve para transformar os vértices em
    // coordenadas mundiais. As geometrias finais são as slices retornadas.
    geometry.dispose();
  }
}

const materialKey = (m) => [
  m.type, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.metalness, m.roughness, m.opacity,
  m.side, m.flatShading, m.map?.uuid, m.emissiveMap?.uuid, m.normalMap?.uuid, m.alphaTest, m.vertexColors, m.toneMapped, m.fog,
].join('|');

/**
 * Funde as peças estáticas de um ou mais grupos.
 * @param {THREE.Object3D | THREE.Object3D[]} input
 * @param {{ chunk?: number, dedupe?: boolean, container?: THREE.Object3D }} options
 *   dedupe: materiais com os mesmos parâmetros passam a ser um só (permite fundir peças de objetos diferentes)
 * @returns {{ before: number, after: number }} meshes antes e depois
 */
export function batchStatic(input, { chunk = 24, dedupe = false, container = null } = {}) {
  const roots = Array.isArray(input) ? input : [input];
  const target = container || roots[0];
  roots.forEach((root) => root.updateMatrixWorld(true));
  const canonical = new Map();
  const unify = (material) => {
    if (!dedupe) return material;
    const key = materialKey(material);
    if (!canonical.has(key)) canonical.set(key, material);
    return canonical.get(key);
  };
  const buckets = new Map();
  const doomed = [];
  const position = new THREE.Vector3();
  const visit = (node) => {
    if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh || node.userData.keepSeparate) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    if (materials.some((m) => !m || m.transparent || m.visible === false || m.side === THREE.DoubleSide && m.alphaTest > 0)) return;
    if (!node.geometry?.attributes?.position) return;
    // Peça escondida (ou dentro de algo escondido) pode ser ligada depois: fica de fora.
    for (let p = node; p; p = p.parent) if (p.visible === false) return;
    node.getWorldPosition(position);
    const cell = `${Math.floor(position.x / chunk)}:${Math.floor(position.z / chunk)}`;
    for (const { material, geometry } of worldSlices(node)) {
      const unified = unify(material);
      const key = `${unified.uuid}|${cell}|${node.castShadow ? 1 : 0}${node.receiveShadow ? 1 : 0}`;
      if (!buckets.has(key)) buckets.set(key, { material: unified, geometries: [], cast: node.castShadow, receive: node.receiveShadow });
      buckets.get(key).geometries.push(geometry);
    }
    doomed.push(node);
  };
  roots.forEach((root) => root.traverse(visit));
  let after = 0;
  for (const { material, geometries, cast, receive } of buckets.values()) {
    let merged = null;
    let attached = false;
    try {
      merged = mergeGeometries(geometries, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      mesh.matrixAutoUpdate = false;
      target.add(mesh);
      attached = true;
      after++;
    } finally {
      // mergeGeometries cria uma nova geometria; as slices já cumpriram seu
      // papel e não devem permanecer alocadas após a fusão.
      geometries.forEach((geometry) => geometry.dispose());
      if (merged && !attached) merged.dispose();
    }
  }
  for (const node of doomed) node.removeFromParent();
  return { before: doomed.length, after };
}

/** Peças decorativas fixas (nunca se mexem, ninguém interage com elas): fundidas entre si. */
export const STATIC_DECOR_NAMES = new Set([
  'Luminária pendente', 'Poste com lanterna', 'Arandela', 'Floreira', 'Refletor do letreiro', 'Viga do teto',
  'Cadeira do salão (fixa)', 'Cadeira externa (fixa)', 'Mesa do salão (fixa)', 'Mesa externa (fixa)',
]);

export function batchDecor(scene, names = STATIC_DECOR_NAMES) {
  const roots = [];
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    if (!names.has(node.name) || !node.parent) return;
    for (let p = node.parent; p; p = p.parent) if (names.has(p.name)) return; // já coberto pelo pai
    roots.push(node);
  });
  if (!roots.length) return { before: 0, after: 0 };
  const container = new THREE.Group();
  container.name = 'Decoração fundida';
  scene.add(container);
  return batchStatic(roots, { dedupe: true, container, chunk: 12 });
}
