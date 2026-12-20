// Funde as peças de um personagem com esqueleto (roupa, pele, cabelo, olhos...) em uma única malha.
// Cada peça tinha uma cor própria e, portanto, uma chamada de desenho própria (5 a 13 por pessoa).
// A cor passa a ficar nos vértices, com o mesmo brilho/rugosidade: o visual é o mesmo e o custo cai
// para 1 chamada por esqueleto, em todas as cópias do modelo (pedestres, clientes e lojas).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP = ['position', 'normal', 'skinIndex', 'skinWeight'];
const same = (a, b, eps = 1e-5) => a.every((v, i) => Math.abs(v - b[i]) < eps);

export function mergeCharacterMeshes(root) {
  const groups = new Map();
  root.traverse((node) => {
    if (!node.isSkinnedMesh || Array.isArray(node.material) || !node.geometry?.attributes?.skinIndex) return;
    const m = node.material;
    if (m.map || m.emissiveMap || m.normalMap || m.transparent || m.alphaTest > 0 || m.vertexColors) return; // só cores lisas
    const key = [node.skeleton.uuid, node.parent?.uuid, m.roughness.toFixed(2), m.metalness.toFixed(2), m.side, m.emissive.getHex()].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(node);
  });

  let merged = 0;
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const first = members[0];
    const transformOk = members.every((n) => same(n.position.toArray(), first.position.toArray())
      && same(n.quaternion.toArray(), first.quaternion.toArray()) && same(n.scale.toArray(), first.scale.toArray())
      && same(n.bindMatrix.elements, first.bindMatrix.elements));
    if (!transformOk) continue;

    const temporary = new Set();
    let outputGeometry = null;
    let outputAttached = false;
    try {
      const geometries = members.map((n) => {
        const g = n.geometry.clone();
        temporary.add(g);
        for (const name of Object.keys(g.attributes)) if (!KEEP.includes(name)) g.deleteAttribute(name);
        g.clearGroups();
        const count = g.attributes.position.count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          colors[i * 3] = n.material.color.r;
          colors[i * 3 + 1] = n.material.color.g;
          colors[i * 3 + 2] = n.material.color.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return g;
      });
      const allIndexed = geometries.every((g) => g.index);
      const prepared = allIndexed ? geometries : geometries.map((g) => {
        if (!g.index) return g;
        const nonIndexed = g.toNonIndexed();
        temporary.add(nonIndexed);
        return nonIndexed;
      });
      outputGeometry = mergeGeometries(prepared, false);
      if (!outputGeometry) continue;

      const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: first.material.roughness,
        metalness: first.material.metalness,
        side: first.material.side,
      });
      const mesh = new THREE.SkinnedMesh(outputGeometry, material);
      mesh.name = first.name;
      mesh.position.copy(first.position); mesh.quaternion.copy(first.quaternion); mesh.scale.copy(first.scale);
      mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow;
      mesh.frustumCulled = first.frustumCulled;
      first.parent.add(mesh);
      mesh.bind(first.skeleton, first.bindMatrix);
      outputAttached = true;
      for (const n of members) n.parent.remove(n);
      merged += members.length - 1;
    } finally {
      // Tanto os clones preparados quanto eventuais versões não indexadas são
      // temporários. A malha final usa um buffer independente.
      for (const geometry of temporary) geometry.dispose();
      if (outputGeometry && !outputAttached) outputGeometry.dispose();
    }
  }
  return merged; // quantas peças deixaram de existir
}
