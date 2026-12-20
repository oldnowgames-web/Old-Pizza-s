import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Carrega módulos arquitetônicos estáticos e cria uma InstancedMesh por peça
 * do GLB. Assim cada loja compartilha a mesma geometria/material, evitando uma
 * cópia completa do modelo e chamadas de desenho por prédio.
 */
export function createBuildingModuleManager(scene) {
  const loader = new GLTFLoader();
  const placements = new Map();
  let loadPromise = null;

  const add = (asset, position, rotationY, scale) => {
    if (loadPromise) throw new Error('Não é possível adicionar prédios depois do início do carregamento.');
    if (!placements.has(asset)) placements.set(asset, []);
    placements.get(asset).push({
      position: new THREE.Vector3(...position),
      quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY),
      scale: new THREE.Vector3(...scale),
    });
  };

  const loadAsset = async ([asset, instances]) => {
    const url = new URL(`../assets/models/city/${asset}`, import.meta.url).href;
    const gltf = await loader.loadAsync(url);
    gltf.scene.updateMatrixWorld(true);
    const sourceMeshes = [];
    gltf.scene.traverse((node) => {
      if (node.isMesh && node.geometry?.attributes?.position && node.material) sourceMeshes.push(node);
    });

    for (let meshIndex = 0; meshIndex < sourceMeshes.length; meshIndex++) {
      const source = sourceMeshes[meshIndex];
      const instanced = new THREE.InstancedMesh(source.geometry, source.material, instances.length);
      instanced.name = `Módulo arquitetônico: ${asset}:${meshIndex}`;
      instanced.castShadow = false;
      instanced.receiveShadow = false;
      instanced.frustumCulled = true;
      instanced.instanceMatrix.setUsage(THREE.StaticDrawUsage);

      for (let i = 0; i < instances.length; i++) {
        const placement = instances[i];
        const rootMatrix = new THREE.Matrix4().compose(
          placement.position,
          placement.quaternion,
          placement.scale,
        );
        // Mantém transformações internas do GLB e aplica escala/rotação/posição
        // do prédio no mundo, sem criar clones de Object3D por instância.
        rootMatrix.multiply(source.matrixWorld);
        instanced.setMatrixAt(i, rootMatrix);
      }

      instanced.instanceMatrix.needsUpdate = true;
      instanced.computeBoundingBox();
      instanced.computeBoundingSphere();
      scene.add(instanced);
    }
  };

  const load = () => {
    if (loadPromise) return loadPromise;
    loadPromise = Promise.all([...placements.entries()].map(loadAsset)).catch((error) => {
      console.warn('Não foi possível carregar os módulos superiores dos prédios:', error);
      return false;
    });
    return loadPromise;
  };

  return { add, load, get queuedInstances() { return [...placements.values()].reduce((n, list) => n + list.length, 0); } };
}
