import * as THREE from 'three';
import { createTopping, createCheeseShred, createCheeseMaterials } from './ingredients.js';
import { addPiece } from './pizzaBatch.js';

/**
 * Potes da bancada: vidro com borda de inox, cheios com as mesmas peças
 * (geometria e material) que vão sobre a pizza.
 */
const GOLDEN = 2.399963;

// Sequência fixa: o pote tem sempre a mesma arrumação.
function sequence(seed) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

let shell = null;
function shellMaterials() {
  shell ||= {
    glass: new THREE.MeshStandardMaterial({ color: 0xdff1f4, roughness: .06, metalness: .25, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9cfd0, roughness: .24, metalness: .85 }),
  };
  return shell;
}

function addMesh(group, geometry, material, y, horizontal = false) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = y;
  if (horizontal) mesh.rotation.x = Math.PI / 2;
  group.add(mesh);
  return mesh;
}

export function createContainer(radius, height) {
  const group = new THREE.Group();
  const { glass, steel } = shellMaterials();
  const bottom = radius * .84;
  const wall = addMesh(group, new THREE.CylinderGeometry(radius, bottom, height, 32, 1, true), glass, height / 2 + .006);
  wall.renderOrder = 4;
  addMesh(group, new THREE.CylinderGeometry(bottom + .002, bottom - .004, .012, 32), steel, .006).castShadow = true;
  addMesh(group, new THREE.TorusGeometry(radius, .0058, 8, 36), steel, height + .006, true).castShadow = true;
  return group;
}

/** Fundo do recheio: um volume na cor do ingrediente, para não aparecer vão entre as peças. */
function addBed(group, material, radius, top) {
  const mesh = addMesh(group, new THREE.CylinderGeometry(radius * .93, radius * .82, top - .012, 28), material, (top - .012) / 2 + .012);
  mesh.receiveShadow = true;
}

/** Coloca a peça com o centro visual no ponto pedido (algumas formas são deslocadas da origem). */
function place(group, piece, x, y, z) {
  piece.geometry.computeBoundingBox();
  const center = piece.geometry.boundingBox.getCenter(new THREE.Vector3()).multiply(piece.scale).applyEuler(piece.rotation);
  piece.position.set(x - center.x, y - center.y, z - center.z);
  piece.castShadow = false;
  piece.userData = {};
  addPiece(group, piece);
}

const PILES = {
  pepperoni: { scale: .8, reach: .031, count: 30, bed: 0x8e2418 },
  calabresa: { scale: .82, reach: .03, count: 28, bed: 0x7f2d1e },
  mushroom: { scale: .82, reach: .028, count: 30, bed: 0xb49a74 },
  olive: { scale: .9, reach: .023, count: 52, bed: 0x14150f },
  pepper: { scale: .72, reach: .022, count: 46, bed: 0x2f7020 },
  bacon: { scale: .72, reach: .03, count: 30, bed: 0x8b3325 },
};

export function fillToppingContainer(group, type, materials, radius, height) {
  const pile = PILES[type];
  if (!pile) return;
  const random = sequence(type.length * 977 + type.charCodeAt(0));
  const top = height + .004;
  addBed(group, new THREE.MeshStandardMaterial({ color: pile.bed, roughness: .8 }), radius, top - .02);
  const limit = radius - pile.reach - .004;
  for (let i = 0; i < pile.count; i++) {
    const piece = createTopping(type, materials);
    const level = i / (pile.count - 1); // de baixo para cima
    const angle = i * GOLDEN;
    const distance = limit * Math.sqrt((i % 11 + .5) / 11);
    piece.scale.setScalar(pile.scale * (.92 + random() * .16));
    piece.rotation.set((random() - .5) * .7, random() * Math.PI * 2, (random() - .5) * .7);
    // Monte levemente abaulado no centro, sem sair das paredes.
    const dome = .012 * (1 - distance / Math.max(limit, .001)) * level;
    place(group, piece, Math.cos(angle) * distance, top - .022 + level * .022 + dome, Math.sin(angle) * distance);
  }
}

export function fillCheeseContainer(group, radius, height) {
  const materials = createCheeseMaterials();
  const random = sequence(4241);
  addBed(group, materials[0], radius, height - .012);
  for (let i = 0; i < 320; i++) {
    const shred = createCheeseShred(materials);
    const distance = (radius - .03) * Math.sqrt(random());
    const angle = i * GOLDEN;
    const dome = .03 * (1 - distance / radius);
    shred.rotation.set((random() - .5) * .9, random() * Math.PI * 2, (random() - .5) * .9);
    place(group, shred, Math.cos(angle) * distance, height - .016 + random() * .012 + dome, Math.sin(angle) * distance);
  }
}

export function fillSauceContainer(group, sauce, radius, height) {
  const top = height - .012;
  addMesh(group, new THREE.CylinderGeometry(radius * .95, radius * .82, top - .012, 32), sauce, (top - .012) / 2 + .012);
  // Espiral de concha na superfície do molho.
  const points = [];
  for (let i = 0; i <= 90; i++) {
    const turn = (i / 90) * Math.PI * 5;
    const distance = radius * .74 * (i / 90);
    points.push(new THREE.Vector3(Math.cos(turn) * distance, 0, Math.sin(turn) * distance));
  }
  const swirl = new THREE.MeshStandardMaterial({ color: 0xd4502f, roughness: .22 });
  const ridge = addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 120, .0055, 6, false), swirl, top);
  ridge.scale.y = .5;
}
