import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map();

function load(name) {
  if (!cache.has(name)) {
    const url = new URL(`../assets/models/plants/${name}.glb`, import.meta.url).href;
    cache.set(name, loader.loadAsync(url));
  }
  return cache.get(name);
}

// A base do vaso fica em (x, y, z); o modelo nunca passa de "height" nem de "width".
export function addPlant(parent, name, [x, y, z], height, width) {
  const holder = new THREE.Group();
  holder.name = `Planta: ${name}`;
  holder.position.set(x, y, z);
  holder.userData.plant = { name, height, width };
  parent.add(holder);
  load(name).then((gltf) => {
    const model = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = Math.min(height / size.y, width / Math.max(size.x, size.z));
    model.scale.multiplyScalar(scale);
    model.position.multiplyScalar(scale);
    model.position.x -= center.x * scale;
    model.position.y -= box.min.y * scale;
    model.position.z -= center.z * scale;
    model.traverse((part) => {
      if (part.isMesh) { part.castShadow = true; part.receiveShadow = true; }
    });
    holder.add(model);
  }).catch((error) => console.warn(`Planta ${name} não carregou.`, error));
  return holder;
}
