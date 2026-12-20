import * as THREE from 'three';
import { getSkyBlend } from './skyTimeline.js';

// Mantidos para os sistemas de horizonte e iluminação da cidade.
export const SUN = { u: 1 / 6, elevation: 17 };
export const MOON = { u: 0.705, elevation: 34 };
export const FOG_COLOR = 0xa6837a;

const TAU = Math.PI * 2;
const SKY_FILES = Object.freeze({
  dawn: 'sky_dawn_pastel.webp',
  day: 'sky_day_cumulus.webp',
  sunsetWarm: 'sky_sunset_warm.webp',
  sunsetPink: 'sky_sunset_pink.webp',
  night: 'sky_night_moon.webp',
});

// O sol/lua embutido em cada panorama é alinhado com as direções usadas pelo
// horizonte da cidade. O céu diurno não tem disco solar destacado; ele usa o
// sprite dinâmico controlado por dayCycle.js.
const SKY_ANCHOR_U = Object.freeze({
  dawn: 0.073,
  day: null,
  sunsetWarm: 0.696,
  sunsetPink: 0.820,
  night: 0.464,
});

function getSkyRotation(name) {
  const anchor = SKY_ANCHOR_U[name];
  if (anchor == null) return 0;
  const target = name === 'night' ? MOON.u : SUN.u;
  return (target - anchor) * TAU;
}

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Direção unitária no mesmo referencial da SphereGeometry do Three.js.
export function skyDirection(u, elevationDeg) {
  const phi = u * TAU;
  const el = elevationDeg * Math.PI / 180;
  return new THREE.Vector3(
    -Math.cos(phi) * Math.cos(el),
    Math.sin(el),
    Math.sin(phi) * Math.cos(el),
  );
}

function createPanoramaMesh(geometry, renderOrder) {
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
    transparent: true,
    opacity: 1,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.visible = false;
  mesh.userData.skyName = null;
  return mesh;
}

function loadPanorama(name) {
  const filename = SKY_FILES[name];
  if (!filename) return Promise.reject(new Error(`Panorama desconhecido: ${name}`));
  const url = new URL(`../assets/skies/${filename}`, import.meta.url).href;
  const loader = new THREE.TextureLoader();
  return new Promise((resolve, reject) => {
    loader.load(url, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
      texture.anisotropy = 2;
      texture.needsUpdate = true;
      resolve(texture);
    }, undefined, reject);
  });
}

function clearPanorama(mesh) {
  if (mesh.material.map) mesh.material.map.dispose();
  mesh.material.map = null;
  mesh.material.opacity = 1;
  mesh.visible = false;
  mesh.userData.skyName = null;
  mesh.material.needsUpdate = true;
}

function assignPanorama(mesh, name, texture) {
  mesh.material.map = texture;
  mesh.material.color.set(0xffffff);
  mesh.material.opacity = 1;
  mesh.rotation.y = getSkyRotation(name);
  mesh.userData.skyName = name;
  mesh.visible = true;
  mesh.material.needsUpdate = true;
}

export function createSky(scene) {
  const geometry = new THREE.SphereGeometry(180, 48, 32);
  let currentMesh = createPanoramaMesh(geometry, -1000);
  let incomingMesh = createPanoramaMesh(geometry, -999);
  scene.add(currentMesh, incomingMesh);

  let pairKey = '';
  let pairEnd = 0;
  let pairVersion = 0;
  let pairReady = false;
  let disposed = false;

  const rotateRoles = () => {
    const previous = currentMesh;
    currentMesh = incomingMesh;
    incomingMesh = previous;
    currentMesh.material.opacity = 1;
    currentMesh.visible = Boolean(currentMesh.material.map);
    clearPanorama(incomingMesh);
    pairKey = '';
    pairReady = false;
  };

  const preparePair = (state) => {
    const key = `${state.from}>${state.to}:${state.preload ? 'preload' : 'single'}`;
    if (key === pairKey) return;

    pairKey = key;
    pairEnd = state.end;
    pairReady = false;
    const version = ++pairVersion;

    // Reaproveita o panorama que já está no slot de transição se o relógio
    // avançou exatamente para esse estado (evita recarregar a mesma imagem).
    if (currentMesh.userData.skyName !== state.from && incomingMesh.userData.skyName === state.from) {
      const previous = currentMesh;
      currentMesh = incomingMesh;
      incomingMesh = previous;
    }

    if (currentMesh.userData.skyName !== state.from) clearPanorama(currentMesh);
    if (!state.preload || state.to === state.from) clearPanorama(incomingMesh);
    else if (incomingMesh.userData.skyName !== state.to) clearPanorama(incomingMesh);

    const currentPromise = currentMesh.userData.skyName === state.from
      ? Promise.resolve(currentMesh.material.map)
      : loadPanorama(state.from);
    const incomingPromise = !state.preload || state.to === state.from
      ? Promise.resolve(null)
      : (incomingMesh.userData.skyName === state.to
        ? Promise.resolve(incomingMesh.material.map)
        : loadPanorama(state.to));

    Promise.allSettled([currentPromise, incomingPromise]).then((results) => {
      const currentResult = results[0];
      const incomingResult = results[1];
      const currentTexture = currentResult.status === 'fulfilled' ? currentResult.value : null;
      const incomingTexture = incomingResult.status === 'fulfilled' ? incomingResult.value : null;

      if (disposed || version !== pairVersion) {
        for (const texture of [currentTexture, incomingTexture]) {
          if (texture && texture !== currentMesh.material.map && texture !== incomingMesh.material.map) texture.dispose();
        }
        return;
      }

      if (currentTexture && currentMesh.userData.skyName !== state.from) assignPanorama(currentMesh, state.from, currentTexture);
      if (incomingTexture && incomingMesh.userData.skyName !== state.to) assignPanorama(incomingMesh, state.to, incomingTexture);
      pairReady = Boolean(currentMesh.material.map);

      if (currentResult.status === 'rejected') console.warn('Não foi possível carregar o panorama atual do céu:', currentResult.reason);
      if (incomingResult.status === 'rejected') console.warn('Não foi possível pré-carregar o próximo panorama:', incomingResult.reason);
    });
  };

  return {
    setMinute(minuteOfDay) {
      const minute = Number.isFinite(Number(minuteOfDay)) ? Math.floor(Number(minuteOfDay)) : 480;
      const state = getSkyBlend(minute);

      // Ao chegar ao fim da transição, promove o novo céu e libera o anterior.
      if (pairKey && minute >= pairEnd && pairReady && incomingMesh.material.map) rotateRoles();
      preparePair(state);

      const canBlend = pairReady
        && state.preload
        && state.from !== state.to
        && currentMesh.userData.skyName === state.from
        && incomingMesh.userData.skyName === state.to
        && Boolean(incomingMesh.material.map);
      currentMesh.visible = Boolean(currentMesh.material.map);
      currentMesh.material.opacity = 1;
      incomingMesh.material.opacity = canBlend ? state.blend : 0;
      incomingMesh.visible = canBlend && state.blend > 0.001;
    },

    update(_delta, _time, cameraPosition) {
      if (!cameraPosition) return;
      currentMesh.position.copy(cameraPosition);
      incomingMesh.position.copy(cameraPosition);
    },

    dispose() {
      disposed = true;
      pairVersion++;
      clearPanorama(currentMesh);
      clearPanorama(incomingMesh);
      scene.remove(currentMesh, incomingMesh);
      geometry.dispose();
    },
  };
}
