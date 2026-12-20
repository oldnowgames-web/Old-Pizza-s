/**
 * Libera os recursos exclusivos de uma árvore Three.js que será descartada.
 *
 * IMPORTANTE: use apenas quando geometrias, materiais e texturas do objeto não
 * forem compartilhados com objetos fora da árvore. Recursos repetidos dentro
 * da própria árvore são descartados uma única vez.
 */
const MATERIAL_TEXTURE_KEYS = [
  'map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap',
  'envMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap',
  'specularMap', 'gradientMap', 'matcap', 'clearcoatMap',
  'clearcoatNormalMap', 'clearcoatRoughnessMap', 'transmissionMap',
  'thicknessMap', 'iridescenceMap', 'iridescenceThicknessMap',
];

export function disposeObjectResources(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  root?.traverse?.((node) => {
    if (node.geometry?.dispose) geometries.add(node.geometry);
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of list) {
      if (!material?.dispose) continue;
      materials.add(material);
      for (const key of MATERIAL_TEXTURE_KEYS) {
        const texture = material[key];
        if (texture?.isTexture && texture.dispose) textures.add(texture);
      }
    }
  });

  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();

  return {
    geometries: geometries.size,
    materials: materials.size,
    textures: textures.size,
  };
}
