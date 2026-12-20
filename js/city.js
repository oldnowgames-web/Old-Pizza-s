import { batchStatic } from './staticBatch.js';
import { mergeCharacterMeshes } from './characterBatch.js';
import { addProp } from './cityProps.js';
import { createCityBuildingInstances } from './cityBuildingInstances.js';
import { createStreetProps } from './streetProps.js';
import { makeGrassMaterial } from './grass.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { makeBox, makeCylinder } from './utils.js';
import { SUN, makeRng, skyDirection } from './sky.js';
import { buildNeighborhood, makeGrainTexture } from './neighborhood.js';
import { buildShopDetails } from './shopDetails.js';
import { disposeObjectResources } from './resourceUtils.js';

// Cidade ao redor da pizzaria: uma única rua frontal explorável,
// fachadas procedurais, lojas, letreiros e vida urbana.
const TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Objetos reutilizados para atualizar a visibilidade da vida urbana em baixa
// frequência. Isso é especialmente útil para personagens esqueléticos, cujas
// malhas individuais não fazem frustum culling automático.
const STREET_CULL_INTERVAL = 0.12;
const streetViewProjection = new THREE.Matrix4();
const streetFrustum = new THREE.Frustum();
const streetBounds = new THREE.Sphere();

// Resolve modelos a partir deste módulo, independentemente da pasta de abertura do Live Server.
const modelAssetUrl = (path) => new URL(`../assets/models/${path}`, import.meta.url).href;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canvasTexture(canvas, { repeat = null, srgb = true, anisotropy = 4 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function createCity(world) {
  const scene = world.scene;
  const mats = world.materials;
  const updaters = [];
  buildGround(scene);
  buildHorizon(scene);
  buildStreet(scene, world);
  const cityBuildingInstances = createCityBuildingInstances(scene);
  const { facadeTiles, shopMaterials, shopLife } = buildBuildings(scene, mats, updaters, world, cityBuildingInstances);
  cityBuildingInstances.load();
  const nearSlots = buildNeighborhood(scene, { facadeTiles, shopMaterials, facadeBox });
  const nearLife = buildShopDetails(scene, world, nearSlots);
  updaters.push((delta, time, playerPosition) => nearLife.update(delta, time, playerPosition));
  buildStreetLife(scene, updaters, world);
  // Quando os modelos carregam, as pessoas das lojas passam a usar os mesmos personagens dos pedestres.
  world.modelsReady?.then(() => {
    shopLife.attachPeople(world.peopleModelAssets);
    nearLife.attachPeople(world.peopleModelAssets);
  });
  return {
    update(delta, time, playerPosition) {
      for (const fn of updaters) fn(delta, time, playerPosition);
    },
    // Hora do jogo: acende as lojas à noite e troca ABERTO/FECHADO.
    setMinute(minute) {
      shopLife.setMinute(minute);
      nearLife.setMinute(minute);
    },
  };
}

// ---------------------------------------------------------------------------
// Chão
// ---------------------------------------------------------------------------

function makePavingTexture() {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#a39a8a';
  g.fillRect(0, 0, 256, 256);
  const rnd = makeRng(81);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const shade = 150 + Math.floor(rnd() * 22);
      g.fillStyle = `rgb(${shade + 8},${shade},${shade - 12})`;
      g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
    }
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${rnd() * 0.05})`;
    g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
  }
  return canvasTexture(c, { repeat: [120, 2.4] });
}

function buildGround(scene) {
  const disc = new THREE.Mesh(new THREE.CircleGeometry(260, 64), new THREE.MeshStandardMaterial({ color: 0x484f45, roughness: 1 }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = -0.5;
  scene.add(disc);

  const lawn = new THREE.Mesh(new THREE.BoxGeometry(320, 0.18, 23.4), makeGrassMaterial(320, 23.4));
  lawn.position.set(0, -0.2, 27.6);
  lawn.receiveShadow = true;
  scene.add(lawn);

  const plaza = new THREE.Mesh(new THREE.BoxGeometry(320, 0.1, 5.75), new THREE.MeshStandardMaterial({ map: makePavingTexture(), roughness: 0.96 }));
  plaza.position.set(0, -0.01, 50.725);
  plaza.receiveShadow = true;
  scene.add(plaza);

  const concrete = new THREE.Mesh(new THREE.BoxGeometry(320, 0.18, 96.5), new THREE.MeshStandardMaterial({ color: 0x4a4d4f, roughness: 1 }));
  concrete.position.set(0, -0.2, 101.85);
  concrete.receiveShadow = true;
  scene.add(concrete);
}

// ---------------------------------------------------------------------------
// Horizonte: arranha-céus distantes em camadas e faixa de névoa
// ---------------------------------------------------------------------------
function buildHorizon(scene) {
  const sunDir = skyDirection(SUN.u, 0);
  const sunTheta = Math.atan2(sunDir.x, sunDir.z);

  // Silhuetas distantes. O vão sob o sol mantém o disco solar visível.
  const W = 4096;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = makeRng(4242);
  const sunPx = (((sunTheta / TAU) % 1) + 1) % 1 * W;
  const layers = [
    { top: '#a2859a', bottom: '#d49f88', hMin: 70, hMax: 300, wMin: 44, wMax: 130, windows: 0.18 },
    { top: '#665a74', bottom: '#9a7371', hMin: 46, hMax: 230, wMin: 40, wMax: 110, windows: 0.42 },
  ];
  const drawBuilding = (x, bw, bh, layer, stepped, antenna) => {
    const top = H - bh;
    const grad = ctx.createLinearGradient(0, top, 0, H);
    grad.addColorStop(0, layer.top);
    grad.addColorStop(1, layer.bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(x, top, bw, bh);
    if (stepped) ctx.fillRect(x + bw * 0.22, top - bh * 0.14, bw * 0.56, bh * 0.14 + 1);
    if (antenna) {
      ctx.fillRect(x + bw * 0.5 - 1, top - 34, 2, 36);
      ctx.fillStyle = 'rgba(255,70,50,.9)';
      ctx.fillRect(x + bw * 0.5 - 2, top - 38, 4, 4);
    }
    for (let wy = top + 10; wy < H - 30; wy += 9) {
      for (let wx = x + 6; wx < x + bw - 6; wx += 8) {
        if (rnd() < layer.windows * 0.5) {
          ctx.fillStyle = `rgba(255,214,150,${0.25 + rnd() * 0.45})`;
          ctx.fillRect(wx, wy, 3, 4);
        }
      }
    }
  };
  for (const layer of layers) {
    let x = -rnd() * 60;
    while (x < W) {
      const bw = lerp(layer.wMin, layer.wMax, rnd());
      let bh = lerp(layer.hMin, layer.hMax, Math.pow(rnd(), 1.4));
      let dx = Math.abs(x + bw / 2 - sunPx);
      dx = Math.min(dx, W - dx);
      const gap = smoothstep((W * 6) / 360, (W * 16) / 360, dx);
      bh = lerp(bh * 0.22, bh, gap);
      const stepped = rnd() < 0.25;
      const antenna = rnd() < 0.12 && bh > 150;
      drawBuilding(x, bw, bh, layer, stepped, antenna);
      if (x + bw > W) drawBuilding(x - W, bw, bh, layer, stepped, antenna);
      x += bw + rnd() * 10;
    }
  }
  const baseHaze = ctx.createLinearGradient(0, H * 0.5, 0, H);
  baseHaze.addColorStop(0, 'rgba(214,150,120,0)');
  baseHaze.addColorStop(1, 'rgba(214,150,120,0.86)');
  ctx.fillStyle = baseHaze;
  ctx.fillRect(0, H * 0.5, W, H * 0.5);

  const skyline = new THREE.Mesh(
    new THREE.CylinderGeometry(150, 150, 60, 96, 1, true),
    new THREE.MeshBasicMaterial({ map: canvasTexture(c, { anisotropy: 4 }), side: THREE.BackSide, transparent: true, fog: false, depthWrite: false }),
  );
  skyline.position.y = 29;
  skyline.name = 'Skyline distante';
  skyline.frustumCulled = false;
  scene.add(skyline);

  // Névoa na linha do horizonte: quente do lado do sol, lilás do lado oposto.
  const HW = 1024;
  const HH = 128;
  const hc = makeCanvas(HW, HH);
  const hctx = hc.getContext('2d');
  for (let x = 0; x < HW; x++) {
    const theta = (x / HW) * TAU;
    const d = ((theta - sunTheta + Math.PI * 3) % TAU) - Math.PI;
    const anti = (1 - Math.cos(d)) / 2;
    const col = [lerp(255, 214, anti), lerp(176, 156, anti), lerp(112, 172, anti)].map(Math.round).join(',');
    const grad = hctx.createLinearGradient(0, 0, 0, HH);
    grad.addColorStop(0, `rgba(${col},0)`);
    grad.addColorStop(0.55, `rgba(${col},0.18)`);
    grad.addColorStop(1, `rgba(${col},0.8)`);
    hctx.fillStyle = grad;
    hctx.fillRect(x, 0, 1, HH);
  }
  const haze = new THREE.Mesh(
    new THREE.CylinderGeometry(160, 160, 34, 64, 1, true),
    new THREE.MeshBasicMaterial({ map: canvasTexture(hc, { anisotropy: 1 }), side: THREE.BackSide, transparent: true, fog: false, depthWrite: false }),
  );
  haze.position.y = 15;
  haze.name = 'Névoa do horizonte';
  haze.frustumCulled = false;
  scene.add(haze);
}

// ---------------------------------------------------------------------------
// Rua
// ---------------------------------------------------------------------------
// O asfalto usa uma textura WebP pronta em vez de gerar 52 mil grãos em Canvas
// e manter um segundo mapa de relevo. A proporção 46 x 2.07 acompanha a
// proporção física da rua (320 x 7.2 m) e preserva o tamanho dos agregados.
function buildStreet(scene, world) {
  // Textura pronta e compartilhada: elimina a geração procedural dos grãos
  // e o bumpMap separado, reduzindo trabalho de CPU na inicialização e memória
  // de textura na GPU sem alterar a geometria da rua.
  const asphaltTex = new THREE.TextureLoader().load(
    new URL('../assets/textures/asphalt-road.webp', import.meta.url).href,
    undefined,
    undefined,
    (error) => console.warn('Não foi possível carregar a textura do asfalto:', error),
  );
  asphaltTex.colorSpace = THREE.SRGBColorSpace;
  asphaltTex.wrapS = asphaltTex.wrapT = THREE.RepeatWrapping;
  asphaltTex.repeat.set(46, 2.07);
  asphaltTex.anisotropy = 4;
  const asphalt = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.94 });
  const sidewalk = new THREE.MeshStandardMaterial({ map: makeGrainTexture('#a29a8b', { repeat: [320, 1], joints: 2, seed: 9 }), roughness: 0.96 });
  const gutter = new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.7 });
  const wear = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, transparent: true, opacity: 0.13, depthWrite: false });
  for (const z of [40.12, 46.88]) makeBox(scene, [320, 0.006, 0.26], [0, 0.003, z], gutter);
  for (const z of [40.35, 46.65]) makeBox(scene, [320, 0.006, 0.07], [0, 0.007, z], new THREE.MeshStandardMaterial({ color: 0xcfccc2, roughness: 0.85 }));
  // Marcas de pneu onde os carros passam.
  for (const lane of [41.7, 45.3]) for (const offset of [-0.62, 0.62]) makeBox(scene, [320, 0.004, 0.32], [0, 0.004, lane + offset], wear);
  const curb = new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.9 });
  const lane = new THREE.MeshStandardMaterial({ color: 0xe5c77e, roughness: 0.8, emissive: 0x4a3214, emissiveIntensity: 0.16 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.85, emissive: 0x2a2822, emissiveIntensity: 0.2 });

  const road = new THREE.Mesh(new THREE.BoxGeometry(320, 0.07, 7.2), asphalt);
  road.position.set(0, -0.035, 43.5);
  road.receiveShadow = true;
  scene.add(road);
  for (const z of [39.65, 47.35]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(320, 0.1, 1.0), sidewalk);
    walk.position.set(0, -0.01, z);
    walk.receiveShadow = true;
    scene.add(walk);
  }
  for (const z of [39.9, 47.1]) makeBox(scene, [320, 0.14, 0.16], [0, 0.03, z], curb);
  for (let x = -151.2; x <= 151.2; x += 7.2) makeBox(scene, [3.1, 0.012, 0.085], [x, 0.012, 43.5], lane);

  // O meio-fio não bloqueia mais: o jogador anda livremente entre calçada e rua.

  // Faixa de pedestres alinhada com o caminho da pizzaria e linhas de retenção.
  for (let i = -3; i <= 3; i++) makeBox(scene, [8.2, 0.013, 0.5], [0, 0.014, 43.5 + i * 0.95], white);
  for (const [x, z] of [[-5.0, 41.7], [5.0, 45.3]]) makeBox(scene, [0.2, 0.013, 3.2], [x, 0.014, z], white);

  // Bueiros permanecem como detalhes 3D. Os antigos remendos retangulares
  // foram removidos: ficavam como placas escuras sobre a textura nova do asfalto.
  const cover = new THREE.MeshStandardMaterial({ color: 0x23282b, metalness: 0.5, roughness: 0.6 });
  for (const [x, z] of [[-18, 41.2], [14, 45.8], [31, 41.4], [-37, 45.6]]) {
    makeCylinder(scene, 0.34, 0.34, 0.012, [x, 0.012, z], cover, 20);
  }
}

// ---------------------------------------------------------------------------
// Fachadas: tiles repetíveis (difusa + emissiva das janelas acesas)
// ---------------------------------------------------------------------------
function makeFacadeTile(style) {
  const S = 512;
  const C = 128;
  const dc = makeCanvas(S, S);
  const ec = makeCanvas(S, S);
  const d = dc.getContext('2d');
  const e = ec.getContext('2d');
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  const rnd = makeRng(style.length * 977 + style.charCodeAt(0) * 31);
  const litColor = () => {
    const r = rnd();
    return r < 0.62 ? '#ffc977' : r < 0.82 ? '#ff9b5e' : '#bcd8ff';
  };

  if (style === 'apartment') {
    d.fillStyle = '#ddd6ca';
    d.fillRect(0, 0, S, S);
    for (let r = 0; r < 4; r++) {
      d.fillStyle = 'rgba(60,50,45,.26)';
      d.fillRect(0, r * C, S, 4);
      d.fillStyle = 'rgba(255,255,255,.2)';
      d.fillRect(0, r * C + 4, S, 2);
    }
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const x = c * C;
        const y = r * C;
        const wx = x + 34;
        const wy = y + 24;
        const ww = 60;
        const wh = 78;
        d.fillStyle = '#2b2b30';
        d.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
        const gg = d.createLinearGradient(wx, wy, wx + ww, wy + wh);
        gg.addColorStop(0, '#5d7d92');
        gg.addColorStop(0.5, '#2f4659');
        gg.addColorStop(1, '#1d2c3b');
        d.fillStyle = gg;
        d.fillRect(wx, wy, ww, wh);
        d.fillStyle = 'rgba(255,170,110,.22)';
        d.beginPath();
        d.moveTo(wx, wy + wh * 0.5);
        d.lineTo(wx + ww * 0.55, wy);
        d.lineTo(wx + ww * 0.8, wy);
        d.lineTo(wx, wy + wh * 0.8);
        d.fill();
        d.fillStyle = '#26262b';
        d.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        d.fillRect(wx, wy + wh * 0.38, ww, 3);
        d.fillStyle = '#bfb5a3';
        d.fillRect(wx - 9, wy + wh + 5, ww + 18, 7);
        d.fillStyle = 'rgba(0,0,0,.25)';
        d.fillRect(wx - 9, wy + wh + 12, ww + 18, 4);
        const roll = rnd();
        if (roll < 0.42) {
          e.globalAlpha = 0.55 + rnd() * 0.4;
          e.fillStyle = litColor();
          e.fillRect(wx, wy, ww, wh);
          e.globalAlpha = 1;
          e.fillStyle = '#000';
          e.fillRect(wx + ww / 2 - 2, wy, 4, wh);
          e.fillRect(wx, wy + wh * 0.38, ww, 3);
          if (rnd() < 0.4) e.fillRect(wx, wy, ww, wh * (0.2 + rnd() * 0.3));
        } else if (roll < 0.56) {
          d.fillStyle = '#b6a98f';
          d.fillRect(wx, wy, ww, wh * 0.62);
          d.fillStyle = 'rgba(60,50,40,.35)';
          for (let s = 0; s < wh * 0.62; s += 5) d.fillRect(wx, wy + s, ww, 1);
        }
        if (rnd() < 0.16) {
          d.fillStyle = '#e4e4e2';
          d.fillRect(x + 100, y + 62, 18, 14);
          d.fillStyle = '#9a9a9a';
          d.fillRect(x + 102, y + 66, 14, 3);
        }
      }
    }
  } else if (style === 'glass') {
    d.fillStyle = '#9fb2c0';
    d.fillRect(0, 0, S, S);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const x = c * C;
        const y = r * C;
        const gg = d.createLinearGradient(x, y, x, y + C - 26);
        gg.addColorStop(0, '#6a93b0');
        gg.addColorStop(0.5, '#34506b');
        gg.addColorStop(1, '#1d2e42');
        d.fillStyle = gg;
        d.fillRect(x + 3, y + 3, C - 6, C - 28);
        d.fillStyle = 'rgba(255,170,110,.26)';
        d.beginPath();
        d.moveTo(x + 3, y + 70);
        d.lineTo(x + 70, y + 3);
        d.lineTo(x + 100, y + 3);
        d.lineTo(x + 3, y + 100);
        d.fill();
        d.fillStyle = '#25323d';
        d.fillRect(x, y + C - 24, C, 24);
        d.fillStyle = 'rgba(220,235,245,.55)';
        d.fillRect(x, y + C - 24, C, 2);
        d.fillStyle = '#d3dae0';
        d.fillRect(x, y, 3, C);
        d.fillRect(x + C - 3, y, 3, C);
        if (rnd() < 0.36) {
          e.globalAlpha = 0.5 + rnd() * 0.4;
          e.fillStyle = rnd() < 0.7 ? '#fff0c8' : '#d8ecff';
          e.fillRect(x + 8, y + 8, C - 16, C - 40);
          e.globalAlpha = 1;
          if (rnd() < 0.5) {
            e.fillStyle = '#000';
            e.fillRect(x + 8, y + 8, C - 16, (C - 40) * (0.25 + rnd() * 0.4));
          }
        }
      }
    }
  } else if (style === 'brick') {
    d.fillStyle = '#cfc0ae';
    d.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 10) {
      d.fillStyle = 'rgba(95,80,70,.35)';
      d.fillRect(0, y, S, 2);
      const off = (y / 10) % 2 ? 11 : 0;
      for (let x = -off; x < S; x += 22) d.fillRect(x, y, 2, 10);
    }
    for (let i = 0; i < 700; i++) {
      d.fillStyle = `rgba(0,0,0,${rnd() * 0.07})`;
      d.fillRect(rnd() * S, rnd() * S, 6, 4);
    }
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const x = c * C + 38;
        const y = r * C + 30;
        const ww = 52;
        const wh = 74;
        const path = (g, grow) => {
          g.beginPath();
          g.moveTo(x - grow, y + wh);
          g.lineTo(x - grow, y + ww / 2);
          g.arc(x + ww / 2, y + ww / 2, ww / 2 + grow, Math.PI, 0);
          g.lineTo(x + ww + grow, y + wh);
          g.closePath();
        };
        d.fillStyle = '#e2d9cc';
        path(d, 6);
        d.fill();
        const gg = d.createLinearGradient(x, y, x + ww, y + wh);
        gg.addColorStop(0, '#556f80');
        gg.addColorStop(1, '#1f2c38');
        d.fillStyle = gg;
        path(d, 0);
        d.fill();
        d.fillStyle = '#2a2a2e';
        d.fillRect(x + ww / 2 - 2, y, 4, wh);
        d.fillRect(x, y + wh * 0.45, ww, 3);
        d.fillStyle = '#d8cfc0';
        d.fillRect(x - 8, y + wh + 2, ww + 16, 6);
        if (rnd() < 0.42) {
          e.globalAlpha = 0.55 + rnd() * 0.4;
          e.fillStyle = litColor();
          path(e, 0);
          e.fill();
          e.globalAlpha = 1;
          e.fillStyle = '#000';
          e.fillRect(x + ww / 2 - 2, y, 4, wh);
          e.fillRect(x, y + wh * 0.45, ww, 3);
        }
      }
    }
  } else {
    // modern: janelas em fita e brises verticais
    d.fillStyle = '#d9d5cf';
    d.fillRect(0, 0, S, S);
    for (let r = 0; r < 4; r++) {
      const y = r * C;
      const gg = d.createLinearGradient(0, y + 30, 0, y + 98);
      gg.addColorStop(0, '#5b7a8f');
      gg.addColorStop(1, '#22313f');
      d.fillStyle = gg;
      d.fillRect(0, y + 30, S, 68);
      d.fillStyle = 'rgba(255,170,110,.18)';
      d.fillRect(0, y + 30, S, 12);
      d.fillStyle = '#efece6';
      d.fillRect(0, y + 98, S, 10);
      d.fillStyle = 'rgba(0,0,0,.22)';
      d.fillRect(0, y + 108, S, 4);
      for (let c = 0; c <= 4; c++) {
        d.fillStyle = '#e8e4dc';
        d.fillRect(c * C - 4, y + 22, 8, 84);
      }
      for (let c = 0; c < 4; c++) {
        if (rnd() < 0.42) {
          e.globalAlpha = 0.5 + rnd() * 0.4;
          e.fillStyle = litColor();
          e.fillRect(c * C + 6, y + 32, C - 12, 64);
          e.globalAlpha = 1;
        }
      }
    }
  }

  for (let i = 0; i < 900; i++) {
    d.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${rnd() * 0.05})` : `rgba(0,0,0,${rnd() * 0.05})`;
    d.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  const map = canvasTexture(dc, { repeat: [1, 1], anisotropy: 8 });
  const emissive = canvasTexture(ec, { repeat: [1, 1], anisotropy: 4 });
  return { map, emissive };
}

// Caixa com UVs repetindo o tile por andar/coluna (alinhado às células inteiras).
function facadeBox(width, height, depth, rows, rnd) {
  const geo = new THREE.BoxGeometry(width, height, depth);
  const uv = geo.attributes.uv;
  const cx = Math.max(2, Math.round(width / 3));
  const cz = Math.max(2, Math.round(depth / 3));
  const offX = Math.floor(rnd() * 4) / 4;
  const offY = Math.floor(rnd() * 4) / 4;
  const scales = [[cz, rows], [cz, rows], [1, 1], [1, 1], [cx, rows], [cx, rows]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * scales[f][0]) / 4 + offX, (uv.getY(i) * scales[f][1]) / 4 + offY);
    }
  }
  uv.needsUpdate = true;
  geo.clearGroups();
  geo.addGroup(0, 12, 0);
  geo.addGroup(12, 12, 1);
  geo.addGroup(24, 12, 0);
  return geo;
}

// ---------------------------------------------------------------------------
// Lojas do térreo e letreiros
// ---------------------------------------------------------------------------
const SHOPS = [
  { name: 'CAFÉ AROMA', board: '#6a2b2b', awning: ['#b8452f', '#f0e2c8'], text: '#ffe2b0' },
  { name: 'FARMÁCIA', board: '#1f5a46', awning: ['#2f8a62', '#f0f0e8'], text: '#e6fff0' },
  { name: 'PADARIA', board: '#7a5226', awning: ['#d98c2b', '#f7ecd2'], text: '#fff0c8' },
  { name: 'LIVRARIA', board: '#2a3a5e', awning: ['#3a5a9a', '#e8e4d8'], text: '#e6eeff' },
  { name: 'FLORICULTURA', board: '#5a2a52', awning: ['#a33f8e', '#f4e6ee'], text: '#ffe6f8' },
  { name: 'BARBEARIA', board: '#202428', awning: ['#a83232', '#e8e8e8'], text: '#f4f0e0' },
  { name: 'SORVETERIA', board: '#2e6a78', awning: ['#e0668a', '#f6f2e8'], text: '#ffffff' },
  { name: 'MERCADINHO', board: '#3f5a22', awning: ['#6aa02f', '#f1efd8'], text: '#f4ffd8' },
  { name: 'ÓTICA VISTA', board: '#2a2a44', awning: ['#6f55b8', '#ece8f4'], text: '#eae6ff' },
];

function makeShopfront(shop, rnd, { detail = false } = {}) {
  const W = 768;
  const H = 384;
  const dc = makeCanvas(W, H);
  const ec = makeCanvas(W, H);
  const d = dc.getContext('2d');
  const e = ec.getContext('2d');
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);

  d.fillStyle = '#3d3834';
  d.fillRect(0, 0, W, H);
  for (let i = 0; i < 500; i++) {
    d.fillStyle = `rgba(255,255,255,${rnd() * 0.04})`;
    d.fillRect(rnd() * W, rnd() * H, 4, 2);
  }
  d.fillStyle = '#5a534c';
  d.fillRect(0, 0, 22, H);
  d.fillRect(W - 22, 0, 22, H);

  // Placa
  d.fillStyle = shop.board;
  d.fillRect(26, 8, W - 52, 74);
  d.strokeStyle = 'rgba(255,230,180,.55)';
  d.lineWidth = 3;
  d.strokeRect(32, 14, W - 64, 62);
  d.textAlign = 'center';
  d.textBaseline = 'middle';
  d.font = 'bold 46px Georgia, serif';
  d.fillStyle = shop.text;
  // Na versão detalhada, o nome vira letras 3D em relevo (shopDetails.js).
  if (!detail) d.fillText(shop.name, W / 2, 46);
  e.textAlign = 'center';
  e.textBaseline = 'middle';
  e.font = 'bold 46px Georgia, serif';
  e.shadowColor = shop.text;
  e.shadowBlur = 14;
  e.fillStyle = shop.text;
  e.globalAlpha = 0.85;
  if (!detail) e.fillText(shop.name, W / 2, 46);
  e.globalAlpha = 1;
  e.shadowBlur = 0;

  // Toldo listrado com festão
  const stripe = 38;
  for (let x = 26, i = 0; x < W - 26; x += stripe, i++) {
    d.fillStyle = shop.awning[i % 2];
    d.fillRect(x, 86, stripe, 34);
    d.beginPath();
    d.arc(x + stripe / 2, 120, stripe / 2, 0, Math.PI);
    d.fill();
  }

  // Vitrine acesa
  const wx = 40;
  const wy = 150;
  const ww = 450;
  const wh = 200;
  d.fillStyle = '#25211e';
  d.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);
  const interior = d.createLinearGradient(0, wy, 0, wy + wh);
  interior.addColorStop(0, '#ffe0a6');
  interior.addColorStop(1, '#c98b50');
  d.fillStyle = interior;
  d.fillRect(wx, wy, ww, wh);
  e.globalAlpha = 0.9;
  e.fillStyle = interior;
  e.fillRect(wx, wy, ww, wh);
  e.globalAlpha = 1;
  // Prateleiras, mesinhas e silhuetas
  d.fillStyle = 'rgba(70,40,22,.55)';
  e.fillStyle = '#000';
  for (let i = 0; i < 5; i++) {
    const sx = wx + 16 + i * 86;
    const sh = 60 + rnd() * 60;
    if (detail) continue;
    d.fillRect(sx, wy + wh - sh, 62, sh);
    e.fillRect(sx, wy + wh - sh, 62, sh);
  }
  d.fillStyle = 'rgba(40,24,14,.6)';
  d.fillRect(wx, wy + 70, ww, 4);
  if (!detail) {
    d.fillStyle = 'rgba(255,255,255,.18)';
    d.beginPath();
    d.moveTo(wx, wy);
    d.lineTo(wx + 170, wy);
    d.lineTo(wx, wy + 120);
    d.fill();
    d.fillStyle = '#25211e';
    d.fillRect(wx + ww / 2 - 3, wy, 6, wh);
  }

  // Porta de vidro
  const dx = 540;
  d.fillStyle = '#25211e';
  d.fillRect(dx - 6, wy - 6, 200, H - wy + 6);
  const door = d.createLinearGradient(0, wy, 0, H);
  door.addColorStop(0, '#ffd89a');
  door.addColorStop(1, '#b57a44');
  d.fillStyle = door;
  d.fillRect(dx, wy, 188, H - wy);
  e.globalAlpha = 0.75;
  e.fillStyle = door;
  e.fillRect(dx, wy, 188, H - wy);
  e.globalAlpha = 1;
  d.fillStyle = '#25211e';
  d.fillRect(dx + 90, wy, 8, H - wy);
  e.fillStyle = '#000';
  e.fillRect(dx + 90, wy, 8, H - wy);
  d.fillStyle = '#d6d0c4';
  d.fillRect(dx + 76, wy + 80, 6, 60);
  d.fillRect(dx + 106, wy + 80, 6, 60);

  // Neon "ABERTO" (na versão detalhada há uma placa 3D pendurada na porta)
  if (!detail) {
    d.font = 'bold 24px Arial';
    d.fillStyle = '#ff5b4a';
    d.fillText('ABERTO', dx + 94, wy + 36);
    e.font = 'bold 24px Arial';
    e.shadowColor = '#ff3b2a';
    e.shadowBlur = 12;
    e.fillStyle = '#ff6a58';
    e.fillText('ABERTO', dx + 94, wy + 36);
    e.shadowBlur = 0;
  }

  const map = canvasTexture(dc, { anisotropy: 8 });
  const emissive = canvasTexture(ec, { anisotropy: 4 });
  return { map, emissive };
}

function makeNeonTexture(lines, color, glow, vertical = true) {
  const W = vertical ? 160 : 512;
  const H = vertical ? 640 : 160;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = glow;
  g.shadowBlur = 26;
  g.lineWidth = 5;
  g.strokeStyle = color;
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.font = 'bold 92px Arial';
  if (vertical) {
    const chars = lines.split('');
    const step = H / (chars.length + 0.4);
    chars.forEach((ch, i) => {
      g.strokeText(ch, W / 2, step * (i + 0.7));
      g.fillText(ch, W / 2, step * (i + 0.7));
    });
  } else {
    g.strokeText(lines, W / 2, H / 2);
    g.fillText(lines, W / 2, H / 2);
  }
  return canvasTexture(c, { anisotropy: 4 });
}

function makeBillboardTexture() {
  const W = 1024;
  const H = 440;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#2b1710');
  bg.addColorStop(1, '#5a2a18');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#f0b86e';
  g.lineWidth = 12;
  g.strokeRect(14, 14, W - 28, H - 28);
  // Pizza desenhada
  g.fillStyle = '#d9984c';
  g.beginPath();
  g.arc(840, 220, 150, 0, TAU);
  g.fill();
  g.fillStyle = '#f2cd6f';
  g.beginPath();
  g.arc(840, 220, 128, 0, TAU);
  g.fill();
  g.fillStyle = '#a02f22';
  for (const [dx, dy] of [[-60, -50], [30, -70], [70, 10], [-20, 20], [-80, 50], [40, 70], [0, -15]]) {
    g.beginPath();
    g.arc(840 + dx, 220 + dy, 24, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#4d7b3d';
  for (const [dx, dy] of [[-30, -40], [60, 50], [-65, 5]]) {
    g.beginPath();
    g.ellipse(840 + dx, 220 + dy, 16, 8, dx, 0, TAU);
    g.fill();
  }
  g.textAlign = 'left';
  g.shadowColor = '#ff8a3d';
  g.shadowBlur = 24;
  g.fillStyle = '#ffe0a2';
  g.font = 'bold 112px Georgia, serif';
  g.fillText('OLD', 50, 150);
  g.fillStyle = '#f3a45b';
  g.fillText('PIZZA’S', 50, 270);
  g.shadowBlur = 0;
  g.fillStyle = '#f3d8ad';
  g.font = 'bold 36px Arial';
  g.fillText('A MELHOR PIZZA DA CIDADE', 54, 340);
  g.fillStyle = '#d99b64';
  g.font = '28px Arial';
  g.fillText('PEÇA JÁ  •  FORNO A LENHA', 54, 384);
  return canvasTexture(c, { anisotropy: 8 });
}

// ---------------------------------------------------------------------------
// Prédios
// ---------------------------------------------------------------------------
function buildBuildings(scene, mats, updaters, world, cityBuildingInstances) {
  let rnd = makeRng(20261130);
  const tiles = {
    apartment: makeFacadeTile('apartment'),
    glass: makeFacadeTile('glass'),
    brick: makeFacadeTile('brick'),
    modern: makeFacadeTile('modern'),
  };
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x45474a, roughness: 1 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x39383a, roughness: 0.85 });
  const ledge = new THREE.MeshStandardMaterial({ color: 0xb1a18d, roughness: 0.8 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x6d777b, metalness: 0.25, roughness: 0.7 });
  const palette = ['#8b8174', '#7b7069', '#a18c75', '#8d7563', '#a18d7a', '#9a7868', '#8b786e', '#a8957f'];
  const cool = ['#747c83', '#777b82', '#6e7880', '#6e747d', '#7c8590'];
  const glassPalette = ['#86a6bb', '#7a9bb0', '#90a9b8', '#a4b5c0'];

  // A versão detalhada usa um gerador próprio: o `rnd` principal define a
  // disposição dos prédios e não pode mudar.
  const detailRnd = makeRng(60217);
  const shopMaterials = SHOPS.map((shop) => {
    const t = makeShopfront(shop, rnd);
    const td = makeShopfront(shop, detailRnd, { detail: true });
    return {
      shop,
      material: new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emissive, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.8 }),
      detailMaterial: new THREE.MeshStandardMaterial({ map: td.map, emissiveMap: td.emissive, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.8 }),
    };
  });
  const shopSlots = [];
  const shopFrame = new THREE.MeshStandardMaterial({ color: 0x332b27, metalness: 0.28, roughness: 0.58 });
  const shopTrim = new THREE.MeshStandardMaterial({ color: 0xd1b991, roughness: 0.82 });

  const beacons = [];
  const rows = [
    { z: 57, step: 8, start: -66, depth: 7, hMin: 11, hMax: 27, detailed: true, shops: true, jitter: 1.4 },
    { z: 80, step: 8, start: -62, depth: 7.8, hMin: 14, hMax: 34, detailed: true, shops: false, jitter: 2.5 },
    { z: 106, step: 9, start: -68, depth: 8.2, hMin: 20, hMax: 40, detailed: false, shops: false, jitter: 3 },
  ];
  let shopIndex = 0;
  let hotelDone = false;
  let cinemaDone = false;
  let billboardDone = false;

  const packBuildings = [
    // nome, proporção altura/largura e profundidade/largura
    ['building-big', 1.21, 0.93], ['building-red', 1.44, 0.55], ['building-green', 1.44, 0.55],
    ['building-brown', 1.79, 0.96], ['building-corner', 2.6, 1.0],
  ];
  // Posições originais dos modelos de pacote — preservadas exatamente como antes.
  const packSlots = ['0:1', '0:4', '0:7', '0:13', '0:16', '1:3', '1:6', '1:9', '1:12'];
  // Quatro pontos adicionais somente na terceira fileira (cenário de fundo).
  // As construções superiores procedurais do hotel e de todas as lojas ficam intactas.
  const additionalBuildingSlots = ['2:2', '2:5', '2:10', '2:13'];
  const additionalBuildings = [
    // Proporções medidas dos GLBs completos: largura, altura e profundidade.
    ['building-large-kenney', 1.68 / 2.04, 1.24 / 2.04],
    ['building-skyscraper-kenney', 3.15 / 1.24, 1.0],
  ];
  const allPackSlots = new Set([...packSlots, ...additionalBuildingSlots]);
  let packCount = 0;

  // Prédios estáticos: depois de montados, as peças de mesmo material são fundidas (staticBatch.js).
  const bld = new THREE.Group();
  bld.name = 'Prédios';
  scene.add(bld);
  const facadeMaterials = new Map();

  // Segunda passada (extra): continua as fileiras além da barreira invisível, só de cenário,
  // com gerador próprio para não mudar a disposição dos prédios existentes.
  const buildRows = (extra, dir = 1) => rows.forEach((row, rowIndex) => {
    const firstX = !extra ? row.start
      : dir > 0 ? 68 + row.step - ((68 - row.start) % row.step)
        : row.start - row.step;
    for (let x = firstX; !extra ? x <= 68 : (dir > 0 ? x <= 128 : x >= -128); x += dir * row.step) {
      const bx = x + (rnd() - 0.5) * 0.8;
      const bz = row.z + rnd() * row.jitter;
      const width = Math.min(row.step - 0.6, 6.2 + rnd() * 1.6);
      let floors = Math.round(lerp(row.hMin, row.hMax, Math.pow(rnd(), 1.3)) / 3.2);
      if (rnd() < 0.18) floors += 3;
      const height = floors * 3.2;
      const depth = row.depth + rnd() * 0.8;

      const slotKey = `${rowIndex}:${Math.round((x - row.start) / row.step)}`;
      if (allPackSlots.has(slotKey)) {
        const isAdditionalBuilding = additionalBuildingSlots.includes(slotKey);
        const additionalIndex = additionalBuildingSlots.indexOf(slotKey);
        const [name, tall, deep] = isAdditionalBuilding
          ? additionalBuildings[additionalIndex % additionalBuildings.length]
          : packBuildings[packCount % packBuildings.length];
        const w = name === 'building-corner' ? 5 : width;
        const h = w * tall;
        const d = w * deep;
        const z = 53.6 + rowIndex * 23 + d / 2;
        if (isAdditionalBuilding) {
          // Carrega os GLBs completos como prédios extras instanciados na fileira de fundo.
          cityBuildingInstances.add(name, [bx, 0, z], Math.PI, [w, h, d]);
        } else {
          // Mantém os modelos de pacote que já faziam parte da cidade original.
          addProp(scene, name, [bx, 0, z], Math.PI, [w, h, d]);
          addProp(scene, 'roof-exit', [bx - w * 0.2, h - 0.15, z], Math.PI, [1.4]);
          addProp(scene, 'air-conditioner', [bx + w * 0.22, h - 0.15, z], Math.PI, [0, 0.9]);
          if (packCount % 3 === 1) addProp(scene, 'fire-exit', [bx, h * 0.36, z - d / 2 - 0.3], Math.PI, [w * 0.6]);
          if (packCount === 2) addProp(scene, 'billboard', [bx, h - 0.15, z - d * 0.2], Math.PI, [0, 3.2]);
        }
        world.addCollider(bx, z, w, d, 'Prédio comercial/residencial', 0, h + 2, false);
        packCount++;
        continue;
      }

      let style = 'apartment';
      const roll = rnd();
      if (roll > 0.8) style = 'modern';
      else if (roll > 0.55) style = 'brick';
      if (height >= 20 && rnd() < 0.32) style = 'glass';
      const tint = new THREE.Color(style === 'glass'
        ? glassPalette[Math.floor(rnd() * glassPalette.length)]
        : (rnd() < 0.3 ? cool : palette)[Math.floor(rnd() * 5)]).multiplyScalar(style === 'glass' ? 1.15 : 1.5);
      const facadeKey = `${style}|${tint.getHex()}`;
      let facade = facadeMaterials.get(facadeKey);
      if (!facade) {
        facade = new THREE.MeshStandardMaterial({
          map: tiles[style].map,
          color: tint,
          emissiveMap: tiles[style].emissive,
          emissive: 0xffffff,
          emissiveIntensity: 0.95,
          roughness: style === 'glass' ? 0.4 : 0.9,
          metalness: style === 'glass' ? 0.3 : 0,
        });
        facadeMaterials.set(facadeKey, facade);
      }

      const group = new THREE.Group();
      group.position.set(bx, height / 2, bz);
      const body = new THREE.Mesh(facadeBox(width, height, depth, floors, rnd), [facade, roofMat]);
      group.add(body);

      const roofY = height / 2;
      let topY = roofY;
      if (row.detailed) {
        makeBox(group, [width + 0.22, 0.24, depth + 0.22], [0, roofY + 0.08, 0], trim);
        makeBox(group, [width + 0.06, 0.08, depth + 0.06], [0, -height / 2 + 0.12, 0], ledge);
        topY = roofY + 0.28;
      }
      // Recuo no topo para variar a silhueta.
      if (height >= 18 && rnd() < 0.5) {
        const topFloors = 1 + Math.floor(rnd() * 2);
        const sh = topFloors * 3.2;
        const sw = width * 0.68;
        const sd = depth * 0.68;
        const setback = new THREE.Mesh(facadeBox(sw, sh, sd, topFloors, rnd), [facade, roofMat]);
        setback.position.set((rnd() - 0.5) * (width - sw), roofY + sh / 2, (rnd() - 0.5) * (depth - sd));
        group.add(setback);
        topY = roofY + sh;
      }
      // Equipamentos de cobertura
      const gear = rnd();
      if (gear < 0.3) {
        makeBox(group, [1.2, 0.75, 1.0], [-width * 0.22, topY + 0.38, 0], trim);
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 14), tankMat);
        tank.position.set(width * 0.22, topY + 0.58, 0.4);
        group.add(tank);
      } else if (gear < 0.62 || height >= 28) {
        const antH = 2.4 + rnd() * 2.2;
        makeCylinder(group, 0.05, 0.07, antH, [width * 0.2, topY + antH / 2, 0], trim, 8);
        makeBox(group, [0.9, 0.045, 0.045], [width * 0.2, topY + antH * 0.75, 0], ledge);
        if (height >= 22) beacons.push(new THREE.Vector3(bx + width * 0.2, height + (topY - roofY) + antH + 0.12, bz));
      } else {
        makeBox(group, [1.6, 0.6, 1.2], [width * 0.18, topY + 0.3, -0.2], trim);
        makeBox(group, [0.9, 0.5, 0.9], [-width * 0.2, topY + 0.25, 0.3], ledge);
      }
      group.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });
      bld.add(group);
      // Colisão de volume do edifício: o jogador pode chegar à vitrine,
      // mas não atravessar paredes, lojas ou blocos residenciais.
      world.addCollider(bx, bz, width, depth, 'Prédio comercial/residencial', 0, height + 2, false);

      const frontZ = bz - depth / 2;
      if (row.shops) {
        // Profundidade nas fachadas: pilastras nos cantos e uma cornija a cada dois andares.
        for (const sx of [-1, 1]) makeBox(bld, [0.3, height, 0.22], [bx + sx * (width / 2 - 0.15), height / 2, frontZ - 0.08], ledge);
        for (let level = 2; level < floors; level += 2) makeBox(bld, [width + 0.16, 0.16, 0.3], [bx, level * 3.2, frontZ - 0.1], ledge);
        const { material, detailMaterial, shop: shopDef } = shopMaterials[shopIndex % shopMaterials.length];
        shopIndex++;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.3, (width - 0.3) / 2), extra ? material : detailMaterial);
        plane.userData.namedMaterial = material; // plano B se a fonte 3D não carregar
        plane.position.set(bx, (width - 0.3) / 4, frontZ - 0.04);
        plane.rotation.y = Math.PI;
        plane.userData.keepSeparate = true; // a loja detalhada troca/oculta esse plano
        bld.add(plane);
        // Molduras físicas em volta da fachada ilustrada: a vitrine continua
        // sendo um volume do edifício, não apenas uma imagem plana isolada.
        const shopW = width - 0.3;
        const shopH = shopW / 2;
        for (const sx of [-1, 1]) {
          makeBox(bld, [0.13, shopH + 0.12, 0.18], [bx + sx * (shopW / 2), shopH / 2, frontZ - 0.17], shopFrame);
          makeBox(bld, [0.1, shopH - 0.16, 0.12], [bx + sx * (shopW / 2 - 0.2), shopH / 2, frontZ - 0.2], shopTrim);
        }
        makeBox(bld, [shopW + 0.14, 0.13, 0.18], [bx, shopH + 0.04, frontZ - 0.17], shopTrim);
        makeBox(bld, [shopW + 0.14, 0.13, 0.18], [bx, 0.055, frontZ - 0.17], shopFrame);
        // Vitrine 3D, toldo, letreiro e calçada: ver shopDetails.js
        if (!extra) shopSlots.push({ def: shopDef, bx, frontZ, W: shopW, H: shopH, plane });

        // Letreiros verticais e painel de cobertura em prédios selecionados.
        if (!hotelDone && bx > -26 && bx < -14) {
          hotelDone = true;
          addVerticalSign(scene, 'HOTEL', '#ff4fd8', '#ff1ab8', bx + width / 2 - 0.9, height * 0.58, frontZ - 0.32);
        } else if (!cinemaDone && bx > 20 && bx < 32) {
          cinemaDone = true;
          addVerticalSign(scene, 'CINEMA', '#59e0ff', '#18b6ff', bx - width / 2 + 0.9, height * 0.55, frontZ - 0.32);
        } else if (!billboardDone && bx > 0 && bx < 12) {
          billboardDone = true;
          const board = new THREE.Group();
          board.position.set(bx, height + (topY - roofY) + 3.0, frontZ + 1.4);
          makeBox(board, [7.2, 3.2, 0.28], [0, 0, 0], trim);
          for (const px of [-2.6, 2.6]) makeBox(board, [0.22, 3.0, 0.22], [px, -2.4, 0.1], trim);
          const face = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.92), new THREE.MeshBasicMaterial({ map: makeBillboardTexture(), toneMapped: false }));
          face.position.set(0, 0, -0.15);
          face.rotation.y = Math.PI;
          board.add(face);
          scene.add(board);
        }
      }
    }
  });
  buildRows(false);
  const mainRnd = rnd;
  rnd = makeRng(88231);
  buildRows(true, 1);
  rnd = makeRng(88232);
  buildRows(true, -1);
  rnd = mainRnd;
  batchStatic(bld);

  // Luzes de aviso piscando nos prédios mais altos.
  const beaconMats = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
  const beaconGeo = new THREE.SphereGeometry(0.16, 8, 6);
  beacons.forEach((p, i) => {
    const m = new THREE.Mesh(beaconGeo, beaconMats[i % 3]);
    m.position.copy(p);
    scene.add(m);
  });
  const shopLife = buildShopDetails(scene, world, shopSlots);
  updaters.push((delta, time, playerPosition) => shopLife.update(delta, time, playerPosition));
  updaters.push((delta, time) => {
    beaconMats.forEach((m, i) => {
      const on = (time * 0.9 + i * 0.33) % 1 < 0.28;
      m.color.setRGB(on ? 1 : 0.22, on ? 0.18 : 0.04, on ? 0.1 : 0.03);
    });
  });
  return { facadeTiles: tiles, shopMaterials, shopLife };
}

// ---------------------------------------------------------------------------
// Sinalização vertical urbana
// ---------------------------------------------------------------------------
function addVerticalSign(scene, text, color, glow, x, y, z) {
  const sign = new THREE.Group();
  sign.position.set(x, y, z);
  const back = new THREE.MeshStandardMaterial({ color: 0x1b1b22, roughness: 0.7 });
  makeBox(sign, [1.5, 5.8, 0.16], [0, 0, 0.1], back);
  makeBox(sign, [0.1, 0.1, 0.5], [0, 2.7, 0.35], back);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 5.6),
    new THREE.MeshBasicMaterial({ map: makeNeonTexture(text, color, glow, true), transparent: true, toneMapped: false }),
  );
  face.position.set(0, 0, 0.01);
  face.rotation.y = Math.PI;
  sign.add(face);
  scene.add(sign);
}

// ---------------------------------------------------------------------------
// Vida urbana: postes, árvores, semáforos, carros e pedestres
// ---------------------------------------------------------------------------
const CAR_GEO = {
  body: new THREE.BoxGeometry(4.3, 0.62, 1.8),
  cabin: new THREE.BoxGeometry(2.2, 0.58, 1.62),
  wheel: new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14),
  light: new THREE.BoxGeometry(0.06, 0.14, 0.34),
};

function createWheelSpinPivots(root) {
  root.updateMatrixWorld(true);
  const wheelMeshes = [];
  root.traverse((node) => {
    if (node.isMesh && /wheel/i.test(node.name)) wheelMeshes.push(node);
  });

  const pivots = [];
  for (const wheelMesh of wheelMeshes) {
    const parent = wheelMesh.parent;
    if (!parent) continue;
    parent.updateWorldMatrix(true, false);
    wheelMesh.updateWorldMatrix(true, false);

    // Os GLBs mantêm os vértices das rodas posicionados no carro; criar um
    // pivô no centro geométrico permite girar cada roda sem fazê-la orbitar
    // o centro do veículo.
    const worldBounds = new THREE.Box3().setFromObject(wheelMesh);
    const centerWorld = worldBounds.getCenter(new THREE.Vector3());
    const inverseParent = parent.matrixWorld.clone().invert();
    const centerLocal = centerWorld.applyMatrix4(inverseParent);
    const originalLocalMatrix = inverseParent.multiply(wheelMesh.matrixWorld.clone());

    const pivot = new THREE.Group();
    pivot.name = `${wheelMesh.name || 'Wheel'}_SpinPivot`;
    pivot.position.copy(centerLocal);
    parent.add(pivot);

    const wheelVisual = wheelMesh.clone(false);
    const offset = new THREE.Matrix4().makeTranslation(-centerLocal.x, -centerLocal.y, -centerLocal.z);
    offset.multiply(originalLocalMatrix).decompose(wheelVisual.position, wheelVisual.quaternion, wheelVisual.scale);
    wheelVisual.matrixAutoUpdate = true;
    pivot.add(wheelVisual);
    parent.remove(wheelMesh);
    pivots.push(pivot);
  }
  root.updateMatrixWorld(true);
  return pivots;
}

// Separa as árvores do pacote e ajusta os materiais, que vêm do FBX com brilho
// metálico e folhas em modo BLEND (causa folhas sumindo umas atrás das outras).
function prepareTreeSpecies(pack) {
  if (!pack?.scene) return [];
  const species = [];
  pack.scene.traverse((node) => {
    if (/^NormalTree_\d$/.test(node.name)) species.push(node);
  });
  species.sort((a, b) => a.name.localeCompare(b.name));
  species.forEach((tree) => {
    tree.position.set(0, 0, 0); // no pacote elas ficam afastadas da origem
    tree.traverse((node) => {
      if (!node.isMesh) return;
      const material = node.material;
      material.metalness = 0;
      material.roughness = 0.9;
      if (/Leaves/i.test(material.name)) {
        material.transparent = false;
        material.depthWrite = true;
        material.alphaTest = 0.5;
        material.side = THREE.DoubleSide;
        // Multiplica a textura: verde-oliva mais quente, no tom do fim de tarde.
        material.color.setRGB(0.68, 0.56, 0.4);
        // Luz própria bem fraca para o lado na sombra não ficar preto.
        material.emissiveMap = material.map;
        material.emissive.setRGB(0.07, 0.06, 0.04);
      }
    });
  });
  return species;
}

function buildStreetLife(scene, updaters, world) {
  const rnd = makeRng(909);
  const pole = new THREE.MeshStandardMaterial({ color: 0x303235, metalness: 0.55, roughness: 0.5 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffa84a, emissiveIntensity: 2.2 });

  // Postes ao longo das duas calçadas, braço apontando para a rua.
  for (let x = -130; x <= 130; x += 16) {
    for (const [z, dir] of [[39.45, 1], [47.55, -1]]) {
      world.addCollider(x, z, 0.3, 0.3, 'Poste', 0, 3, false);
      makeCylinder(scene, 0.055, 0.075, 5.2, [x, 2.6, z], pole, 8);
      makeBox(scene, [0.08, 0.08, 1.0], [x, 5.15, z + dir * 0.45], pole);
      makeBox(scene, [0.5, 0.09, 0.22], [x, 5.06, z + dir * 0.9], glow);
    }
  }

  // Árvores 3D dos modelos enviados. As instâncias são criadas após o carregamento
  // dos GLBs; a geometria e os materiais são compartilhados entre clones.
  const treeLocations = [];
  const treeXs = [-62, -50, -38, -28, -18, -8, 8, 18, 28, 38, 50, 62];
  for (const [z, offs] of [[38.7, 0], [48.9, 4]]) {
    treeXs.forEach((tx, i) => treeLocations.push({
      x: tx + offs,
      z,
      species: (i + (z > 45 ? 2 : 0)) % 5,
      targetHeight: (i % 3 === 0) ? 3.65 : 3.35,
    }));
  }
  // Duas árvores de enquadramento no gramado do pátio externo.
  treeLocations.push(
    { x: -10.5, z: 32.0, species: 0, targetHeight: 4.05 },
    { x: 10.5, z: 32.0, species: 1, targetHeight: 3.8 },
  );

  createStreetProps(scene, world);

  // Lâmpadas do semáforo (o poste é o modelo do pacote).
  const red = new THREE.MeshStandardMaterial({ color: 0x501810, emissive: 0xff2a10, emissiveIntensity: 0.12 });
  const amber = new THREE.MeshStandardMaterial({ color: 0x504010, emissive: 0xffb010, emissiveIntensity: 0.08 });
  const green = new THREE.MeshStandardMaterial({ color: 0x104018, emissive: 0x20ff60, emissiveIntensity: 0.08 });
  for (const [x, z, dir] of [[-5.3, 39.3, 1], [5.3, 47.7, -1]]) {
    for (const [i, m] of [red, amber, green].entries()) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), m);
      bulb.position.set(x - dir * 0.22, 3.83 - i * 0.27, z + dir * 3.4);
      scene.add(bulb);
    }
  }

  const loader = new GLTFLoader();

  // Carros em movimento nas duas faixas
  // Os veículos provisórios permanecem visíveis até os modelos GLB terminarem
  // de carregar. Depois são substituídos por modelos com rodas independentes.
  const carColors = [0xb23a30, 0x2f5f9a, 0xe0c24a, 0x3d3f44, 0xdcdcd6, 0x3a8a5a, 0xa05a2a, 0x7a3f8a, 0x536b73];
  const cars = [];
  const glassDark = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.2, metalness: 0.4 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2cc, emissive: 0xffe2a0, emissiveIntensity: 2.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff1808, emissiveIntensity: 1.6 });
  carColors.forEach((color, i) => {
    const car = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.35 });
    const body = new THREE.Mesh(CAR_GEO.body, bodyMat);
    body.position.y = 0.58;
    car.add(body);
    const cabin = new THREE.Mesh(CAR_GEO.cabin, glassDark);
    cabin.position.set(-0.2, 1.17, 0);
    car.add(cabin);
    const placeholderWheels = [];
    for (const wx of [-1.35, 1.35]) {
      for (const wz of [-0.9, 0.9]) {
        const wheel = new THREE.Mesh(CAR_GEO.wheel, wheelMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wx, 0.36, wz);
        car.add(wheel);
        placeholderWheels.push(wheel);
      }
    }
    for (const lz of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(CAR_GEO.light, headMat);
      hl.position.set(2.16, 0.64, lz);
      car.add(hl);
      const tl = new THREE.Mesh(CAR_GEO.light, tailMat);
      tl.position.set(-2.16, 0.64, lz);
      car.add(tl);
    }
    const dir = i % 2 === 0 ? 1 : -1;
    car.position.set(-88 + i * 22, 0, dir > 0 ? 41.7 : 45.3);
    car.rotation.y = dir > 0 ? 0 : Math.PI;
    scene.add(car);
    const z = dir > 0 ? 41.7 : 45.3;
    const collider = world.addCollider(car.position.x, z, 4.85, 2.25, 'Veículo em movimento', 0, 1.8, false);
    collider.dynamic = true;
    cars.push({ car, dir, z, speed: 4.5 + rnd() * 3.5, v: 0, collider, wheels: placeholderWheels, modelReady: false, placeholderBodyMaterial: bodyMat });
  });

  // Pedestres provisórios: são trocados por personagens rigados com animações
  // Walk/Walking dos próprios arquivos enviados, mantendo as mesmas rotas.
  const skins = [0xf0c8a0, 0xd8a47c, 0xa8724a, 0x7a4a30];
  const outfits = [0xb23a30, 0x2f5f9a, 0xe0c24a, 0x3a8a5a, 0x8a3f9a, 0xdedede, 0x3d3f44, 0xd9742a];
  const walkers = [];
  const pedestrianSpawnX = [-30, -23, -16, -9, -2, 5, 12, 19, 26, 33, -37, 40, -44, 47];
  for (let i = 0; i < pedestrianSpawnX.length; i++) {
    const g = new THREE.Group();
    const outfit = new THREE.MeshStandardMaterial({ color: outfits[i % outfits.length], roughness: 0.85 });
    const skin = new THREE.MeshStandardMaterial({ color: skins[i % skins.length], roughness: 0.8 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.9 });
    makeCylinder(g, 0.15, 0.17, 0.62, [0, 1.05, 0], outfit, 8);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), skin);
    head.position.y = 1.5;
    g.add(head);
    const legs = [];
    for (const lx of [-0.07, 0.07]) {
      const leg = new THREE.Group();
      leg.position.set(lx, 0.74, 0);
      makeBox(leg, [0.1, 0.72, 0.1], [0, -0.36, 0], pants);
      g.add(leg);
      legs.push(leg);
    }
    const dir = i % 2 === 0 ? 1 : -1;
    const z = i % 2 === 0 ? 39.65 : 47.35;
    g.position.set(pedestrianSpawnX[i], 0, z);
    g.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(g);
    walkers.push({ g, legs, dir, speed: 0.95 + rnd() * 0.5, phase: rnd() * 6, mixer: null, animatedModel: false });
  }

  // Carrega os modelos de forma assíncrona para não bloquear a inicialização
  // da pizzaria. Falhas individuais mantêm o veículo/personagem provisório.
  const peopleAssets = [
    modelAssetUrl('people/man-casual.glb'),
    modelAssetUrl('people/man-long-sleeves.glb'),
    modelAssetUrl('people/man-suit.glb'),
    modelAssetUrl('people/man-variant.glb'),
    modelAssetUrl('people/woman-casual.glb'),
    modelAssetUrl('people/woman-formal.glb'),
    modelAssetUrl('people/woman-adventurer.glb'),
    modelAssetUrl('people/punk.glb'),
    modelAssetUrl('people/business-man.glb'),
    modelAssetUrl('people/man.glb'),
  ];
  // Mesma ordem de peopleAssets.
  const peopleHeights = [4.72, 4.72, 4.72, 4.73, 5.2, 1.79, 1.79, 1.91, 1.8, 4.72];
  const vehicleAssets = [
    modelAssetUrl('vehicles/sedan.glb'),
    modelAssetUrl('vehicles/suv.glb'),
    modelAssetUrl('vehicles/police.glb'),
    modelAssetUrl('vehicles/taxi.glb'),
    modelAssetUrl('vehicles/sports.glb'),
    modelAssetUrl('city/van.glb'),
    modelAssetUrl('city/pickup.glb'),
    modelAssetUrl('city/bus.glb'),
    modelAssetUrl('vehicles/sedan-variant.glb'),
  ];
  // Um único GLB (Quaternius) com as cinco árvores, lado a lado.
  const treeAsset = modelAssetUrl('trees/quaternius-trees.glb');
  const loadAsset = (url) => loader.loadAsync(url).catch((error) => {
    console.warn(`Não foi possível carregar o modelo ${url}:`, error);
    return null;
  });

  // main.js espera esta promessa antes de liberar o botão de entrar.
  world.modelsReady = Promise.all([
    Promise.all(peopleAssets.map(loadAsset)),
    Promise.all(vehicleAssets.map(loadAsset)),
    loadAsset(treeAsset),
  ]).then(([people, vehicles, treePack]) => {
    people.forEach((asset, i) => {
      if (!asset) return;
      asset.modelHeight = peopleHeights[i];
      asset.modelKey = peopleAssets[i].split('/').pop().replace('.glb', '');
    });
    // O sistema de clientes reutiliza os mesmos GLBs já carregados para os pedestres.
    // Mantemos os assets originais em cache e clonamos apenas os esqueletos por NPC.
    // Uma malha por personagem em vez de uma por cor (ver characterBatch.js).
    people.forEach((asset) => { if (asset?.scene) { try { mergeCharacterMeshes(asset.scene); } catch (error) { console.warn('Fusão do personagem ignorada:', error); } } });
    world.peopleModelAssets = people.filter((asset) => asset?.scene);
    const validPeople = people.filter((asset) => asset?.scene && asset.animations?.length);
    if (validPeople.length) {
      walkers.forEach((walker, index) => {
        const asset = validPeople[index % validPeople.length];
        const walkClip = asset.animations.find((clip) => /walk|walking/i.test(clip.name));
        // Se o arquivo não possuir caminhada, conserva o pedestre provisório visível.
        if (!walkClip) return;

        const character = cloneSkeleton(asset.scene);
        character.name = `Pedestre animado ${index + 1}`;
        // Altura real de cada arquivo (pose caminhando, com os ossos aplicados).
        // É fixa para não depender da caixa calculada em modelos com esqueleto,
        // que pode deixar o personagem minúsculo ou fora do lugar.
        // Os pés já ficam em y = 0, então não é preciso reposicionar.
        character.scale.multiplyScalar(1.72 / asset.modelHeight);

        character.traverse((node) => {
          if (!node.isMesh) return;
          node.visible = true;
          node.castShadow = true;
          node.receiveShadow = false;
          // Skinned meshes podem ter bounds de bind-pose pequenos; evita sumirem
          // pelo frustum culling enquanto a animação move os ossos.
          node.frustumCulled = false;
          if (node.material) {
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((material) => { material.needsUpdate = true; });
          }
        });

        const visual = new THREE.Group();
        visual.name = `Pedestre ${index + 1}`;
        visual.add(character);
        visual.position.copy(walker.g.position);
        visual.rotation.y = walker.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        visual.visible = true;
        // O pedestre provisório possui geometrias e materiais exclusivos. Ao
        // substituí-lo pelo GLB, libera esses recursos em vez de só removê-lo
        // da cena e deixar buffers órfãos no renderer.
        disposeObjectResources(walker.g);
        scene.remove(walker.g);
        scene.add(visual);
        walker.g = visual;
        walker.legs = [];
        walker.mixer = new THREE.AnimationMixer(character);
        const action = walker.mixer.clipAction(walkClip);
        action.reset();
        action.setEffectiveTimeScale(1);
        action.setEffectiveWeight(1);
        action.play();
        walker.animatedModel = true;
      });
      console.info(`Pedestres 3D carregados: ${validPeople.length} modelos.`);
    } else {
      console.warn('Nenhum modelo de pedestre foi carregado. Os personagens provisórios permanecem na cena.');
    }

    vehicles.forEach((asset, index) => {
      if (!asset || !cars[index]) return;
      const vehicle = cloneSkeleton(asset.scene);
      vehicle.name = `Veículo GLB ${index + 1}`;
      const bounds = new THREE.Box3().setFromObject(vehicle);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const horizontalLength = Math.max(size.x, size.z, 0.001);
      const length = { 5: 4.4, 6: 4.8, 7: 7.6 }[index] || 4.45;
      const scale = length / horizontalLength;
      vehicle.scale.setScalar(scale);
      vehicle.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
      vehicle.updateMatrixWorld(true);
      const wheelPivots = createWheelSpinPivots(vehicle);
      vehicle.traverse((node) => {
        if (!node.isMesh) return;
        node.castShadow = true;
        node.receiveShadow = true;
      });

      const carState = cars[index];
      carState.car.clear();
      carState.placeholderBodyMaterial?.dispose();
      carState.placeholderBodyMaterial = null;
      carState.car.add(vehicle);
      carState.half = length / 2 + 0.2;
      carState.car.rotation.y = carState.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      carState.wheels = wheelPivots;
      carState.wheelRadius = Math.max(0.22, Math.min(0.42, size.y * scale * 0.25));
      carState.modelReady = true;
    });

    // As geometrias de fallback são compartilhadas entre todos os carros, e
    // os quatro materiais comuns só ficam sem usuários quando TODOS os GLBs
    // foram carregados. Em caso de falha, os veículos provisórios restantes
    // continuam funcionando e mantêm esses recursos vivos.
    if (cars.length && cars.every((car) => car.modelReady)) {
      [glassDark, wheelMat, headMat, tailMat].forEach((material) => material.dispose());
      Object.values(CAR_GEO).forEach((geometry) => geometry.dispose());
    }

    const validTrees = prepareTreeSpecies(treePack);
    if (validTrees.length) {
      treeLocations.forEach((location, index) => {
        // Geometrias e materiais são compartilhados entre os clones.
        const tree = validTrees[location.species % validTrees.length].clone();
        tree.name = `Árvore GLB ${index + 1}`;
        tree.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(tree);
        const size = bounds.getSize(new THREE.Vector3());
        if (!Number.isFinite(size.y) || size.y < 0.15) return;

        // A NormalTree_5 é baixa e larga: fica menor para não invadir a calçada.
        const height = location.targetHeight * 1.2 * (/_5$/.test(validTrees[location.species % validTrees.length].name) ? 0.8 : 1);
        const scale = height / size.y;
        tree.scale.multiplyScalar(scale);
        tree.updateMatrixWorld(true);
        const scaledBounds = new THREE.Box3().setFromObject(tree);
        tree.position.y -= scaledBounds.min.y;
        tree.updateMatrixWorld(true);
        tree.traverse((node) => {
          if (!node.isMesh) return;
          node.castShadow = true;
          node.receiveShadow = true;
        });

        const placement = new THREE.Group();
        placement.name = `Árvore urbana ${index + 1}`;
        placement.position.set(location.x, location.y || 0, location.z);
        placement.rotation.y = (rnd() - 0.5) * Math.PI * 2;
        placement.add(tree);
        scene.add(placement);
        if (location.potted) return;

        const colliderWidth = THREE.MathUtils.clamp(size.x * scale * 0.58, 0.7, 1.55);
        const colliderDepth = THREE.MathUtils.clamp(size.z * scale * 0.58, 0.7, 1.55);
        world.addCollider(
          location.x,
          location.z,
          colliderWidth,
          colliderDepth,
          'Árvore 3D',
          0,
          height,
          false,
        );
      });
      console.info(`Árvores 3D carregadas: ${treeLocations.length} instâncias.`);
    } else {
      console.warn('Os modelos de árvores não foram carregados. Verifique os arquivos em assets/models/trees/.');
    }
  }).catch((error) => console.warn('Falha ao preparar os modelos urbanos:', error));

  // Pedestres percorrem somente as calçadas da rua frontal e a praça.
  world.walkers = walkers;
  let streetCullAccumulator = STREET_CULL_INTERVAL;
  let streetFrustumReady = false;
  updaters.push((delta, time, playerPosition) => {
    const dt = Math.min(delta, 0.05);
    streetCullAccumulator += dt;
    const refreshStreetCulling = streetCullAccumulator >= STREET_CULL_INTERVAL;
    if (refreshStreetCulling) {
      streetCullAccumulator %= STREET_CULL_INTERVAL;
      const camera = world.camera;
      if (camera) {
        // Atualização apenas da câmera: não percorre a cena inteira.
        camera.updateMatrixWorld();
        streetViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        streetFrustum.setFromProjectionMatrix(streetViewProjection);
        streetFrustumReady = true;
        for (const walker of walkers) {
          const position = walker.g.position;
          streetBounds.center.set(position.x, position.y + 0.9, position.z);
          streetBounds.radius = 1.35;
          walker.inView = streetFrustum.intersectsSphere(streetBounds);
          // A invisibilidade só afeta a renderização; rotas, colisões e posições
          // continuam sendo simuladas normalmente.
          walker.g.visible = walker.inView;
        }
        for (const car of cars) {
          streetBounds.center.set(car.car.position.x, 1.0, car.z);
          streetBounds.radius = Math.max(4.5, (car.half || 2.45) + 2.0);
          car.inView = streetFrustum.intersectsSphere(streetBounds);
        }
      } else {
        streetFrustumReady = false;
        for (const walker of walkers) { walker.inView = true; walker.g.visible = true; }
        for (const car of cars) car.inView = true;
      }
    }
    // Ciclo simples de semáforos: verde, amarelo e vermelho para a travessia.
    const signalPhase = time % 24;
    const activeLight = signalPhase < 13 ? 2 : signalPhase < 15 ? 1 : 0;
    red.emissiveIntensity = activeLight === 0 ? 1.9 : 0.08;
    amber.emissiveIntensity = activeLight === 1 ? 1.7 : 0.06;
    green.emissiveIntensity = activeLight === 2 ? 1.65 : 0.06;
    // Se o jogador está na rua, os carros que se aproximam da faixa param.
    const crossing = playerPosition && playerPosition.z > 39.5 && playerPosition.z < 47.5 && Math.abs(playerPosition.x) < 6;
    for (const c of cars) {
      const ahead = (0 - c.car.position.x) * c.dir; // distância até a faixa na direção do carro
      const pedestrianStop = crossing && ahead > 6.8 && ahead < 22;
      const redStop = activeLight === 0 && ahead > 6.8 && ahead < 22;
      const amberStop = activeLight === 1 && ahead > 9 && ahead < 13;
      // Desacelera até parar antes da linha de retenção, sem invadir a faixa.
      let targetSpeed = pedestrianStop || redStop || amberStop
        ? Math.min(c.speed, Math.max(0, (ahead - 7.6) * 0.8))
        : c.speed;

      // Mantém distância dos veículos à frente na mesma faixa e sentido.
      for (const other of cars) {
        if (other === c || other.dir !== c.dir || Math.abs(other.z - c.z) > 0.2) continue;
        let gap = (other.car.position.x - c.car.position.x) * c.dir;
        if (gap < 0) gap += 200;
        const extra = (c.half || 2.45) + (other.half || 2.45) - 4.9;
        if (gap > 0 && gap < 10 + extra) {
          const follow = Math.max(0, other.v * THREE.MathUtils.clamp((gap - extra - 3) / 7, 0, 1));
          targetSpeed = Math.min(targetSpeed, follow);
        }
      }

      // Freia se o jogador estiver logo à frente, mesmo já em cima da faixa.
      let inFront = false;
      if (playerPosition && Math.abs(playerPosition.z - c.z) < 1.6) {
        const gap = (playerPosition.x - c.car.position.x) * c.dir;
        inFront = gap > 0 && gap < 3.05 + (c.half || 2.45);
      }
      if (inFront) { targetSpeed = 0; c.v = 0; }

      c.v = THREE.MathUtils.damp(c.v, targetSpeed, 3.2, dt);
      c.car.position.x += c.dir * c.v * dt;
      if (c.car.position.x > 100) c.car.position.x = -100;
      else if (c.car.position.x < -100) c.car.position.x = 100;
      c.collider.minX = c.car.position.x - (c.half || 2.45);
      c.collider.maxX = c.car.position.x + (c.half || 2.45);
      c.collider.minZ = c.z - 1.15;
      c.collider.maxZ = c.z + 1.15;
      // Giro físico das rodas independentes, proporcional à velocidade real.
      // Fora da câmera, acumula o giro e aplica tudo quando o veículo reaparece.
      const radius = c.wheelRadius || 0.34;
      const wheelStep = -(c.dir * c.v * dt) / radius;
      if (!streetFrustumReady || c.inView) {
        const totalStep = wheelStep + (c.pendingWheelStep || 0);
        for (const wheel of c.wheels || []) wheel.rotation.x += totalStep;
        c.pendingWheelStep = 0;
      } else {
        c.pendingWheelStep = ((c.pendingWheelStep || 0) + wheelStep) % TAU;
      }
    }
    for (const w of walkers) {
      w.lane ??= w.g.position.z;
      // Alguém logo à frente (outro pedestre ou o jogador): abre para o lado e reduz.
      let ahead = null;
      let nearbyWalker = false;
      for (const other of walkers) {
        if (other === w) continue;
        const dx = other.g.position.x - w.g.position.x;
        const dz = other.g.position.z - w.g.position.z;
        const gap = dx * w.dir;
        if (gap > 0 && gap < 1.3 && Math.abs(dz) < .5) ahead = other.g.position;
        if (Math.abs(dx) < 1.4 && Math.abs(other.g.position.z - w.lane) < .45) nearbyWalker = true;
      }
      if (playerPosition) {
        const gap = (playerPosition.x - w.g.position.x) * w.dir;
        if (gap > -.6 && gap < 1.3 && Math.abs(playerPosition.z - w.lane) < .9) ahead = playerPosition;
      }
      if (ahead) w.side = ahead.z >= w.lane ? -.55 : .55;
      else if (!nearbyWalker) w.side = 0;
      w.g.position.z = THREE.MathUtils.damp(w.g.position.z, w.lane + (w.side || 0), 3, dt);
      w.g.position.x += w.dir * w.speed * dt * (ahead && Math.abs(ahead.z - w.g.position.z) < .4 ? .25 : 1);
      if (w.g.position.x > 80) w.g.position.x = -80;
      else if (w.g.position.x < -80) w.g.position.x = 80;
      if (w.mixer) {
        const dx = playerPosition ? playerPosition.x - w.g.position.x : 0;
        const dz = playerPosition ? playerPosition.z - w.g.position.z : 0;
        const nearPlayer = !playerPosition || dx * dx + dz * dz < 38 * 38;
        w.pending = Math.min(0.25, (w.pending || 0) + dt);
        // Perto e visível: animação integral. Longe: ~10 Hz. Fora da câmera:
        // ~4 Hz, mantendo uma pequena folga para a pose não saltar ao reaparecer.
        if (!streetFrustumReady || (w.inView && nearPlayer)) {
          w.mixer.update(w.pending); w.pending = 0;
        } else {
          const interval = w.inView ? 0.1 : 0.25;
          if (w.pending >= interval) { w.mixer.update(w.pending); w.pending = 0; }
        }
      } else if (w.legs.length >= 2 && (!streetFrustumReady || w.inView)) {
        const swing = Math.sin(time * 6 * w.speed + w.phase) * 0.5;
        w.legs[0].rotation.x = swing;
        w.legs[1].rotation.x = -swing;
        w.g.position.y = Math.abs(Math.sin(time * 6 * w.speed + w.phase)) * 0.025;
      }
    }
  });
}
