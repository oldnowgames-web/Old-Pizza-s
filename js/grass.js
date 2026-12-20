import * as THREE from 'three';

const TILE_METERS = 3; // tamanho de cada repetição da textura no chão

export function makeGrassMaterial(width, depth) {
  const map = new THREE.TextureLoader().load(new URL('../assets/textures/grass.png', import.meta.url).href);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(width / TILE_METERS, depth / TILE_METERS);
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 1 });
}
