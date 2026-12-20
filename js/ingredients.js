import * as THREE from 'three';
import { createBatchPiece } from './pizzaBatch.js';

// Visual dos ingredientes: formas e texturas geradas por código.
// Geometrias e materiais são criados uma vez e compartilhados entre as peças.
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

function canvasTexture(draw, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function dot(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

// Rodela de embutido: miolo, gordura e borda tostada.
function sliceTexture(base, fat, rim, fatCount) {
  return canvasTexture((g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < fatCount; i++) {
      const a = rand(0, TAU);
      const r = Math.sqrt(Math.random()) * s * .4;
      dot(g, s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, rand(3, 11), fat);
    }
    g.strokeStyle = rim;
    g.lineWidth = s * .09;
    g.beginPath();
    g.arc(s / 2, s / 2, s * .46, 0, TAU);
    g.stroke();
  });
}

const material = (options) => new THREE.MeshStandardMaterial(options);

export function createToppingMaterials() {
  const calabresa = sliceTexture('#a8432f', '#efc4a4', '#6e2418', 38);
  const pepperoni = sliceTexture('#b52d1f', '#e2785a', '#7c1b12', 26);
  const bacon = canvasTexture((g, s) => {
    g.fillStyle = '#a83e2c';
    g.fillRect(0, 0, s, s);
    for (const [y, h] of [[.12, .12], [.48, .08], [.76, .13]]) {
      g.fillStyle = '#efc9a8';
      g.beginPath();
      g.moveTo(0, s * y);
      for (let x = 0; x <= s; x += 32) g.lineTo(x, s * y + Math.sin(x / 30) * 9);
      for (let x = s; x >= 0; x -= 32) g.lineTo(x, s * (y + h) + Math.sin(x / 24) * 7);
      g.fill();
    }
  });
  return {
    pepperoni: material({ map: pepperoni, roughness: .42 }),
    pepperoniSide: material({ color: 0x7c1b12, roughness: .5, side: THREE.DoubleSide }),
    calabresa: material({ map: calabresa, roughness: .45 }),
    calabresaSide: material({ color: 0x6e2418, roughness: .55 }),
    mushroom: material({ color: 0xe6d3b0, roughness: .6 }),
    mushroomSide: material({ color: 0x9a7148, roughness: .7 }),
    olive: material({ color: 0x191a14, roughness: .2, metalness: .1 }),
    pepper: material({ color: 0x3f9a2c, roughness: .3 }),
    bacon: material({ map: bacon, roughness: .45, side: THREE.DoubleSide }),
    tomato: material({ color: 0xe2492c, roughness: .3 }),
    oregano: material({ color: 0x46582a, roughness: .9 }),
  };
}

function mushroomGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-.01, -.03);
  shape.lineTo(.01, -.03);
  shape.lineTo(.009, -.002);
  shape.quadraticCurveTo(.033, -.006, .031, .006);
  shape.bezierCurveTo(.028, .034, -.028, .034, -.031, .006);
  shape.quadraticCurveTo(-.033, -.006, -.009, -.002);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .006, bevelEnabled: false, curveSegments: 10 });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

// Pepperoni assado: bordas levantadas em "copinho".
function cupGeometry() {
  const profile = [[0, 0], [.024, 0], [.033, .004], [.037, .012], [.034, .012], [.03, .006], [.022, .004], [0, .004]];
  const geometry = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 24);
  // Mapeia a textura vista de cima.
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) uv.setXY(i, .5 + position.getX(i) / .076, .5 - position.getZ(i) / .076);
  geometry.computeVertexNormals();
  return geometry;
}

function baconGeometry() {
  const geometry = new THREE.BoxGeometry(.076, .004, .027, 18, 1, 1);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    position.setY(i, position.getY(i) + Math.sin(position.getX(i) * 230) * .0045);
  }
  geometry.computeVertexNormals();
  return geometry;
}

let geometries = null;
function shared() {
  if (geometries) return geometries;
  const shreds = [0, 1, 2, 3].map((i) => {
    const bend = (i - 1.5) * .006;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-.022, 0, 0),
      new THREE.Vector3(-.007, .002, bend),
      new THREE.Vector3(.008, 0, -bend * .6),
      new THREE.Vector3(.022, .001, bend * .4),
    ]);
    return new THREE.TubeGeometry(curve, 8, .0027, 5, false);
  });
  geometries = {
    shreds,
    pepperoni: new THREE.CylinderGeometry(.036, .036, .006, 24),
    pepperoniCup: cupGeometry(),
    calabresa: new THREE.CylinderGeometry(.033, .034, .009, 24),
    mushroom: mushroomGeometry(),
    olive: new THREE.TorusGeometry(.017, .0075, 8, 18).rotateX(Math.PI / 2),
    pepper: new THREE.TorusGeometry(.032, .0055, 6, 18, 2.2).rotateX(Math.PI / 2),
    bacon: baconGeometry(),
    tomato: new THREE.IcosahedronGeometry(.007, 0),
    oregano: new THREE.BoxGeometry(.006, .0012, .003),
  };
  return geometries;
}

export function createCheeseMaterials() {
  return [0xffe9ae, 0xfff2c9, 0xf7d98e].map((color) => material({ color, roughness: .55 }));
}

export function createCheeseShred(materials) {
  const { shreds } = shared();
  const mesh = createBatchPiece(shreds[Math.floor(Math.random() * shreds.length)], materials[Math.floor(Math.random() * materials.length)]);
  mesh.scale.setScalar(rand(.75, 1.05));
  return mesh;
}

export function createSauceBit(materials) {
  const geometry = shared();
  const type = Math.random() < .4 ? 'tomato' : 'oregano';
  const mesh = createBatchPiece(geometry[type], materials[type]);
  mesh.rotation.y = rand(0, TAU);
  if (type === 'tomato') mesh.scale.set(rand(.7, 1.3), .3, rand(.7, 1.3));
  return mesh;
}

export function createTopping(type, materials) {
  const geometry = shared();
  if (!geometry[type] || !materials[type]) return null;
  // A lista de materiais é a mesma para todas as peças (permite agrupá-las em lote).
  const sides = materials.sides ||= {
    calabresa: [materials.calabresaSide, materials.calabresa, materials.calabresaSide],
    pepperoni: [materials.pepperoniSide, materials.pepperoni, materials.pepperoniSide],
    mushroom: [materials.mushroom, materials.mushroomSide],
  };
  const mesh = createBatchPiece(geometry[type], sides[type] || materials[type]);
  mesh.rotation.y = rand(0, TAU);
  mesh.scale.setScalar(rand(.9, 1.1));
  // Coberturas muito pequenas não projetam sombras individuais: milhares de
  // discos/folhas aumentavam o custo do shadow pass sem ganho visual relevante.
  // A massa, a borda e as fatias continuam projetando sombras normalmente.
  mesh.castShadow = false;
  if (type === 'pepperoni') mesh.userData.canCup = true;
  return mesh;
}

export function cupPepperoni(mesh, materials) {
  mesh.geometry = shared().pepperoniCup;
  // A forma em copo não tem grupos, então usa um único material.
  mesh.material = materials.pepperoni;
  delete mesh.userData.canCup;
  // A geometria muda uma única vez no início do cozimento; recalculamos os
  // limites apenas nesse momento para manter o frustum culling correto.
  if (mesh.isInstancedMesh) {
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }
}

// Camada de muçarela derretida, com bolhas e manchas douradas.
export function createMeltTexture() {
  return canvasTexture((g, s) => {
    const c = s / 2;
    g.fillStyle = '#f8d77f';
    g.beginPath();
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * TAU;
      const r = c * (.955 + Math.sin(a * 11) * .02 + Math.sin(a * 23) * .012);
      g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    g.fill();
    g.globalCompositeOperation = 'source-atop';
    const blot = (count, min, max, color) => {
      for (let i = 0; i < count; i++) {
        const x = rand(0, s);
        const y = rand(0, s);
        const r = rand(min, max);
        const gradient = g.createRadialGradient(x, y, 0, x, y, r);
        gradient.addColorStop(0, color);
        gradient.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
        dot(g, x, y, r, gradient);
      }
    };
    blot(90, 12, 40, 'rgba(255,244,196,.85)');
    blot(48, 10, 34, 'rgba(214,128,38,.8)');
    blot(20, 5, 15, 'rgba(150,72,22,.75)');
    for (let i = 0; i < 40; i++) dot(g, rand(0, s), rand(0, s), rand(2, 6), 'rgba(255,250,220,.7)');
  }, 512);
}

// Borda alta e irregular. Depende só do ângulo, para as fatias encaixarem.
export function createCrustGeometry(start = 0, end = TAU) {
  const radius = .266;
  const tube = .018;
  const segments = Math.max(12, Math.ceil(((end - start) / TAU) * 128));
  const sides = 12;
  const positions = [];
  const indices = [];
  const toast = [];
  for (let i = 0; i <= segments; i++) {
    const a = start + (end - start) * (i / segments);
    const r = tube * (1 + Math.sin(a * 7) * .11 + Math.sin(a * 17 + 1) * .08);
    for (let j = 0; j <= sides; j++) {
      const b = (j / sides) * TAU;
      const out = radius + Math.cos(b) * r;
      positions.push(Math.cos(a) * out, Math.sin(b) * r, Math.sin(a) * out);
      const spot = Math.max(0, Math.sin(a * 13 + Math.sin(b * 2)) * Math.sin(a * 5 + 2));
      toast.push(spot * Math.max(0, Math.sin(b)));
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < sides; j++) {
      const p = i * (sides + 1) + j;
      const q = p + sides + 1;
      indices.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(positions.length).fill(1), 3));
  geometry.userData.toast = toast;
  geometry.computeVertexNormals();
  return geometry;
}

export function toastCrust(geometry, amount) {
  const color = geometry.attributes.color;
  geometry.userData.toast.forEach((spot, i) => {
    const t = Math.min(1, spot * amount * 1.4);
    color.setXYZ(i, 1 - t * .6, 1 - t * .78, 1 - t * .85);
  });
  color.needsUpdate = true;
}
