import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map();

// size = [largura, altura, profundidade] em metros, antes da rotação.
// Informe só uma medida para manter as proporções do modelo.
export function addProp(parent, name, position, rotationY, size) {
  const holder = new THREE.Group();
  holder.name = `Cidade: ${name}`;
  holder.position.set(...position);
  holder.rotation.y = rotationY;
  holder.userData.prop = name;
  parent.add(holder);
  if (!cache.has(name)) {
    cache.set(name, loader.loadAsync(new URL(`../assets/models/city/${name}.glb`, import.meta.url).href));
  }
  cache.get(name).then((gltf) => {
    const model = gltf.scene.clone(true);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const own = box.getSize(new THREE.Vector3()).toArray();
    const center = box.getCenter(new THREE.Vector3());
    const uniform = Math.min(...size.map((value, i) => (value ? value / own[i] : Infinity)));
    const scale = size.every(Boolean) ? size.map((value, i) => value / own[i]) : [uniform, uniform, uniform];
    const fitted = new THREE.Group();
    model.position.x -= center.x;
    model.position.y -= box.min.y;
    model.position.z -= center.z;
    fitted.add(model);
    fitted.scale.set(...scale);
    holder.add(fitted);
  }).catch((error) => console.warn(`Modelo ${name} não carregou.`, error));
  return holder;
}
