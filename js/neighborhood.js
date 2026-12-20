import * as THREE from 'three';
import { makeRng } from './sky.js';

/**
 * Bairro em volta da pizzaria: sobrados ao lado e atrás do terreno, calçadas e
 * muros. Tudo fica fora da área acessível, então não muda colisões nem caminhos.
 * Os detalhes repetidos são instâncias (poucas chamadas de desenho).
 */
export function buildNeighborhood(scene, { facadeTiles, shopMaterials, facadeBox }) {
  let rnd = makeRng(77031);
  const roof = new THREE.MeshStandardMaterial({ color: 0x4a4644, roughness: 1 });
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const parts = new Map(); // cor -> lista de matrizes
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  let dry = false; // true: o prédio é "simulado" (mantém a sequência aleatória) mas não é desenhado
  const box = (color, sx, sy, sz, x, y, z, tilt = 0) => {
    if (dry) return;
    quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
    matrix.compose(new THREE.Vector3(x, y, z), quaternion, new THREE.Vector3(sx, sy, sz));
    if (!parts.has(color)) parts.set(color, []);
    parts.get(color).push(matrix.clone());
  };

  const tints = [0xd9b08c, 0xc98f74, 0xcfc0a4, 0xa9b5a0, 0xb9a3b0, 0xd7c49a, 0x9fb0bd];
  const styles = ['apartment', 'brick', 'apartment', 'modern'];
  const facades = new Map();
  const facadeMaterial = (style, tint) => {
    const key = `${style}-${tint}`;
    if (!facades.has(key)) {
      facades.set(key, new THREE.MeshStandardMaterial({
        map: facadeTiles[style].map, color: new THREE.Color(tint).multiplyScalar(1.2),
        emissiveMap: facadeTiles[style].emissive, emissive: 0xffffff, emissiveIntensity: .8, roughness: .9,
      }));
    }
    return facades.get(key);
  };

  let shop = 3;
  const nearSlots = []; // lojas detalhadas (vitrine 3D, toldo, gente) do lado do pátio
  const building = (x, frontZ, width, depth, floors, { shops, hidden = false, details = false }) => {
    dry = hidden;
    const add = (object) => { if (!hidden) scene.add(object); };
    const floorHeight = 3;
    const height = floors * floorHeight;
    const z = frontZ - depth / 2;
    const style = styles[Math.floor(rnd() * styles.length)];
    const body = new THREE.Mesh(facadeBox(width, height, depth, floors, rnd), [facadeMaterial(style, tints[Math.floor(rnd() * tints.length)]), roof]);
    body.position.set(x, height / 2 - .1, z);
    add(body);
    // Platibanda, cornija, faixas entre andares e pilastras de canto.
    box(0xe6dac2, width + .3, .22, depth + .3, x, height, z);
    box(0x8a7b69, width + .08, .34, depth + .08, x, height + .24, z);
    for (let level = 1; level < floors; level++) box(0xd8c9ae, width + .14, .14, depth + .14, x, level * floorHeight, z);
    for (const side of [-1, 1]) {
      box(0xd8c9ae, .28, height, .28, x + side * (width / 2 - .08), height / 2, frontZ - .02);
    }
    // Caixa-d'água e casa de máquinas.
    box(0x7d8486, 1.1, .8, 1.1, x + (rnd() - .5) * (width - 2), height + .8, z - 1);
    if (rnd() < .5) box(0x6f6258, 1.8, 1.1, 1.4, x - width * .2, height + .95, z + .5);

    if (shops) {
      const entry = shopMaterials[shop++ % shopMaterials.length];
      if (details && !hidden && Math.abs(x) <= 66) {
        // Mesma loja detalhada do outro lado da rua (ver shopDetails.js), voltada para +z.
        const shopW = width - .3;
        const shopH = shopW / 2;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(shopW, shopH), entry.detailMaterial);
        plane.userData.namedMaterial = entry.material; // plano B se a fonte 3D não carregar
        plane.position.set(x, shopH / 2, frontZ + .04);
        add(plane);
        for (const sx of [-1, 1]) box(0x3a302a, .13, shopH + .12, .18, x + sx * (shopW / 2), shopH / 2, frontZ + .17);
        box(0xd1b991, shopW + .14, .13, .18, x, shopH + .04, frontZ + .17);
        box(0x3a302a, shopW + .14, .13, .18, x, .055, frontZ + .17);
        nearSlots.push({ def: entry.shop, bx: x, frontZ, W: shopW, H: shopH, plane, dir: 1, groundY: -.04 });
        dry = false;
        return;
      }
      const shopWidth = width - .7;
      const shopHeight = Math.min(2.85, shopWidth / 2);
      const front = new THREE.Mesh(new THREE.PlaneGeometry(shopWidth, shopHeight), entry.material);
      front.position.set(x, shopHeight / 2, frontZ + .05);
      add(front);
      for (const side of [-1, 1]) box(0x3a302a, .14, shopHeight, .2, x + side * shopWidth / 2, shopHeight / 2, frontZ + .1);
      box(0xd1b991, shopWidth + .3, .14, .26, x, shopHeight + .06, frontZ + .12);
      box(new THREE.Color(entry.shop.awning[0]).getHex(), shopWidth, .07, 1.0, x, shopHeight * .72 + .1, frontZ + .52, .3);
    } else {
      box(0x3a302a, 1.3, 2.3, .14, x, 1.15, frontZ + .05);
      box(0xd1b991, 1.6, .16, .4, x, 2.42, frontZ + .15);
      box(0x9a8d7b, 1.9, .12, .7, x, .06, frontZ + .35);
    }
    dry = false;
  };

  // Prédios colados na pizzaria (dos dois lados) foram removidos: nenhum prédio
  // com a borda mais próxima do centro abaixo deste valor é desenhado.
  const NEAR_CLEAR = 0; // sem vão: os prédios seguem desde a passagem ao lado da pizzaria

  // Fileira junto ao pátio (fachadas para a rua) e quadra de trás.
  for (const side of [-1, 1]) {
    for (const [frontZ, depth, shops] of [[27, 8, true], [9, 8, false]]) {
      let edge = 9.4;
      while (edge < 62) {
        const width = 6 + rnd() * 2.4;
        const floors = 2 + Math.floor(rnd() * (edge < 20 ? 1.6 : 3));
        building(side * (edge + width / 2), frontZ, width, depth, floors, { shops, hidden: edge < NEAR_CLEAR, details: true });
        edge += width + .25;
      }
    }
  }
  // Prolongamento só de cenário: prédios além da barreira invisível (ver worldLimits.js).
  // Usa um gerador próprio para não alterar a disposição dos prédios já existentes.
  const mainRnd = rnd;
  rnd = makeRng(55119);
  for (const side of [-1, 1]) {
    for (const [frontZ, depth, shops] of [[27, 8, true], [9, 8, false]]) {
      let edge = 70;
      while (edge < 135) {
        const width = 6 + rnd() * 2.4;
        const floors = 3 + Math.floor(rnd() * 4);
        building(side * (edge + width / 2), frontZ, width, depth, floors, { shops });
        edge += width + .25;
      }
    }
  }
  rnd = mainRnd;
  // Atrás da pizzaria: quadra mais alta, vista por cima do telhado.
  for (let x = -60; x < 60; x += 8.6) building(x + rnd(), -12 - rnd() * 4, 7 + rnd(), 7, 3 + Math.floor(rnd() * 3), { shops: false });

  // Chão do bairro: calçadas laterais, ruela e calçada larga antes da rua.
  const slab = (color, width, depth, x, y, z) => box(color, width, .08, depth, x, y, z);
  for (const side of [-1, 1]) {
    slab(0x8f887b, 128, 4.2, side * 72.2, -.11, 29.4); // calçada das lojas
    slab(0x595b5c, 128, 7, side * 72.2, -.12, 14.5);   // ruela entre as quadras
    slab(0x8f887b, 2.4, 40, side * 8, -.125, 8);      // passagem ao lado da pizzaria
    // Muro e arbustos entre a passagem e o pátio.
    box(0x8c5a48, .25, 1.15, 17, side * 9, .42, 4.5);
    box(0xcbbd9f, .34, .1, 17.1, side * 9, 1.04, 4.5);
    for (let z = 15.5; z < 27; z += 1.5) box(0x3d5a30, .8, .55 + rnd() * .25, 1.2, side * 8.2, .2, z);
  }
  slab(0x77736b, 130, 34, 0, -.14, -21);
  // Placas de piso na faixa acessível entre o pátio e o meio-fio (só textura).
  for (let x = -150; x <= 150; x += 1.5) box(0x6f695e, .03, .012, 2.6, x, -.068, 37.7);
  for (let z = 36.4; z <= 39; z += .86) box(0x6f695e, 300, .012, .03, 0, -.067, z);
  box(0x938b7d, 148.2, .02, 2.75, -75.9, -.074, 37.75);
  box(0x938b7d, 148.2, .02, 2.75, 75.9, -.074, 37.75);

  const materials = new Map();
  for (const [color, list] of parts) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: .9 }));
    const mesh = new THREE.InstancedMesh(unit, materials.get(color), list.length);
    list.forEach((item, index) => mesh.setMatrixAt(index, item));
    mesh.receiveShadow = true;
    mesh.name = 'Detalhes do bairro';
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
  return nearSlots;
}

/** Textura de granulação para asfalto, calçada e reboco. */
export function makeGrainTexture(base, { repeat = [1, 1], specks = 5000, contrast = .09, joints = 0, seed = 5 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  const rnd = makeRng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < specks; i++) {
    g.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '0,0,0'},${rnd() * contrast})`;
    const size = 1 + rnd() * 2.5;
    g.fillRect(rnd() * 256, rnd() * 256, size, size);
  }
  if (joints) {
    g.fillStyle = 'rgba(40,34,26,.38)';
    for (let i = 0; i < 256; i += 256 / joints) {
      g.fillRect(i, 0, 2, 256);
      g.fillRect(0, i, 256, 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  texture.anisotropy = 8;
  return texture;
}
