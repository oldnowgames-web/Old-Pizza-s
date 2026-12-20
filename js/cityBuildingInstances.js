import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Carrega edifícios estáticos completos uma vez por arquivo e compartilha
 * geometrias/materiais entre cópias por meio de InstancedMesh.
 */
export function createCityBuildingInstances(scene) {
  const loader = new GLTFLoader();
  const placements = new Map();
  let loadPromise = null;

  function add(asset, position, rotationY, size) {
    if (loadPromise) throw new Error('Os prédios estáticos já começaram a carregar.');
    if (!placements.has(asset)) placements.set(asset, []);
    placements.get(asset).push({
      position: new THREE.Vector3(...position),
      rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY),
      size: new THREE.Vector3(...size),
    });
  }

  async function loadAsset(asset, instances) {
    const url = new URL(`../assets/models/city/${asset}.glb`, import.meta.url).href;
    const gltf = await loader.loadAsync(url);
    gltf.scene.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(gltf.scene);
    const sourceSize = bounds.getSize(new THREE.Vector3());
    const sourceCenter = bounds.getCenter(new THREE.Vector3());
    if (sourceSize.x <= 0 || sourceSize.y <= 0 || sourceSize.z <= 0) {
      throw new Error(`O modelo ${asset} possui dimensões inválidas.`);
    }

    const sourceMeshes = [];
    gltf.scene.traverse((node) => {
      if (node.isMesh && node.geometry?.attributes?.position && node.material) sourceMeshes.push(node);
    });

    for (let meshIndex = 0; meshIndex < sourceMeshes.length; meshIndex++) {
      const source = sourceMeshes[meshIndex];
      const instanced = new THREE.InstancedMesh(source.geometry, source.material, instances.length);
      instanced.name = `Prédio adicional: ${asset}:${meshIndex}`;
      instanced.castShadow = false;
      instanced.receiveShadow = false;
      instanced.frustumCulled = true;
      instanced.instanceMatrix.setUsage(THREE.StaticDrawUsage);

      for (let i = 0; i < instances.length; i++) {
        const placement = instances[i];
        const scale = new THREE.Vector3(
          placement.size.x / sourceSize.x,
          placement.size.y / sourceSize.y,
          placement.size.z / sourceSize.z,
        );
        const placementMatrix = new THREE.Matrix4().compose(
          placement.position,
          placement.rotation,
          scale,
        );
        const normalizeMatrix = new THREE.Matrix4().makeTranslation(
          -sourceCenter.x,
          -bounds.min.y,
          -sourceCenter.z,
        );
        placementMatrix.multiply(normalizeMatrix).multiply(source.matrixWorld);
        instanced.setMatrixAt(i, placementMatrix);
      }

      instanced.instanceMatrix.needsUpdate = true;
      instanced.computeBoundingBox();
      instanced.computeBoundingSphere();
      scene.add(instanced);
    }
  }

  function load() {
    if (loadPromise) return loadPromise;
    loadPromise = Promise.all(
      [...placements.entries()].map(([asset, instances]) => loadAsset(asset, instances)),
    ).catch((error) => {
      console.warn('Não foi possível carregar os prédios adicionais da cidade:', error);
      return false;
    });
    return loadPromise;
  }

  return {
    add,
    load,
    get queuedInstances() {
      let count = 0;
      for (const instances of placements.values()) count += instances.length;
      return count;
    },
  };
}
