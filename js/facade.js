import { addPlant } from './plants.js';
import * as THREE from 'three';
import { makeBox, makeCylinder } from './utils.js';
import { createArmLamp, createWallSconce } from './decor.js';
import { buildPizza } from './pizzaModel.js';

// Geometria compartilhada da fachada (parede do fundo do salão, voltada para o pátio).
export const FACADE = {
  z: 13.5,
  doorHalf: 2.2,       // a abertura central vai de -2.2 a +2.2 em X
  doorHeight: 2.65,
  wallTop: 3.35,
  window: { x0: -4.4, x1: -2.8, y0: 0.9, y1: 2.4 },
};

const FZ = FACADE.z + 0.11; // face externa da parede

function drawTexture(width, height, draw, { aniso = 8, repeat = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = aniso;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  return texture;
}

function pizzaEmblem(radius) {
  const crust = new THREE.MeshStandardMaterial({ color: 0xd9984c, roughness: 0.82 });
  const sauce = new THREE.MeshStandardMaterial({ color: 0xb72e20, roughness: 0.9 });
  const cheese = new THREE.MeshStandardMaterial({ color: 0xf5d778, roughness: 0.72 });
  const pepperoni = new THREE.MeshStandardMaterial({ color: 0x9f2e22, roughness: 0.74 });
  const olive = new THREE.MeshStandardMaterial({ color: 0x303c22, roughness: 0.82 });
  const basil = new THREE.MeshStandardMaterial({ color: 0x47743b, roughness: 0.82 });
  // O corpo da pizza fica no eixo Y e é girado para que o eixo aponte para +Z.
  const face = new THREE.Group();
  face.rotation.x = Math.PI / 2;
  const s = radius;
  makeCylinder(face, s, s, 0.11 * s, [0, 0, 0], crust, 48);
  makeCylinder(face, s * 0.91, s * 0.91, 0.03 * s, [0, 0.07 * s, 0], sauce, 48);
  makeCylinder(face, s * 0.84, s * 0.84, 0.03 * s, [0, 0.09 * s, 0], cheese, 48);
  for (const [x, z, r] of [[-0.43, -0.33, 0.115], [-0.08, -0.52, 0.12], [0.32, -0.39, 0.11], [0.48, 0.02, 0.12], [0.18, 0.4, 0.11], [-0.27, 0.42, 0.12], [-0.53, 0.1, 0.105], [0.02, 0.05, 0.12]]) {
    makeCylinder(face, r * s * 1.1, r * s * 1.1, 0.025 * s, [x * s, 0.115 * s, z * s], pepperoni, 16);
  }
  for (const [x, z] of [[-0.26, -0.08], [0.3, 0.18], [-0.02, 0.48], [0.52, -0.23], [-0.47, 0.3]]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1 * s, 10, 8), basil);
    leaf.scale.set(0.48, 0.18, 1.35);
    leaf.position.set(x * s, 0.13 * s, z * s);
    leaf.rotation.y = x * 2;
    face.add(leaf);
  }
  for (const [x, z] of [[-0.1, -0.3], [0.4, 0.3], [-0.42, 0.02], [0.08, 0.52]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05 * s, 0.016 * s, 6, 12), olive);
    ring.position.set(x * s, 0.14 * s, z * s);
    ring.rotation.x = -Math.PI / 2;
    face.add(ring);
  }
  const spin = new THREE.Group();
  spin.add(face);
  return spin;
}

export function createFacade(world) {
  const scene = world.scene;
  const { plaster, woodDark, woodLight, wood, blackMetal, metal, red, cream, green } = world.materials;
  const updaters = [];

  const stone = new THREE.MeshStandardMaterial({ color: 0x5a4a40, roughness: 0.96 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc7b48f, roughness: 0.88 });
  const darkFrame = new THREE.MeshStandardMaterial({ color: 0x2b1b14, roughness: 0.7 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd7a05a, metalness: 0.45, roughness: 0.34, emissive: 0x5a2b0a, emissiveIntensity: 0.5 });
  const neon = new THREE.MeshStandardMaterial({ color: 0xffa14f, emissive: 0xff571d, emissiveIntensity: 2.6, roughness: 0.3 });
  const warmLed = new THREE.MeshStandardMaterial({ color: 0xffe0a8, emissive: 0xffa040, emissiveIntensity: 2.2 });
  const brickAccent = new THREE.MeshStandardMaterial({ color: 0x8b5140, roughness: 0.94 });

  // --- Base de pedra, pilastres e molduras do vão ---------------------------
  for (const side of [-1, 1]) {
    makeBox(scene, [2.9, 0.46, 0.3], [side * 3.65, 0.23, FZ + 0.04], stone);
    makeBox(scene, [0.34, 3.4, 0.4], [side * 4.95, 1.7, FZ + 0.09], trimMat);
    makeBox(scene, [0.46, 0.14, 0.52], [side * 4.95, 3.42, FZ + 0.14], trimMat);
    makeBox(scene, [0.46, 0.14, 0.52], [side * 4.95, 0.07, FZ + 0.14], stone);
    // Colunas que emolduram a porta automática
    makeBox(scene, [0.3, 3.4, 0.36], [side * 2.36, 1.7, FZ + 0.07], woodDark);
    makeBox(scene, [0.4, 0.1, 0.46], [side * 2.36, 3.42, FZ + 0.12], gold);
  }
  makeBox(scene, [4.7, 0.34, 0.34], [0, 3.17, FZ + 0.05], woodDark, 'Verga da entrada');

  // Faixas de tijolo aparente e frisos laterais dão acabamento arquitetônico
  // à parede externa sem alterar a abertura, a porta automática ou colisões.
  for (const side of [-1, 1]) {
    makeBox(scene, [0.28, 2.65, 0.16], [side * 4.55, 1.68, FZ + 0.13], brickAccent, 'Faixa de tijolo da fachada');
    for (let y = 0.48; y < 3.0; y += 0.42) {
      makeBox(scene, [0.3, 0.025, 0.18], [side * 4.55, y, FZ + 0.22], trimMat);
    }
    makeBox(scene, [0.46, 0.08, 0.32], [side * 4.55, 3.08, FZ + 0.16], gold);
    // Arandela externa estilo lanterna, com placa, braço e vidro quente.
    createWallSconce(scene, side * 4.08, 2.45, FZ, { scale: 0.55 });
    const wallLamp = new THREE.PointLight(0xffc27b, 1.8, 4.5, 2);
    wallLamp.position.set(side * 4.08, 2.45, FZ + 0.55);
    scene.add(wallLamp);
  }

  // --- Cornija, platibanda e letreiro --------------------------------------
  makeBox(scene, [10.6, 0.24, 0.55], [0, 3.45, 13.72], trimMat, 'Cornija');
  makeBox(scene, [10.3, 2.38, 0.28], [0, 4.76, 13.72], plaster, 'Platibanda');
  makeBox(scene, [10.64, 0.16, 0.5], [0, 6.03, 13.72], trimMat, 'Capa da platibanda');
  makeBox(scene, [10.0, 0.04, 0.04], [0, 3.31, 14.0], warmLed);

  const boardW = 6.7;
  const boardH = 1.9;
  const boardY = 4.76;
  const boardZ = 13.9;
  makeBox(scene, [boardW + 0.3, boardH + 0.3, 0.14], [0, boardY, boardZ], darkFrame, 'Moldura do letreiro');
  makeBox(scene, [boardW + 0.1, boardH + 0.1, 0.06], [0, boardY, boardZ + 0.05], gold);

  // Letreiro limpo: fundo escuro liso, nome grande com brilho suave e uma única linha de apoio.
  const signTexture = drawTexture(1536, 436, (g, w, h) => {
    g.fillStyle = '#21140e';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(255,138,61,.55)';
    g.shadowBlur = 22;
    const letters = g.createLinearGradient(0, 90, 0, 250);
    letters.addColorStop(0, '#fff0c8');
    letters.addColorStop(1, '#ffc27a');
    g.fillStyle = letters;
    g.font = 'bold 190px Georgia, serif';
    g.fillText('OLD PIZZA’S', w / 2, 190);
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(243,216,173,.85)';
    g.font = 'bold 46px Arial, sans-serif';
    if ('letterSpacing' in g) g.letterSpacing = '16px';
    g.fillText('DESDE 1998', w / 2, 345);
  });
  const signFace = new THREE.Mesh(
    new THREE.PlaneGeometry(boardW - 0.2, boardH - 0.2),
    new THREE.MeshStandardMaterial({ map: signTexture, emissive: 0xffffff, emissiveMap: signTexture, emissiveIntensity: 0.8, roughness: 0.55, metalness: 0, toneMapped: false }),
  );
  signFace.position.set(0, boardY, boardZ + 0.09);
  scene.add(signFace);

  // Pizzas giratórias nas pontas da platibanda: o mesmo modelo 3D da tela inicial.
  const emblems = [];
  for (const side of [-1, 1]) {
    const holder = new THREE.Group();
    holder.position.set(side * 4.12, boardY, 13.98);
    const spin = buildPizza();
    spin.scale.setScalar(0.4);
    holder.add(spin);
    scene.add(holder);
    emblems.push({ spin, dir: side });
  }

  // Refletores da placa: base parafusada, haste com cotovelos, garfo, cabeça com aletas,
  // viseira, lente acesa, cabo preso à haste e um SpotLight apontado para o letreiro.
  const lampMetal = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, metalness: 0.75, roughness: 0.38 });
  const lampTrim = new THREE.MeshStandardMaterial({ color: 0x8f8a80, metalness: 0.85, roughness: 0.3 });
  const lampInner = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, metalness: 0.95, roughness: 0.18, side: THREE.DoubleSide });
  const lampLens = new THREE.MeshStandardMaterial({ color: 0xfff2d2, emissive: 0xffc46e, emissiveIntensity: 3.2, roughness: 0.2 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.8 });
  const spotLights = [];
  const ARM = 0.85;
  for (const x of [-2.0, 2.0]) {
    const fixture = new THREE.Group();
    fixture.position.set(x, 6.11, 13.76);
    fixture.name = 'Refletor do letreiro';
    scene.add(fixture);
    const part = (geometry, material, [px, py, pz], rotation = null) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(px, py, pz);
      if (rotation) mesh.rotation.set(...rotation);
      mesh.castShadow = true;
      fixture.add(mesh);
      return mesh;
    };
    // Base com 4 parafusos, haste, cotovelos e braço projetado para frente.
    part(new THREE.BoxGeometry(0.28, 0.035, 0.22), lampMetal, [0, 0.0175, 0]);
    for (const bx of [-0.1, 0.1]) for (const bz of [-0.075, 0.075]) {
      part(new THREE.CylinderGeometry(0.014, 0.014, 0.014, 8), lampTrim, [bx, 0.042, bz]);
    }
    part(new THREE.CylinderGeometry(0.03, 0.036, 0.06, 12), lampMetal, [0, 0.065, 0]);
    part(new THREE.CylinderGeometry(0.026, 0.026, 0.3, 12), lampMetal, [0, 0.21, 0]);
    part(new THREE.SphereGeometry(0.045, 14, 10), lampMetal, [0, 0.36, 0]);
    part(new THREE.CylinderGeometry(0.022, 0.022, ARM, 12), lampMetal, [0, 0.36, ARM / 2], [Math.PI / 2, 0, 0]);
    part(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 12), lampTrim, [0, 0.36, ARM * 0.42], [Math.PI / 2, 0, 0]);
    part(new THREE.SphereGeometry(0.04, 14, 10), lampMetal, [0, 0.36, ARM]);
    // Garfo em U que segura a cabeça.
    const headY = 0.2;
    part(new THREE.CylinderGeometry(0.016, 0.016, 0.1, 8), lampMetal, [0, 0.32, ARM]);
    part(new THREE.BoxGeometry(0.36, 0.022, 0.034), lampMetal, [0, 0.27, ARM]);
    for (const s of [-1, 1]) {
      part(new THREE.BoxGeometry(0.022, 0.17, 0.034), lampMetal, [s * 0.18, headY + 0.01, ARM]);
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.026, 14), lampTrim, [s * 0.185, headY, ARM], [0, 0, Math.PI / 2]);
    }
    // Cabeça (eixo +Z = direção da luz, ajustada com lookAt).
    const head = new THREE.Group();
    head.position.set(0, headY, ARM);
    fixture.add(head);
    const headPart = (geometry, material, [px, py, pz], rotation = null) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(px, py, pz);
      if (rotation) mesh.rotation.set(...rotation);
      mesh.castShadow = true;
      head.add(mesh);
      return mesh;
    };
    headPart(new THREE.CylinderGeometry(0.135, 0.086, 0.27, 24), lampMetal, [0, 0, 0], [Math.PI / 2, 0, 0]);
    headPart(new THREE.TorusGeometry(0.138, 0.014, 8, 28), lampTrim, [0, 0, 0.135]);
    headPart(new THREE.CylinderGeometry(0.118, 0.042, 0.1, 20, 1, true), lampInner, [0, 0, 0.085], [Math.PI / 2, 0, 0]);
    headPart(new THREE.SphereGeometry(0.042, 12, 10), lampLens, [0, 0, 0.05]);
    headPart(new THREE.CircleGeometry(0.122, 28), lampLens, [0, 0, 0.134]);
    headPart(new THREE.CylinderGeometry(0.092, 0.092, 0.03, 20), lampTrim, [0, 0, -0.145], [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 4; k++) {
      headPart(new THREE.CylinderGeometry(0.143 - k * 0.012, 0.143 - k * 0.012, 0.012, 24), lampTrim, [0, 0, -0.03 - k * 0.032], [Math.PI / 2, 0, 0]);
    }
    // Viseira (tampa em cima e abas laterais).
    headPart(new THREE.BoxGeometry(0.3, 0.012, 0.15), lampMetal, [0, 0.158, 0.2]);
    for (const s of [-1, 1]) headPart(new THREE.BoxGeometry(0.012, 0.11, 0.15), lampMetal, [s * 0.15, 0.1, 0.2]);
    // Cabo preto acompanhando o braço e descendo pela haste.
    const cable = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, headY - 0.02, ARM - 0.18), new THREE.Vector3(0.035, 0.33, ARM * 0.6),
      new THREE.Vector3(0.04, 0.33, 0.12), new THREE.Vector3(0.05, 0.2, 0.03), new THREE.Vector3(0.06, 0.04, 0.02),
    ]);
    fixture.add(new THREE.Mesh(new THREE.TubeGeometry(cable, 24, 0.008, 6), cableMat));

    // A luz de verdade: cone quente apontado para o centro do letreiro.
    const spot = new THREE.SpotLight(0xffc98a, 7, 9, 0.78, 0.85, 1);
    const lens = new THREE.Vector3();
    head.updateWorldMatrix(true, false);
    head.getWorldPosition(lens);
    const aim = new THREE.Vector3(x * 0.35, boardY - 0.15, boardZ + 0.1);
    head.lookAt(aim);
    head.updateWorldMatrix(true, false);
    const forward = new THREE.Vector3(0, 0, 0.16).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    spot.position.copy(lens).add(forward);
    spot.target.position.copy(aim);
    spot.userData.nightBoost = true; // o ciclo do dia deixa o refletor mais forte ao anoitecer
    scene.add(spot, spot.target);
    spotLights.push(spot);

    // Um respiro de luz difusa para a entrada, como antes.
    const spill = new THREE.PointLight(0xffb26a, 3, 8, 2);
    spill.position.set(x * 0.8, boardY - 0.3, boardZ + 1.4);
    scene.add(spill);
  }

  // --- Toldo listrado sobre a entrada ---------------------------------------
  const stripeTexture = drawTexture(512, 128, (g, w, h) => {
    for (let i = 0; i < 16; i++) {
      g.fillStyle = i % 2 ? '#f1e7d2' : '#b5382b';
      g.fillRect((i * w) / 16, 0, w / 16 + 1, h);
    }
    const shade = g.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,.28)');
    shade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
  });
  const valanceTexture = drawTexture(512, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      g.fillStyle = i % 2 ? '#f1e7d2' : '#b5382b';
      g.fillRect((i * w) / 16, 0, w / 16 + 1, h - 22);
      g.beginPath();
      g.arc(((i + 0.5) * w) / 16, h - 22, w / 32, 0, Math.PI);
      g.fill();
    }
  });
  const tilt = 0.25;
  const awningW = 5.9;
  const awningL = 1.75;
  const awningTop = new THREE.Mesh(
    new THREE.PlaneGeometry(awningW, awningL),
    new THREE.MeshStandardMaterial({ map: stripeTexture, side: THREE.DoubleSide, roughness: 0.9 }),
  );
  awningTop.rotation.x = Math.PI / 2 + tilt;
  awningTop.position.set(0, 3.1 - (Math.sin(tilt) * awningL) / 2, FZ + (Math.cos(tilt) * awningL) / 2);
  awningTop.castShadow = true;
  scene.add(awningTop);
  const valance = new THREE.Mesh(
    new THREE.PlaneGeometry(awningW, 0.32),
    new THREE.MeshStandardMaterial({ map: valanceTexture, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.9 }),
  );
  valance.position.set(0, 3.1 - Math.sin(tilt) * awningL - 0.16, FZ + Math.cos(tilt) * awningL);
  scene.add(valance);
  for (const side of [-1, 1]) {
    const rod = makeCylinder(scene, 0.025, 0.025, awningL + 0.1, [side * (awningW / 2 - 0.05), 3.1 - (Math.sin(tilt) * awningL) / 2 - 0.03, FZ + (Math.cos(tilt) * awningL) / 2], metal, 8);
    rod.rotation.x = Math.PI / 2 + tilt;
  }
  const entryLight = new THREE.PointLight(0xffc27a, 5, 6.5, 2);
  entryLight.position.set(0, 2.55, FZ + 1.5);
  scene.add(entryLight);

  // --- Lanternas de parede ao lado da porta ---------------------------------
  for (const side of [-1, 1]) {
    const x = side * 2.36;
    makeBox(scene, [0.05, 0.05, 0.3], [x, 2.35, FZ + 0.3], blackMetal);
    makeBox(scene, [0.2, 0.05, 0.2], [x, 2.55, FZ + 0.4], blackMetal);
    makeBox(scene, [0.15, 0.24, 0.15], [x, 2.38, FZ + 0.4], warmLed);
    makeBox(scene, [0.2, 0.05, 0.2], [x, 2.2, FZ + 0.4], blackMetal);
  }

  // --- Janela da esquerda -----------------------------------------------------
  const win = FACADE.window;
  const wcx = (win.x0 + win.x1) / 2;
  const wcy = (win.y0 + win.y1) / 2;
  const ww = win.x1 - win.x0;
  const wh = win.y1 - win.y0;
  const windowGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(ww, wh),
    new THREE.MeshStandardMaterial({ color: 0x9cc6cf, metalness: 0.2, roughness: 0.06, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
  );
  windowGlass.position.set(wcx, wcy, FACADE.z);
  scene.add(windowGlass);
  makeBox(scene, [ww + 0.16, 0.09, 0.26], [wcx, win.y1 + 0.02, FACADE.z + 0.02], darkFrame);
  makeBox(scene, [ww + 0.16, 0.09, 0.26], [wcx, win.y0 - 0.02, FACADE.z + 0.02], darkFrame);
  for (const x of [win.x0, win.x1]) makeBox(scene, [0.09, wh, 0.26], [x, wcy, FACADE.z + 0.02], darkFrame);
  makeBox(scene, [0.05, wh, 0.12], [wcx, wcy, FACADE.z], darkFrame);
  makeBox(scene, [ww, 0.05, 0.12], [wcx, wcy + 0.15, FACADE.z], darkFrame);
  makeBox(scene, [ww + 0.34, 0.07, 0.4], [wcx, win.y0 - 0.1, FZ + 0.12], trimMat, 'Peitoril');
  makeBox(scene, [ww + 0.3, 0.12, 0.36], [wcx, win.y1 + 0.12, FZ + 0.1], trimMat, 'Verga da janela');

  // Adesivo dourado na vidraça e neon "ABERTO" visto de fora.
  const decalTexture = drawTexture(768, 256, (g, w) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f2c577';
    g.shadowColor = 'rgba(0,0,0,.45)';
    g.shadowBlur = 6;
    g.font = '30px Georgia, serif';
    g.fillText('DESDE 1998', w / 2, 46);
    g.font = 'bold 112px Georgia, serif';
    g.fillText('PIZZARIA', w / 2, 128);
    g.font = '34px Georgia, serif';
    g.fillText('FORNO A LENHA', w / 2, 208);
  });
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.4), new THREE.MeshBasicMaterial({ map: decalTexture, transparent: true, toneMapped: false }));
  decal.position.set(wcx, win.y0 + 0.32, FACADE.z + 0.075);
  scene.add(decal);

  const openMaterial = new THREE.MeshBasicMaterial({
    map: drawTexture(512, 192, (g, w, h) => {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 120px Arial, sans-serif';
      g.shadowColor = '#ff2a2a';
      g.shadowBlur = 30;
      g.strokeStyle = '#ff5a4a';
      g.lineWidth = 8;
      g.strokeText('ABERTO', w / 2, h / 2);
      g.fillStyle = '#fff0ec';
      g.fillText('ABERTO', w / 2, h / 2);
    }),
    transparent: true,
    toneMapped: false,
  });
  const openSign = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.32), openMaterial);
  openSign.position.set(wcx, win.y1 - 0.34, FACADE.z - 0.12);
  scene.add(openSign);

  // Jardineira sob a janela
  const flowerBox = new THREE.Group();
  flowerBox.position.set(wcx, 0, FZ + 0.32);
  makeBox(flowerBox, [ww + 0.1, 0.26, 0.34], [0, 0.66, 0], woodLight);
  makeBox(flowerBox, [ww + 0.06, 0.04, 0.3], [0, 0.8, 0], new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1 }));
  for (const bx of [-0.65, 0.65]) makeBox(flowerBox, [0.06, 0.5, 0.06], [bx, 0.4, -0.1], darkFrame);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6a34, roughness: 1 });
  const petals = [0xd8362f, 0xf2c14a, 0xe8789a, 0xf4efe6].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  for (let i = 0; i < 9; i++) {
    const x = -ww / 2 + 0.14 + (i * (ww - 0.28)) / 8;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), leafMat);
    leaf.scale.set(1.2, 0.8, 1);
    leaf.position.set(x, 0.88, (i % 2 ? 0.05 : -0.05));
    flowerBox.add(leaf);
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), petals[i % petals.length]);
    flower.position.set(x + 0.03, 0.98 + (i % 3) * 0.03, (i % 2 ? 0.07 : -0.03));
    flowerBox.add(flower);
  }
  scene.add(flowerBox);
  world.addCollider(wcx, FZ + 0.32, ww + 0.1, 0.38, 'Jardineira da janela', 0, 1.0, false);

  // Vasos altos nos cantos da fachada
  for (const side of [-1, 1]) {
    const x = side * 4.4;
    addPlant(scene, 'yucca', [x, 0, 14.42], 1.6, 0.60);
    world.addCollider(x, 14.42, 0.60, 0.60, 'Vaso da fachada', 0, 1.6, false);
  }

  // --- Animações ----------------------------------------------------------------
  updaters.push((delta, time) => {
    for (const e of emblems) e.spin.rotation.z += delta * 0.55 * e.dir;
    openMaterial.opacity = 0.92 + Math.sin(time * 3.1) * 0.06 + (Math.sin(time * 19) > 0.985 ? -0.4 : 0);
  });

  return {
    update(delta, time) {
      for (const fn of updaters) fn(delta, time);
    },
  };
}
