import * as THREE from 'three';

/**
 * Peças repetidas da pizza (molho, queijo e coberturas) são armazenadas em
 * InstancedMesh. Os objetos Mesh usados como moldes são transitórios e
 * reutilizados para evitar milhares de pequenas alocações durante a pintura.
 */
const START_CAPACITY = 64;
const MATRIX_COMPONENTS = 16;
const MAX_POOLED_PIECES = 128;

const piecePool = [];
const batchesByParent = new WeakMap();
const boundsScratch = new THREE.Box3();

/** Cria (ou reutiliza) um Mesh temporário para descrever uma instância. */
export function createBatchPiece(geometry, material) {
  const piece = piecePool.pop() || new THREE.Mesh();
  piece.geometry = geometry;
  piece.material = material;
  piece.position.set(0, 0, 0);
  piece.rotation.set(0, 0, 0);
  piece.scale.set(1, 1, 1);
  piece.matrix.identity();
  piece.matrixWorld.identity();
  piece.matrixAutoUpdate = true;
  piece.matrixWorldAutoUpdate = true;
  piece.matrixWorldNeedsUpdate = true;
  piece.visible = true;
  piece.castShadow = false;
  piece.receiveShadow = false;
  piece.frustumCulled = true;
  piece.renderOrder = 0;
  piece.userData = {};
  return piece;
}

function recycleBatchPiece(piece) {
  // Peças anexadas a uma cena nunca são devolvidas ao pool.
  if (!piece || piece.parent || piecePool.length >= MAX_POOLED_PIECES) return;
  piece.geometry = null;
  piece.material = null;
  piece.userData = {};
  piece.name = '';
  piecePool.push(piece);
}

function materialMapFor(parent) {
  let geometries = batchesByParent.get(parent);
  if (!geometries) {
    geometries = new Map();
    batchesByParent.set(parent, geometries);
  }
  return geometries;
}

function cacheBatch(parent, batch) {
  let materials = materialMapFor(parent).get(batch.geometry);
  if (!materials) {
    materials = new Map();
    materialMapFor(parent).set(batch.geometry, materials);
  }
  materials.set(batch.material, batch);
}

function findBatch(parent, piece) {
  const geometries = materialMapFor(parent);
  const materials = geometries.get(piece.geometry);
  const cached = materials?.get(piece.material);
  if (cached?.parent === parent && cached.geometry === piece.geometry && cached.material === piece.material) return cached;

  // Fallback para lotes que já existiam antes do cache ou foram reanexados.
  const found = parent.children.find((child) => child.userData.pizzaBatch
    && child.geometry === piece.geometry && child.material === piece.material);
  if (found) cacheBatch(parent, found);
  else materials?.delete(piece.material);
  return found || null;
}

function createBatch(source, capacity) {
  const batch = new THREE.InstancedMesh(source.geometry, source.material, capacity);
  batch.count = 0;
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  batch.renderOrder = source.renderOrder;
  batch.castShadow = source.castShadow;
  batch.receiveShadow = source.receiveShadow;
  batch.userData = { ...source.userData, pizzaBatch: true };
  delete batch.userData.pmHighlight;
  delete batch.userData.pizzaLastUpdateRange;
  // Limites são ampliados em O(1) a cada instância, em vez de descartados
  // e recalculados percorrendo todas as instâncias no próximo render.
  batch.boundingBox = new THREE.Box3().makeEmpty();
  batch.boundingSphere = new THREE.Sphere();
  return batch;
}

function updateBatchBounds(batch, matrix) {
  const geometry = batch.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (!geometry.boundingBox) return;

  boundsScratch.copy(geometry.boundingBox).applyMatrix4(matrix);
  batch.boundingBox.union(boundsScratch);
  batch.boundingBox.getBoundingSphere(batch.boundingSphere);
}

function markInstanceMatrixRange(batch, index) {
  const attribute = batch.instanceMatrix;
  const start = index * MATRIX_COMPONENTS;
  const lastRange = batch.userData.pizzaLastUpdateRange;
  const ranges = attribute.updateRanges;

  // As peças entram em índices consecutivos. Agrupamos as atualizações da
  // mesma sequência em um único intervalo para evitar uma lista enorme de
  // pequenos uploads ao GPU. O renderer limpa updateRanges após o upload.
  if (lastRange && ranges[ranges.length - 1] === lastRange
      && lastRange.start + lastRange.count === start) {
    lastRange.count += MATRIX_COMPONENTS;
  } else {
    attribute.addUpdateRange(start, MATRIX_COMPONENTS);
    batch.userData.pizzaLastUpdateRange = ranges[ranges.length - 1];
  }
  attribute.needsUpdate = true;
}

function append(batch, matrix) {
  const index = batch.count;
  batch.setMatrixAt(index, matrix);
  batch.count = index + 1;
  markInstanceMatrixRange(batch, index);
  updateBatchBounds(batch, matrix);
}

function batchFor(parent, piece) {
  let batch = findBatch(parent, piece);
  if (!batch) {
    batch = createBatch(piece, START_CAPACITY);
    parent.add(batch);
    cacheBatch(parent, batch);
  } else if (batch.count >= batch.instanceMatrix.count) {
    const bigger = createBatch(batch, Math.max(START_CAPACITY, batch.count * 2));
    bigger.instanceMatrix.array.set(batch.instanceMatrix.array.subarray(0, batch.count * MATRIX_COMPONENTS));
    bigger.count = batch.count;
    bigger.boundingBox.copy(batch.boundingBox);
    bigger.boundingSphere.copy(batch.boundingSphere);
    parent.remove(batch);
    batch.dispose();
    parent.add(bigger);
    batch = bigger;
    cacheBatch(parent, bigger);
  }
  return batch;
}

/** Acrescenta uma peça temporária ao lote certo e devolve o molde ao pool. */
export function addPiece(parent, piece) {
  if (!parent || !piece?.geometry || !piece.material) return null;
  piece.updateMatrix();
  const batch = batchFor(parent, piece);
  append(batch, piece.matrix);
  recycleBatchPiece(piece);
  return batch;
}

/** Reparte as instâncias de um lote entre vários destinos (as fatias). */
export function splitBatch(batch, targets, indexOf) {
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  for (let i = 0; i < batch.count; i++) {
    batch.getMatrixAt(i, matrix);
    position.setFromMatrixPosition(matrix);
    const target = targets[indexOf(position)];
    if (target) append(batchFor(target, batch), matrix);
  }
}

/** Total de peças (instâncias contam uma a uma). */
export function countPieces(root) {
  let total = 0;
  root.traverse((node) => { if (node.isMesh) total += node.isInstancedMesh ? node.count : 1; });
  return total;
}

/**
 * Libera só o que pertence a esta pizza: geometrias e materiais marcados,
 * cópias de destaque da mira e os buffers das instâncias. Recursos
 * compartilhados (moldes e texturas) ficam.
 */
export function disposePizzaObject(object, done = new Set()) {
  const release = (resource) => {
    if (!resource || done.has(resource)) return;
    done.add(resource);
    resource.dispose?.();
  };
  object?.traverse?.((node) => {
    const data = node.userData || {};
    if (data.pizzaOwnedGeometry || data.pizzaCycleGeometry || data.isPizzaCutMark) release(node.geometry);
    for (const material of [node.material].flat()) {
      if (data.pizzaOwnedMaterial || material?.userData?.pizzaCycleOwned) release(material);
    }
    for (const material of [data.pmHighlight?.highlighted].flat()) if (material?.isMaterial) release(material);
    if (node.isInstancedMesh) release(node);
  });
}
