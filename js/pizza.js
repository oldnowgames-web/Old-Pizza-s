import { addPiece, splitBatch, disposePizzaObject, createBatchPiece } from './pizzaBatch.js';
import * as THREE from 'three';
import { gameAudio } from './audio.js';
import {
  createToppingMaterials, createCheeseMaterials, createCheeseShred, createSauceBit, createTopping,
  cupPepperoni, createMeltTexture, createCrustGeometry, toastCrust,
} from './ingredients.js';
import { INGREDIENTS } from './inventory.js';
import { ToppingSpatialGrid } from './toppingSpatialGrid.js';

// Pegada visual aproximada de cada cobertura, compartilhada entre todas as
// pizzas para evitar criar objetos temporários no caminho de pintura.
const TOPPING_FOOTPRINTS = Object.freeze({
  pepperoni: .041,
  calabresa: .041,
  mushroom: .036,
  olive: .028,
  pepper: .037,
  bacon: .039,
});
// Uma célula cobre o maior afastamento mínimo entre duas peças do mesmo tipo.
// Assim, a consulta normal verifica no máximo as nove células ao redor.
const TOPPING_GRID_CELL_SIZE = Math.max(...Object.values(TOPPING_FOOTPRINTS)) * 1.45;

/**
 * Sistema de fabricação, cozimento e ciclos consecutivos da pizza — versão 0.8.0.
 * As coberturas são peças 3D individuais e a área preenchida é calculada por células.
 */
export class PizzaPreparation {
  constructor(world, ui, orders = null) {
    this.world = world;
    this.ui = ui;
    this.orders = orders;
    this.boundOrderId = null;
    this.ingredientConsumer = null;
    this.pizzaIngredientCostCents = 0;
    this.pizzaIngredientQualityWeight = 0;
    this.pizzaIngredientQualityGrams = 0;
    this.resetTimer = 0;
    this.scene = world.scene;
    this.dough = world.pizzaDough;
    this.doughHomePosition = world.pizzaDough.position.clone();
    this.doughHomeRotation = world.pizzaDough.rotation.clone();
    this.doughHomeScale = world.pizzaDough.scale.clone();
    this.board = world.pizzaBoard;
    this.finishAnchor = world.finishingAnchor;
    this.pizzaBox = world.pizzaBox;
    this.pizzaBoxLid = world.pizzaBoxLid;
    this.pizzaBoxHolder = world.pizzaBoxHolder;
    this.boxHomePosition = world.pizzaBox.position.clone();
    this.boxHomeRotation = world.pizzaBox.rotation.clone();
    this.boxHomeScale = world.pizzaBox.scale.clone();
    this.boxInteraction = { ...world.pizzaBox.userData.interaction };
    this.baseRadius = .29;
    // Área útil interna ao aro: ingredientes e molho nunca podem ultrapassar este raio.
    this.crustInnerRadius = .246;
    this.fillRadius = this.crustInnerRadius - .011;
    this.surfaceY = .044;
    this.sauceStampRadius = .105;
    this.gridSize = 13;
    this.cells = this.createCells();
    this.rollMask = new Set();
    this.sauceMask = new Set();
    this.cheeseMask = new Set();
    this.toppingMask = new Set();
    // Pincéis mais largos tornam o preenchimento completo mais acessível.
    this.rollingRadius = .18;
    this.sauceRadius = .105;
    this.cheeseRadius = .105;
    this.toppingRadius = .108;
    this.rollEffort = 0;
    this.rollCompletedTravel = 0;
    this.rollStrokeTravel = 0;
    this.rollDirection = 0;
    this.rollDirectionChanges = 0;
    this.rollLastPoint = null;
    this.rollMinimumStroke = .20;
    this.rollTravelRequired = 1.28;
    this.raycaster = new THREE.Raycaster();
    this.aimHits = [];
    // Vetores reaproveitados pelos pincéis; evitam milhares de alocações durante
    // a aplicação contínua de molho, queijo e coberturas.
    this.paintRaw = new THREE.Vector3();
    this.paintClamped = new THREE.Vector3();
    this.paintSpread = new THREE.Vector3();
    this.center = new THREE.Vector2(0, 0);
    this.lastStage = 'raw';
    this.sauceStampCount = 0;
    this.cheeseStampCount = 0;
    this.toppingStampCount = 0;
    this.toppingPieceCount = 0;
    this.isInOven = false;
    this.bakeProgress = 0;
    this.bakeState = 'raw';
    this.bakeDuration = 27;
    this.ovenTempTarget = 230;
    this.ovenTempCurrent = 230;
    this.ovenDoorOpen = false;
    this.ovenStatusMessage = 'FORNO AQUECIDO';

    // Fluxo de finalização da versão 0.5.
    this.isOnFinishingBoard = false;
    this.selectedSliceCount = 8;
    this.cutLines = [];
    this.cutSlices = [];
    this.cutRoot = null;
    this.cutRootScale = new THREE.Vector3(1, 1, 1);
    this.sliceSpreadTime = 1;
    this.packedSliceIndices = new Set();
    this.boxClosed = false;
    this.boxLidTarget = -1.92;
    this.boxPickupRegistered = false;
    this.deliveryComplete = false;
    this.cutMarkMaterial = new THREE.MeshStandardMaterial({ color: 0x70432b, roughness: .96 });

    this.sauceMaterial = new THREE.MeshStandardMaterial({ color: 0xb92a1b, roughness: .3, side: THREE.DoubleSide });
    this.cheeseMaterials = createCheeseMaterials();
    this.sauceGeometry = new THREE.CircleGeometry(this.sauceStampRadius, 22);
    this.toppingMaterials = world.ingredientMaterials || createToppingMaterials();
    this.toppingSpots = [];
    this.toppingSpatialGrid = new ToppingSpatialGrid(TOPPING_GRID_CELL_SIZE);
    this.toastLevel = 0;

    // Camada derretida: começa invisível e aparece durante o forno.
    this.meltMaterial = new THREE.MeshStandardMaterial({
      map: createMeltTexture(), roughness: .32, transparent: true, opacity: 0, depthWrite: false,
    });
    this.meltLayer = new THREE.Mesh(new THREE.CircleGeometry(this.fillRadius, 72).rotateX(-Math.PI / 2), this.meltMaterial);
    this.meltLayer.position.y = this.surfaceY + .005;
    this.meltLayer.visible = false;
    this.meltLayer.receiveShadow = true;
    this.meltLayer.userData.pizzaCheese = true;
    // Substitui o aro liso por uma borda irregular.
    const crust = this.dough.children.find((child) => child.userData.pizzaCrust);
    if (crust) {
      crust.geometry.dispose();
      crust.geometry = createCrustGeometry();
      crust.userData.pizzaOwnedGeometry = true;
      crust.rotation.set(0, 0, 0);
      crust.material.vertexColors = true;
      crust.material.color.set(0xd99a52);
      crust.material.needsUpdate = true;
    }

    // Os materiais da massa inicial são exclusivos dela e podem ser liberados
    // quando o primeiro ciclo terminar. O template recebe cópias independentes.
    this.dough.traverse((node) => {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach((material) => {
        if (material) material.userData.pizzaCycleOwned = true;
      });
    });

    // Template da massa: captura a borda já irregular, mas não a camada de
    // queijo derretido (que é reutilizada entre ciclos). Materiais próprios no
    // template protegem as cores-base contra as alterações de cozimento.
    this.doughTemplate = this.dough.clone(true);
    this.doughTemplate.position.copy(this.doughHomePosition);
    this.doughTemplate.rotation.copy(this.doughHomeRotation);
    this.doughTemplate.scale.copy(this.doughHomeScale);
    this.doughTemplate.traverse((node) => {
      if (!node.isMesh) return;
      if (node.userData?.pizzaCrust && node.geometry) {
        node.geometry = node.geometry.clone();
        delete node.userData.pizzaOwnedGeometry;
      }
      if (!node.material) return;
      node.material = Array.isArray(node.material)
        ? node.material.map((material) => material.clone())
        : node.material.clone();
    });
    this.dough.add(this.meltLayer);

    // Enquanto existir uma próxima massa, as ações da bancada valem para ela.
    this.nextPrep = null;
    this.preparingNext = false;

    this.updateUI();
    this.updateOvenUI();
  }

  bindCurrentOrder() {
    if (this.preparingNext) return null;
    if (!this.boundOrderId && this.orders?.currentOrder?.id) {
      this.boundOrderId = this.orders.currentOrder.id;
    }
    return this.boundOrderId;
  }

  setIngredientConsumer(consumer) {
    this.ingredientConsumer = typeof consumer === 'function' ? consumer : null;
  }

  consumeStockIngredient(id, grams) {
    if (!this.ingredientConsumer) return true;
    const result = this.ingredientConsumer(id, grams);
    if (!result?.ok) {
      const now = Date.now();
      if (now - (this.lastStockWarning || 0) > 2500) {
        this.lastStockWarning = now;
        this.ui.showToast(`⚠ Sem ${INGREDIENTS[id]?.name || 'ingrediente'} suficiente no estoque! Compre mais no computador, receba a entrega e continue. Ou jogue a pizza na lixeira.`);
      }
      return false;
    }
    this.pizzaIngredientCostCents += Math.max(0, Number(result.costCents) || 0);
    this.pizzaIngredientQualityWeight += Math.max(0, Number(grams) || 0) * (Number(result.qualityScore) || 1);
    this.pizzaIngredientQualityGrams += Math.max(0, Number(grams) || 0);
    return true;
  }

  countNewCellsAlongSegment(mask, a, b, radius) {
    if (!a || !b) return 0;
    let count = 0;
    for (const cell of this.cells) {
      if (!mask.has(cell.id) && distanceToSegmentSquared(cell.x, cell.z, a.x, a.z, b.x, b.z) <= radius * radius) count++;
    }
    return count;
  }

  getOrderSnapshot() {
    return {
      sauceCoverage: this.sauceProgress,
      cheeseCoverage: this.cheeseProgress,
      toppingCoverage: this.toppingProgress,
      toppings: [...new Set(this.toppingSpots.map((spot) => spot.type))],
      toppingCounts: this.toppingSpots.reduce((counts, spot) => {
        counts[spot.type] = (counts[spot.type] || 0) + 1;
        return counts;
      }, {}),
      bakeState: this.bakeState,
      sliceCount: this.selectedSliceCount,
      packedSlices: this.packedSliceIndices.size,
      inventoryTracked: true,
      inventoryIngredientCostCents: Math.round(this.pizzaIngredientCostCents),
      ingredientQuality: this.pizzaIngredientQualityGrams > 0
        ? this.pizzaIngredientQualityWeight / this.pizzaIngredientQualityGrams
        : 1,
    };
  }

  createCells() {
    const cells = [];
    const limit = this.fillRadius;
    const step = (limit * 2) / this.gridSize;
    for (let z = 0; z < this.gridSize; z++) {
      for (let x = 0; x < this.gridSize; x++) {
        const px = -limit + step * (x + .5);
        const pz = -limit + step * (z + .5);
        if (px * px + pz * pz <= limit * limit) cells.push({ id: `${x}:${z}`, x: px, z: pz });
      }
    }
    return cells;
  }

  getAimHit(camera, cameraMatrixReady = false) {
    if (!this.board || !camera || this.isInOven) return null;
    // A InteractionSystem pode fornecer a câmera já sincronizada no quadro.
    // Atualizamos somente a bancada, que é o alvo deste raycast. O array de
    // interseções é reutilizado para evitar garbage em cada movimento do pincel.
    if (!cameraMatrixReady) camera.updateWorldMatrix(true, false);
    this.board.updateWorldMatrix(true, false);
    this.raycaster.setFromCamera(this.center, camera);
    this.raycaster.far = 5.5;
    this.aimHits.length = 0;
    this.raycaster.intersectObject(this.board, false, this.aimHits);
    return this.aimHits.length ? this.aimHits[0] : null;
  }

  toDoughLocal(worldPoint, target = null) {
    // worldToLocal depende apenas da matriz da massa, não das matrizes
    // de todos os ingredientes que são seus filhos. O destino é opcional para
    // que loops de interação possam fornecer um Vector3 reutilizável.
    this.dough.updateWorldMatrix(true, false);
    return this.dough.worldToLocal(target ? target.copy(worldPoint) : worldPoint.clone());
  }

  toBoardLocal(worldPoint, target = null) {
    this.board.updateWorldMatrix(true, false);
    return this.board.worldToLocal(target ? target.copy(worldPoint) : worldPoint.clone());
  }

  isInsideDough(worldPoint, target = null) {
    if (!worldPoint || !this.dough || this.isInOven) return false;
    const local = this.toDoughLocal(worldPoint, target);
    const radius = this.baseRadius * .92;
    return local.x * local.x + local.z * local.z <= radius * radius;
  }

  getDoughSurfaceY(target = new THREE.Vector3()) {
    this.dough.updateWorldMatrix(true, false);
    return this.dough.localToWorld(target.set(0, this.surfaceY, 0)).y;
  }

  getDoughPointAtBoardHit(hitPoint, target = new THREE.Vector3(), localTarget = new THREE.Vector3()) {
    const local = this.toDoughLocal(hitPoint, localTarget);
    this.dough.updateWorldMatrix(true, false);
    return this.dough.localToWorld(target.set(local.x, this.surfaceY + .001, local.z));
  }

  clampPointToPizza(point, maxRadius, target = new THREE.Vector3()) {
    const safe = target.copy(point);
    const distance = Math.hypot(safe.x, safe.z);
    if (distance > maxRadius && distance > 1e-6) {
      const scale = maxRadius / distance;
      safe.x *= scale;
      safe.z *= scale;
    }
    return safe;
  }

  getToppingFootprint(type) {
    // Tabela compartilhada: não cria um objeto novo a cada cobertura.
    return TOPPING_FOOTPRINTS[type] || .041;
  }

  markCellsAlongSegment(mask, a, b, radius) {
    if (!a || !b) return;
    for (const cell of this.cells) {
      if (distanceToSegmentSquared(cell.x, cell.z, a.x, a.z, b.x, b.z) <= radius * radius) mask.add(cell.id);
    }
  }

  rollOnSurface(point, axis = { x: 0, z: 1 }) {
    if (!point || this.isInOven) return 0;
    this.bindCurrentOrder();

    // O eixo acompanha a direção horizontal da câmera: mover o mouse para cima
    // e para baixo na tela faz o rolo ir e voltar sobre a superfície da massa.
    if (!this.rollLastPoint) {
      this.rollLastPoint = point.clone();
      return 0;
    }

    const dx = point.x - this.rollLastPoint.x;
    const dz = point.z - this.rollLastPoint.z;
    this.rollLastPoint.copy(point);

    const axisLength = Math.hypot(axis.x || 0, axis.z || 0) || 1;
    const axisX = (axis.x || 0) / axisLength;
    const axisZ = (axis.z || 0) / axisLength;
    const along = dx * axisX + dz * axisZ;
    const sideways = -dx * axisZ + dz * axisX;

    // Ignora tremores mínimos e deslocamentos laterais à passada de vai e volta.
    if (Math.abs(along) < .004 || Math.abs(along) < Math.abs(sideways) * .82) return 0;

    const direction = Math.sign(along);
    if (this.rollDirection && direction !== this.rollDirection) {
      if (this.rollStrokeTravel >= this.rollMinimumStroke) {
        this.rollCompletedTravel += this.rollStrokeTravel;
        this.rollDirectionChanges++;
      }
      this.rollStrokeTravel = 0;
    }
    this.rollDirection = direction;
    this.rollStrokeTravel += Math.abs(along);

    // Só começa a contar depois da primeira inversão de direção, garantindo
    // pelo menos um movimento de ida e volta em vez de um clique parado/arrasto único.
    const previewTravel = this.rollCompletedTravel + (this.rollDirectionChanges > 0 ? this.rollStrokeTravel : 0);
    this.rollEffort = THREE.MathUtils.clamp(previewTravel / this.rollTravelRequired, 0, 1);
    this.applyRollProgress();
    return along;
  }

  finishRollStroke() {
    if (this.rollDirectionChanges > 0 && this.rollStrokeTravel >= this.rollMinimumStroke) {
      this.rollCompletedTravel += this.rollStrokeTravel;
    }
    this.rollStrokeTravel = 0;
    this.rollDirection = 0;
    this.rollLastPoint = null;
    this.rollEffort = THREE.MathUtils.clamp(this.rollCompletedTravel / this.rollTravelRequired, 0, 1);
    this.applyRollProgress();
  }

  breakRollStroke() {
    // Sair da borda interrompe a passada atual e desfaz qualquer prévia não concluída.
    this.rollStrokeTravel = 0;
    this.rollDirection = 0;
    this.rollLastPoint = null;
    this.rollEffort = THREE.MathUtils.clamp(this.rollCompletedTravel / this.rollTravelRequired, 0, 1);
    this.applyRollProgress();
  }

  applyRollProgress() {
    const cellsToFill = Math.ceil(this.cells.length * this.rollEffort);
    this.rollMask.clear();
    for (let i = 0; i < cellsToFill; i++) this.rollMask.add(this.cells[i].id);
    this.updateDoughShape();
    this.updateUI();
    if (this.rollProgress >= .999 && !['rolled', 'sauced', 'cheesed', 'topped'].includes(this.lastStage)) {
      this.lastStage = 'rolled';
      this.ui.showToast('Massa aberta! Passe o molho por toda a superfície.');
    }
  }

  // Mantido como alias para compatibilidade com chamadas antigas.
  rollBetweenLocal(a, b) {
    if (!this.rollLastPoint) this.rollLastPoint = (a || b)?.clone() || null;
    this.rollOnSurface(b || a);
  }

  updateDoughShape() {
    const progress = THREE.MathUtils.clamp(this.rollProgress, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 1.45);
    const scale = 1 + eased * .43;
    this.dough.scale.set(scale, 1 - eased * .1, scale);
  }

  applySauceBetweenLocal(a, b) {
    if (this.isInOven) return;
    this.bindCurrentOrder();
    if (this.rollProgress < .999) {
      if (this.lastStage !== 'need-roll') {
        this.lastStage = 'need-roll';
        this.ui.showToast('Abra a massa com o rolo antes de colocar o molho.');
      }
      return;
    }
    const maxCenter = this.fillRadius - this.sauceStampRadius - .003;
    const start = this.clampPointToPizza(a || b, maxCenter);
    const end = this.clampPointToPizza(b || a, maxCenter);
    const newCells = this.countNewCellsAlongSegment(this.sauceMask, start, end, .108);
    if (!newCells) return;
    const sauceGrams = newCells * INGREDIENTS.sauce.gramsPerCell;
    if (!this.consumeStockIngredient('sauce', sauceGrams)) return;
    this.paintSauceSegment(start, end);
    this.markCellsAlongSegment(this.sauceMask, start, end, .108);
    this.updateUI();
    if (this.sauceProgress >= .999 && !['sauced', 'cheesed', 'topped'].includes(this.lastStage)) {
      this.lastStage = 'sauced';
      this.ui.showToast('Boa! Agora espalhe a muçarela por toda a pizza.');
    }
  }

  paintSauceSegment(a, b) {
    const distance = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(distance / .034));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const raw = this.paintRaw.set(
        THREE.MathUtils.lerp(a.x, b.x, t),
        0,
        THREE.MathUtils.lerp(a.z, b.z, t),
      );
      const center = this.clampPointToPizza(raw, this.fillRadius - this.sauceStampRadius - .003, this.paintClamped);
      if (this.sauceStampCount >= 720) continue;
      const patch = createBatchPiece(this.sauceGeometry, this.sauceMaterial);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(center.x, this.surfaceY + .002, center.z);
      patch.renderOrder = 2;
      patch.userData.pizzaTopping = true;
      patch.userData.pizzaFood = true;
      patch.userData.pizzaOwnedGeometry = true;
      addPiece(this.dough, patch);
      this.sauceStampCount++;
      if (this.sauceStampCount % 3 === 0 && this.sauceStampCount < 450) {
        const bit = createSauceBit(this.toppingMaterials);
        const spread = this.clampPointToPizza(this.paintSpread.set(
          center.x + (Math.random() - .5) * .16, 0, center.z + (Math.random() - .5) * .16,
        ), this.fillRadius - .012, this.paintRaw);
        bit.position.set(spread.x, this.surfaceY + .003, spread.z);
        bit.userData.pizzaTopping = true;
        bit.userData.pizzaFood = true;
        addPiece(this.dough, bit);
      }
    }
  }

  applyCheeseBetweenLocal(a, b) {
    if (this.isInOven) return;
    this.bindCurrentOrder();
    if (this.sauceProgress < .999) {
      if (this.lastStage !== 'need-sauce') {
        this.lastStage = 'need-sauce';
        this.ui.showToast('Cubra toda a massa com molho antes de colocar o queijo.');
      }
      return;
    }
    const maxPath = this.fillRadius - .072 - .010 - .003;
    const start = this.clampPointToPizza(a || b, maxPath);
    const end = this.clampPointToPizza(b || a, maxPath);
    const newCells = this.countNewCellsAlongSegment(this.cheeseMask, start, end, .112);
    if (!newCells) return;
    const cheeseGrams = newCells * INGREDIENTS.cheese.gramsPerCell;
    if (!this.consumeStockIngredient('cheese', cheeseGrams)) return;
    this.paintCheeseCells(start, end, .112);
    this.markCellsAlongSegment(this.cheeseMask, start, end, .112);
    this.updateUI();
    if (this.cheeseProgress >= .999 && !['cheesed', 'topped'].includes(this.lastStage)) {
      this.lastStage = 'cheesed';
      this.ui.showToast('Muçarela distribuída! Escolha as coberturas e preencha toda a pizza.');
    }
  }

  // Os fiapos são criados só nas áreas recém-cobertas: a quantidade fica limitada
  // pelo tamanho da pizza, não importa quantas passadas o jogador faça.
  paintCheeseCells(a, b, radius) {
    for (const cell of this.cells) {
      if (this.cheeseMask.has(cell.id) || distanceToSegmentSquared(cell.x, cell.z, a.x, a.z, b.x, b.z) > radius * radius) continue;
      for (let j = 0; j < 7; j++) {
        const raw = this.paintRaw.set(cell.x + (Math.random() - .5) * .05, 0, cell.z + (Math.random() - .5) * .05);
        const position = this.clampPointToPizza(raw, this.fillRadius - .010 - .003, this.paintClamped);
        const shred = createCheeseShred(this.cheeseMaterials);
        shred.position.set(position.x, this.surfaceY + .004 + Math.random() * .004, position.z);
        shred.rotation.set((Math.random() - .5) * .25, Math.random() * Math.PI * 2, (Math.random() - .5) * .25);
        shred.renderOrder = 3;
        shred.userData.pizzaTopping = true;
        shred.userData.pizzaFood = true;
        shred.userData.pizzaCheese = true;
        addPiece(this.dough, shred);
        this.cheeseStampCount++;
      }
    }
  }

  applyToppingBetweenLocal(a, b, ingredientId) {
    if (this.isInOven) return;
    if (this.preparingNext && !(this.orders?.tickets?.filter((t) => !t.cook).length > 1)) {
      if (this.lastStage !== 'wait-order') {
        this.lastStage = 'wait-order';
        this.ui.showToast('Massa adiantada! As coberturas entram depois que você entregar o pedido atual.');
      }
      return;
    }
    this.bindCurrentOrder();
    if (this.cheeseProgress < .999) {
      if (this.lastStage !== 'need-cheese') {
        this.lastStage = 'need-cheese';
        this.ui.showToast('Espalhe a muçarela antes de adicionar as coberturas.');
      }
      return;
    }
    if (!this.toppingMaterials[ingredientId]) return;
    const maxPath = this.fillRadius - .052 - this.getToppingFootprint(ingredientId) - .004;
    const start = this.clampPointToPizza(a || b, maxPath);
    const end = this.clampPointToPizza(b || a, maxPath);
    const completed = this.paintToppingSegment(start, end, ingredientId);
    if (!completed) {
      // InventorySystem já emite o aviso de estoque insuficiente; não repetir
      // uma notificação a cada evento de movimento do mouse.
      this.updateUI();
      return;
    }
    this.markCellsAlongSegment(this.toppingMask, start, end, .108);
    this.updateUI();
    if (this.toppingProgress >= .999 && this.lastStage !== 'topped') {
      this.lastStage = 'topped';
      this.ui.showToast('Pizza coberta por toda a superfície! Pegue a pá e leve ao forno.');
    }
  }

  paintToppingSegment(a, b, ingredientId) {
    const distance = Math.hypot(b.x - a.x, b.z - a.z);
    const spacing = ingredientId === 'olive' ? .052 : .058;
    const steps = Math.max(1, Math.ceil(distance / spacing));
    const footprint = this.getToppingFootprint(ingredientId);
    const placementRadius = this.fillRadius - footprint - .004;
    for (let i = 0; i <= steps; i++) {
      if (this.toppingPieceCount >= 1250) return false;
      const t = i / steps;
      const centerX = THREE.MathUtils.lerp(a.x, b.x, t);
      const centerZ = THREE.MathUtils.lerp(a.z, b.z, t);
      const count = ingredientId === 'olive' || ingredientId === 'pepper' ? 4 : 3;
      for (let n = 0; n < count; n++) {
        const angle = Math.random() * Math.PI * 2;
        const scatter = Math.random() * .052;
        const raw = this.paintRaw.set(
          centerX + Math.cos(angle) * scatter,
          0,
          centerZ + Math.sin(angle) * scatter,
        );
        const position = this.clampPointToPizza(raw, placementRadius, this.paintClamped);
        const piece = this.createToppingPiece(ingredientId, position.x, position.z, footprint);
        if (!piece) continue;
        const amountGrams = INGREDIENTS[ingredientId]?.gramsPerUse || 2;
        if (!this.consumeStockIngredient(ingredientId, amountGrams)) {
          this.removeLastToppingSpot();
          return false;
        }
        addPiece(this.dough, piece);
        this.toppingPieceCount++;
      }
      this.toppingStampCount++;
    }
    return true;
  }

  createToppingPiece(type, x, z, footprint = this.getToppingFootprint(type)) {
    // Consulta somente as células vizinhas, em vez de percorrer todas as
    // coberturas já colocadas na pizza. A distância continua idêntica à regra
    // anterior: somente peças do mesmo ingrediente e com distância < mínimo.
    const minimum = footprint * 1.45;
    if (this.toppingSpatialGrid.hasNearby(type, x, z, minimum)) return null;

    const mesh = createTopping(type, this.toppingMaterials);
    if (!mesh) return null;

    const spot = { type, x, z };
    this.toppingSpots.push(spot);
    this.toppingSpatialGrid.insert(spot);

    // Pequena variação de altura para ingredientes diferentes não piscarem.
    mesh.position.set(x, this.surfaceY + .014 + Math.random() * .004, z);
    mesh.userData.pizzaTopping = true;
    mesh.userData.pizzaFood = true;
    return mesh;
  }

  removeLastToppingSpot() {
    const spot = this.toppingSpots.pop();
    if (spot) this.toppingSpatialGrid.remove(spot);
    return spot || null;
  }

  get rollProgress() { return this.rollMask.size / this.cells.length; }
  get sauceProgress() { return this.sauceMask.size / this.cells.length; }
  get cheeseProgress() { return this.cheeseMask.size / this.cells.length; }
  get toppingProgress() { return this.toppingMask.size / this.cells.length; }

  isReadyForOven() {
    return this.rollProgress >= .999 && this.sauceProgress >= .999 && this.cheeseProgress >= .999 && this.toppingProgress >= .999;
  }

  getOvenRequirementMessage() {
    if (this.rollProgress < .999) return 'Faça movimentos de vai e volta com o rolo sobre a massa até ela ficar completamente aberta.';
    if (this.sauceProgress < .999) return `Cubra toda a pizza com molho: ${Math.round(this.sauceProgress * 100)}%.`;
    if (this.cheeseProgress < .999) return `Cubra toda a pizza com muçarela: ${Math.round(this.cheeseProgress * 100)}%.`;
    if (this.toppingProgress < .999) return `Preencha toda a superfície com coberturas: ${Math.round(this.toppingProgress * 100)}%.`;
    return '';
  }

  tryLoadPizzaOnPeel(peel, camera) {
    this.bindCurrentOrder();
    if (!peel || !camera || this.isInOven || this.isOnFinishingBoard || this.dough.parent === peel || this.deliveryComplete) return false;

    // Não precisa acertar o centro da pizza com a mira: basta chegar perto da
    // bancada. A pizza encaixa automaticamente no centro da pá ao pressionar E.
    this.scene.updateMatrixWorld(true);
    this.dough.updateMatrixWorld(true);
    const doughWorld = this.dough.getWorldPosition(new THREE.Vector3());
    const distance = Math.hypot(camera.position.x - doughWorld.x, camera.position.z - doughWorld.z);
    if (distance > 2.85) {
      this.ui.showToast('Chegue mais perto da bancada de preparo e pressione E. A pizza será encaixada automaticamente na pá.');
      return false;
    }

    const requirement = this.getOvenRequirementMessage();
    if (requirement) {
      this.ui.showToast(requirement);
      return false;
    }
    this.scene.updateMatrixWorld(true);
    peel.updateMatrixWorld(true);
    peel.attach(this.dough);
    this.dough.position.set(0, .051, -.025);
    this.dough.rotation.set(0, 0, 0);
    this.dough.userData.pickup = null;
    const doughPickupIndex = this.world.pickups.indexOf(this.dough);
    if (doughPickupIndex >= 0) this.world.pickups.splice(doughPickupIndex, 1);
    this.ui.showToast('Pizza encaixada na pá! Agora leve-a até o forno.');
    return true;
  }

  handlePeelAtOven(peel) {
    if (!peel) return false;
    if (this.isInOven) {
      if (this.bakeState === 'baking') {
        if (this.ovenDoorOpen) {
          this.ovenDoorOpen = false;
          this.ui.showToast('Porta fechada novamente. A pizza continua assando.');
          this.updateOvenUI();
        } else {
          this.ui.showToast('A pizza ainda está assando. Aguarde o ponto ideal antes de abrir.');
        }
        return true;
      }
      if (!this.ovenDoorOpen) {
        this.ovenDoorOpen = true;
        this.ui.showToast('Porta aberta. Pressione E novamente para retirar a pizza com a pá.');
        this.updateOvenUI();
        return true;
      }
      this.scene.updateMatrixWorld(true);
      peel.updateMatrixWorld(true);
      peel.attach(this.dough);
      this.dough.position.set(0, .051, -.025);
      this.dough.rotation.set(0, 0, 0);
      this.isInOven = false;
      this.isOnFinishingBoard = false;
      this.ui.showToast(this.bakeState === 'burnt' ? 'Pizza retirada, mas passou do ponto! Leve-a à bancada de finalização.' : 'Pizza retirada do forno no ponto! Leve-a à bancada de finalização.');
      this.updateOvenUI();
      return true;
    }

    if (this.dough.parent !== peel) {
      // A pá vazia também pode abrir/fechar a porta e retirar uma pizza que esteja assando.
      this.toggleOvenDoor();
      return true;
    }
    if (!this.ovenDoorOpen) {
      this.ovenDoorOpen = true;
      this.ui.showToast('Porta aberta. Pressione E novamente para colocar a pizza no forno.');
      this.updateOvenUI();
      return true;
    }
    const requirement = this.getOvenRequirementMessage();
    if (requirement) {
      this.ui.showToast(requirement);
      return true;
    }
    if (this.ovenBlocked?.()) {
      this.ui.showToast('Forno cheio: espere sair uma pizza da equipe ou amplie o forno.');
      return true;
    }

    this.scene.attach(this.dough);
    this.dough.position.set(2.35, .82, -2.52);
    this.dough.rotation.set(0, 0, 0);
    this.isInOven = true;
    this.isOnFinishingBoard = false;
    this.bakeProgress = 0;
    this.bakeState = 'baking';
    this.ovenDoorOpen = false;
    this.updateOvenUI();
    this.ui.showToast('Pizza no forno! Fique de olho no ponto e retire-a com a pá.');
    return true;
  }


  tryUnloadPizzaAtFinishingStation(peel, camera) {
    this.bindCurrentOrder();
    if (!peel || !camera || this.isInOven || this.dough.parent !== peel || !this.finishAnchor) return false;
    if (!['ready', 'burnt'].includes(this.bakeState)) {
      this.ui.showToast('A pizza precisa sair do forno antes de ir para a bancada de finalização.');
      return false;
    }
    this.scene.updateMatrixWorld(true);
    const stationPosition = this.finishAnchor.getWorldPosition(new THREE.Vector3());
    const distance = Math.hypot(camera.position.x - stationPosition.x, camera.position.z - stationPosition.z);
    if (distance > 3.2) {
      this.ui.showToast('Aproxime-se da bancada de finalização e pressione E para colocar a pizza.');
      return false;
    }

    this.finishAnchor.updateMatrixWorld(true);
    this.finishAnchor.attach(this.dough);
    // A base da massa já começa 2 mm acima da origem local; manter o root em
    // zero apoia a pizza no tampo sem criar uma folga vertical desnecessária.
    this.dough.position.set(0, 0, 0);
    this.dough.rotation.set(0, 0, 0);
    this.isOnFinishingBoard = true;
    this.selectedSliceCount = 8;
    this.cutLines = [];
    this.cutSlices = [];
    this.packedSliceIndices.clear();
    this.boxClosed = false;
    this.boxLidTarget = -1.92;
    this.boxPickupRegistered = false;
    this.pizzaBoxLid.rotation.x = -1.92;
    this.ui.showToast('Pizza na bancada! Pegue o cortador e clique quatro vezes na pizza para dividi-la em 8 fatias.');
    this.updateFinalizationUI();
    return true;
  }

  getFinishingPizzaHit(camera) {
    if (!this.isOnFinishingBoard || this.isInOven || this.cutRoot || !camera || !this.dough) return null;
    // O corte precisa da câmera e da transformação da massa, não da cena inteira.
    camera.updateWorldMatrix(true, false);
    this.dough.updateWorldMatrix(true, false);
    const surface = this.dough.localToWorld(new THREE.Vector3(0, .046, 0));
    this.raycaster.setFromCamera(this.center, camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -surface.y);
    const point = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (!point || !this.isInsideDough(point)) return null;
    return { point, localPoint: this.toDoughLocal(point) };
  }

  clearCutMarks() {
    if (!this.dough) return;
    const marks = this.dough.children.filter((child) => child.userData.isPizzaCutMark);
    for (const mark of marks) {
      this.dough.remove(mark);
      mark.geometry?.dispose?.();
    }
  }

  performNextCut(camera) {
    if (this.cutRoot) {
      this.ui.showToast('A pizza já foi cortada. Pegue as fatias e coloque na caixa aberta.');
      return false;
    }
    if (!this.isOnFinishingBoard) {
      this.ui.showToast('Coloque a pizza na bancada de finalização antes de cortar.');
      return false;
    }

    // O jogador só precisa mirar em qualquer parte da pizza e clicar uma vez.
    // O sistema cria automaticamente um corte completo, passando pelo centro.
    const hit = this.getFinishingPizzaHit(camera);
    if (!hit) {
      this.ui.showToast('Mire em qualquer parte da pizza e clique para cortar.');
      return false;
    }

    const required = this.selectedSliceCount / 2;
    if (this.cutLines.length >= required) return false;

    // Os cortes seguintes são distribuídos automaticamente em ângulos iguais.
    // Isso elimina a necessidade de arrastar o cortador com precisão.
    const angle = (this.cutLines.length * Math.PI) / required;
    const radius = this.baseRadius * .96;
    const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const start = direction.clone().multiplyScalar(-radius);
    const end = direction.clone().multiplyScalar(radius);

    this.cutLines.push({ angle, start: start.clone(), end: end.clone() });
    this.addCutMark(start, end);
    this.ui.showToast(`Corte ${this.cutLines.length} de 4 concluído — faltam ${Math.max(0, 4 - this.cutLines.length)}.`);
    this.updateFinalizationUI();

    if (this.cutLines.length >= required) {
      this.ui.showToast('Pizza cortada em 8 fatias! Elas permanecem alinhadas sobre a tábua.');
      this.splitPizzaIntoSlices();
    }
    return true;
  }


  addCutMark(start, end) {
    const a = new THREE.Vector3(start.x, .056, start.z);
    const b = new THREE.Vector3(end.x, .056, end.z);
    const direction = b.clone().sub(a);
    const curve = new THREE.LineCurve3(a, b);
    const geometry = new THREE.TubeGeometry(curve, 1, .0028, 6, false);
    const line = new THREE.Mesh(geometry, this.cutMarkMaterial);
    line.userData.isPizzaCutMark = true;
    line.position.y = .001;
    line.renderOrder = 5;
    this.dough.add(line);
    this.cutLines[this.cutLines.length - 1].mark = line;
  }

  createWedgeShape(radius, startAngle, endAngle) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(radius * Math.cos(startAngle), radius * Math.sin(startAngle));
    shape.absarc(0, 0, radius, startAngle, endAngle, false);
    shape.lineTo(0, 0);
    return shape;
  }

  createWedgeMesh(radius, startAngle, endAngle, depth, topY, material) {
    // Geometria de setor construída diretamente no plano XZ. A versão anterior
    // extrudava uma Shape 2D e rotacionava o resultado; dependendo da origem e
    // da transformação acumulada da massa, os setores podiam parecer deslocados
    // ou empilhados fora da tábua. Aqui cada fatia tem topo, fundo e laterais
    // explícitos, todos no mesmo sistema local horizontal da pizza.
    const geometry = new THREE.BufferGeometry();
    const positions = [];
    const bottomY = topY - depth;
    const segments = 20;
    const arc = [];

    for (let i = 0; i <= segments; i++) {
      const angle = startAngle + (endAngle - startAngle) * (i / segments);
      arc.push({
        x: radius * Math.cos(angle),
        z: radius * Math.sin(angle),
      });
    }

    const centerBottom = { x: 0, y: bottomY, z: 0 };
    const centerTop = { x: 0, y: topY, z: 0 };
    const addTriangle = (a, b, c) => {
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    };
    const addQuad = (a, b, c, d) => {
      addTriangle(a, b, c);
      addTriangle(a, c, d);
    };

    for (let i = 0; i < segments; i++) {
      const current = arc[i];
      const next = arc[i + 1];
      const currentBottom = { x: current.x, y: bottomY, z: current.z };
      const nextBottom = { x: next.x, y: bottomY, z: next.z };
      const currentTop = { x: current.x, y: topY, z: current.z };
      const nextTop = { x: next.x, y: topY, z: next.z };

      // Topo voltado para cima e fundo voltado para baixo.
      addTriangle(centerTop, nextTop, currentTop);
      addTriangle(centerBottom, currentBottom, nextBottom);
      // Parede curva externa.
      addQuad(currentBottom, currentTop, nextTop, nextBottom);
    }

    const first = arc[0];
    const last = arc[arc.length - 1];
    const firstBottom = { x: first.x, y: bottomY, z: first.z };
    const firstTop = { x: first.x, y: topY, z: first.z };
    const lastBottom = { x: last.x, y: bottomY, z: last.z };
    const lastTop = { x: last.x, y: topY, z: last.z };
    // Duas faces radiais fecham a espessura na linha de cada corte.
    addQuad(centerBottom, centerTop, firstTop, firstBottom);
    addQuad(centerBottom, lastBottom, lastTop, centerTop);

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  splitPizzaIntoSlices() {
    if (this.cutRoot || !this.isOnFinishingBoard) return false;
    const oldDough = this.dough;
    const parent = oldDough.parent || this.scene;
    const children = [...oldDough.children];
    const baseMesh = children.find((child) => child.userData.pizzaBase);
    const topMesh = children.find((child) => child.userData.pizzaTop);
    const crustMesh = children.find((child) => child.userData.pizzaCrust);
    if (!baseMesh || !topMesh || !crustMesh) {
      this.ui.showToast('Não foi possível separar a pizza. A base visual não foi encontrada.');
      return false;
    }

    const cutRoot = new THREE.Group();
    cutRoot.name = 'Pizza cortada';
    cutRoot.position.copy(oldDough.position);
    cutRoot.quaternion.copy(oldDough.quaternion);
    cutRoot.scale.copy(oldDough.scale);
    cutRoot.userData.isPizzaRoot = true;
    parent.add(cutRoot);

    const count = this.selectedSliceCount;
    const sector = (Math.PI * 2) / count;
    const gap = .012;
    const meltLayer = this.meltLayer;
    const foodChildren = children.filter((child) => child.userData.pizzaFood || (child.userData.pizzaTopping && !child.userData.pizzaBase && !child.userData.pizzaTop && !child.userData.pizzaCrust));
    const slices = [];
    // Uma cópia de cada material da massa para todas as fatias.
    const wedgeMaterial = (source) => {
      const copy = source.clone();
      copy.side = THREE.DoubleSide;
      // A pizza cortada cria uma cópia de material compartilhada pelas fatias.
      // Marcá-la permite que disposePizzaObject a libere uma única vez no fim
      // do ciclo, sem tocar no material da massa-template nem nos materiais
      // compartilhados do sistema de ingredientes.
      copy.userData.pizzaCycleOwned = true;
      return copy;
    };
    const baseMaterial = wedgeMaterial(baseMesh.material);
    const topMaterial = wedgeMaterial(topMesh.material);
    const crustMaterial = crustMesh.material.clone();

    for (let index = 0; index < count; index++) {
      const start = index * sector + gap * .5;
      const end = (index + 1) * sector - gap * .5;
      const middle = (start + end) * .5;
      const slice = new THREE.Group();
      slice.name = `Fatia ${index + 1}`;
      slice.userData.sliceIndex = index;
      slice.userData.pickup = {
        name: `Fatia ${index + 1}`,
        description: 'Fatia de pizza assada',
        type: 'pizzaSlice',
        holdDistance: .98,
        bottomOffset: -.01,
      };

      const baseWedge = this.createWedgeMesh(.29, start, end, .034, .036, baseMaterial);
      const topWedge = this.createWedgeMesh(.265, start, end, .008, .044, topMaterial);
      baseWedge.userData.pizzaOwnedGeometry = true;
      topWedge.userData.pizzaOwnedGeometry = true;
      slice.add(baseWedge, topWedge);

      const melt = new THREE.Mesh(
        new THREE.CircleGeometry(this.fillRadius, 18, -end, end - start).rotateX(-Math.PI / 2),
        this.meltMaterial,
      );
      melt.userData.pizzaOwnedGeometry = true;
      melt.userData.pizzaCheese = true;
      melt.position.y = meltLayer.position.y;
      melt.visible = meltLayer.visible;
      slice.add(melt);

      const crustGeometry = createCrustGeometry(start, end);
      toastCrust(crustGeometry, this.toastLevel);
      const crust = new THREE.Mesh(crustGeometry, crustMaterial);
      crust.position.copy(crustMesh.position);
      crust.scale.copy(crustMesh.scale);
      crust.castShadow = true;
      crust.userData.pizzaOwnedGeometry = true;
      crust.userData.pizzaOwnedMaterial = true;
      slice.add(crust);

      for (const child of foodChildren) {
        if (child.userData.pizzaBatch) continue; // lotes são repartidos depois
        const angle = normalizeAngle(Math.atan2(child.position.z, child.position.x));
        const childIndex = Math.min(count - 1, Math.floor(angle / sector));
        if (childIndex === index) {
          const copy = child.clone(true);
          // clone() copia userData via JSON: o cache de destaque viraria objetos
          // simples (não-materiais) e quebraria o render ao mirar na fatia.
          copy.traverse((node) => { if (node.userData) delete node.userData.pmHighlight; });
          slice.add(copy);
        }
      }

      // Todas as oito fatias compartilham o mesmo centro local. As pequenas
      // folgas angulares entre os setores já deixam os cortes visíveis; não
      // deslocamos cada grupo radialmente para evitar que a pizza se desmonte
      // visualmente ou pareça cair para fora da bancada.
      slice.position.set(0, 0, 0);
      slice.userData.spreadDir = { x: Math.cos(middle), z: Math.sin(middle) };
      cutRoot.add(slice);
      slices.push(slice);
      this.world.pickups.push(slice);
    }

    for (const batch of foodChildren.filter((child) => child.userData.pizzaBatch)) {
      splitBatch(batch, slices, (position) => Math.min(count - 1, Math.floor(normalizeAngle(Math.atan2(position.z, position.x)) / sector)));
    }

    parent.remove(oldDough);
    // A massa original não existe mais: remove da lista de pickups para não
    // deixar um obstáculo "fantasma" nem um alvo de raycast invisível.
    const oldIndex = this.world.pickups.indexOf(oldDough);
    if (oldIndex >= 0) this.world.pickups.splice(oldIndex, 1);
    // A massa inteira não volta a ser usada (a camada derretida é reaproveitada).
    oldDough.remove(meltLayer);
    disposePizzaObject(oldDough);
    this.sliceSpreadTime = 0;
    this.dough = cutRoot;
    this.cutRoot = cutRoot;
    this.cutRootScale.copy(cutRoot.scale);
    this.cutSlices = slices;
    this.world.pizzaDough = cutRoot;
    this.ui.showToast(`Pizza dividida em ${count} fatias! Pegue cada fatia e coloque na caixa aberta.`);
    this.updateFinalizationUI();
    return true;
  }

  placeSliceInBox(slice) {
    if (!slice || !this.cutSlices.includes(slice) || this.boxClosed || !this.pizzaBoxHolder) return false;
    const index = slice.userData.sliceIndex;
    if (this.packedSliceIndices.has(index)) return false;
    this.scene.updateMatrixWorld(true);
    this.pizzaBoxHolder.add(slice);
    slice.position.set(0, 0, 0);
    slice.rotation.set(0, 0, 0);
    slice.scale.copy(this.cutRootScale);
    slice.userData.pickup = null;
    const pickupIndex = this.world.pickups.indexOf(slice);
    if (pickupIndex >= 0) this.world.pickups.splice(pickupIndex, 1);
    this.packedSliceIndices.add(index);
    this.ui.showToast(`Fatia colocada na caixa (${this.packedSliceIndices.size}/${this.selectedSliceCount}).`);
    this.updateFinalizationUI();
    if (this.packedSliceIndices.size === this.selectedSliceCount) {
      this.ui.showToast('Todas as fatias estão na caixa! Olhe para a caixa e pressione E para fechar.');
    }
    return true;
  }

  interactWithPizzaBox() {
    if (!this.cutRoot || this.boxClosed) {
      this.ui.showToast('A caixa será liberada depois de colocar todas as fatias.');
      return false;
    }
    if (this.packedSliceIndices.size < this.selectedSliceCount) {
      const remaining = this.selectedSliceCount - this.packedSliceIndices.size;
      this.ui.showToast(`Ainda faltam ${remaining} fatia(s). Pegue-as na bancada e coloque dentro da caixa.`);
      return false;
    }
    this.bindCurrentOrder();
    if (this.orders && !this.boundOrderId) {
      this.ui.showToast('Aguarde um cliente chegar ao balcão para vincular esta pizza ao pedido correto.');
      return false;
    }
    this.pizzaBox.userData.orderId = this.boundOrderId;
    this.boxClosed = true;
    this.boxLidTarget = 0;
    this.ui.showToast('Caixa fechando... Depois pegue a embalagem e leve ao balcão de atendimento.');
    this.updateFinalizationUI();
    return true;
  }

  deliverBox(box) {
    if (!box || box !== this.pizzaBox || !this.boxClosed || !this.boxPickupRegistered) {
      this.ui.showToast('Feche a caixa antes de levar ao balcão.');
      return false;
    }

    const snapshot = this.getOrderSnapshot();
    const orderId = box.userData.orderId || this.boundOrderId;
    const result = this.orders
      ? this.orders.completeCurrent(snapshot, orderId)
      : { stars: this.bakeState === 'burnt' ? 2 : 5, mood: 'Pedido entregue.' };
    if (!result) return false;

    const pickupIndex = this.world.pickups.indexOf(box);
    if (pickupIndex >= 0) this.world.pickups.splice(pickupIndex, 1);
    box.userData.pickup = null;
    box.visible = false;
    this.deliveryComplete = true;
    this.resetTimer = 3.2;
    const stars = result.stars;
    this.ui.showToast(`Pedido ${orderId || ''} entregue! ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)} — ${result.mood}`);
    this.updateFinalizationUI();
    return true;
  }

  cloneDough() {
    const dough = this.doughTemplate.clone(true);
    dough.traverse((node) => {
      if (!node.isMesh) return;
      if (node.userData?.pizzaCrust && node.geometry) {
        node.geometry = node.geometry.clone();
        node.userData.pizzaCycleGeometry = true;
      }
      if (!node.material) return;
      const cloneMaterial = (material) => {
        const copy = material.clone();
        copy.userData.pizzaCycleOwned = true;
        return copy;
      };
      node.material = Array.isArray(node.material)
        ? node.material.map(cloneMaterial)
        : cloneMaterial(node.material);
    });
    return dough;
  }

  // Ajuda do pizzaiolo na massa do jogador. Nível 1: abre e passa o molho;
  // nível 2: também queijo e coberturas. Devolve true quando a parte dele acaba.
  // O que falta para o pizzaiolo deixar a massa pronta; null se não há massa livre na bancada.
  prepNeeds(level) {
    if (this.isInOven || this.isOnFinishingBoard || this.cutRoot || this.deliveryComplete || this.dough.parent !== this.scene) return null;
    const missing = (mask) => this.cells.filter((cell) => !mask.has(cell.id)).length;
    const sauce = missing(this.sauceMask) * INGREDIENTS.sauce.gramsPerCell;
    const cheese = level >= 2 ? missing(this.cheeseMask) * INGREDIENTS.cheese.gramsPerCell : 0;
    return { sauce, cheese, work: this.rollProgress < .999 || sauce > 0 || cheese > 0 };
  }

  // Preparo instantâneo do pizzaiolo. Nível 1: massa aberta e molho; nível 2: também o queijo.
  instantPrep(level) {
    if (!this.prepNeeds(level)) return false;
    if (this.rollProgress < .999) {
      this.rollEffort = 1;
      this.rollCompletedTravel = this.rollTravelRequired;
      this.applyRollProgress();
    }
    const cover = (mask, apply) => {
      for (const cell of this.cells) {
        if (mask.has(cell.id)) continue;
        const point = new THREE.Vector3(cell.x, 0, cell.z);
        apply(point, point);
      }
    };
    cover(this.sauceMask, (a, b) => this.applySauceBetweenLocal(a, b));
    if (level >= 2) cover(this.cheeseMask, (a, b) => this.applyCheeseBetweenLocal(a, b));
    return true;
  }

  // Joga fora a pizza em andamento (qualquer etapa). O pedido continua na fila.
  discardPizza(held = null) {
    gameAudio.play('trash');
    if (this.deliveryComplete || this.boxClosed) {
      this.ui.showToast('Esta pizza já está embalada: entregue-a ao cliente.');
      return false;
    }
    const started = this.isInOven || this.isOnFinishingBoard || this.cutRoot || this.rollProgress > 0 || this.dough.parent !== this.scene;
    if (!started) {
      this.ui.showToast('Não há pizza para jogar fora. Segure a pá com a pizza ou prepare uma massa.');
      return false;
    }
    if (held && this.dough.parent === held) held.remove(this.dough);
    this.onWaste?.();
    this.resetPizzaCycle();
    this.ui.showToast('Pizza jogada no lixo. O pedido continua: faça outra.');
    return true;
  }

  // Perto o bastante da massa para encaixá-la na pá. Longe dela, E solta a pá.
  isNearDough(camera) {
    if (!camera || this.dough.parent === null) return false;
    this.scene.updateMatrixWorld(true);
    this.dough.updateMatrixWorld(true);
    const doughWorld = this.dough.getWorldPosition(new THREE.Vector3());
    return Math.hypot(camera.position.x - doughWorld.x, camera.position.z - doughWorld.z) <= 2.85;
  }

  canLoadOnPeel() {
    return !this.isInOven && !this.isOnFinishingBoard && !this.deliveryComplete && !this.cutRoot;
  }

  // Estado de preparo de uma massa: é o que se troca para trabalhar na próxima.
  freshPrepState() {
    const dough = this.cloneDough();
    dough.name = 'Próxima massa de pizza';
    dough.position.copy(this.doughHomePosition);
    dough.rotation.copy(this.doughHomeRotation);
    dough.scale.copy(this.doughHomeScale);
    dough.userData.pickup = null;
    return {
      dough,
      rollMask: new Set(), sauceMask: new Set(), cheeseMask: new Set(), toppingMask: new Set(),
      rollEffort: 0, rollCompletedTravel: 0, rollStrokeTravel: 0, rollDirection: 0, rollDirectionChanges: 0, rollLastPoint: null,
      lastStage: 'raw', sauceStampCount: 0, cheeseStampCount: 0, toppingStampCount: 0, toppingPieceCount: 0, toppingSpots: [],
      toppingSpatialGrid: new ToppingSpatialGrid(TOPPING_GRID_CELL_SIZE),
      pizzaIngredientCostCents: 0, pizzaIngredientQualityWeight: 0, pizzaIngredientQualityGrams: 0,
      // Materiais próprios: a próxima massa não pode dourar junto com a que está no forno.
      sauceMaterial: new THREE.MeshStandardMaterial({ color: 0xb92a1b, roughness: .3, side: THREE.DoubleSide }),
      cheeseMaterials: createCheeseMaterials(),
      boundOrderId: null,
      isInOven: false,
    };
  }

  startNextDough() {
    if (this.nextPrep) return;
    this.nextPrep = this.freshPrepState();
    this.scene.add(this.nextPrep.dough);
    this.ui.showToast('Pizza no forno! Pressione E para soltar a pá e já vá preparando a próxima massa.');
    this.onNext((self) => self.updateUI());
  }

  // Executa uma ação de preparo na próxima massa, preservando a pizza atual.
  onNext(action) {
    if (!this.nextPrep || this.preparingNext) return action(this);
    const keys = Object.keys(this.nextPrep);
    const current = {};
    for (const key of keys) { current[key] = this[key]; this[key] = this.nextPrep[key]; }
    this.preparingNext = true;
    try {
      return action(this);
    } finally {
      for (const key of keys) { this.nextPrep[key] = this[key]; this[key] = current[key]; }
      this.preparingNext = false;
    }
  }

  // Depois da entrega, a massa adiantada passa a ser a pizza atual.
  adoptNextDough() {
    const next = this.nextPrep;
    if (!next) return;
    this.nextPrep = null;
    const fresh = this.dough;
    next.dough.name = fresh.name;
    next.dough.userData.pickup = next.rollEffort === 0 ? fresh.userData.pickup : null;
    this.scene.remove(fresh);
    const index = this.world.pickups.indexOf(fresh);
    if (index >= 0) this.world.pickups.splice(index, 1);
    disposePizzaObject(fresh);
    this.sauceMaterial.dispose();
    this.cheeseMaterials.forEach((material) => material.dispose());
    Object.assign(this, next);
    this.dough.add(this.meltLayer);
    this.world.pizzaDough = this.dough;
    this.world.pizzaDoughTop = this.dough.children.find((child) => child.userData?.pizzaTop) || null;
    if (this.dough.userData.pickup) this.world.pickups.push(this.dough);
    this.updateUI();
  }

  resetPizzaCycle() {
    // Remove a pizza anterior, fatias que ainda estejam na bancada e qualquer
    // referência de pickup dinâmica antes de reconstruir o ciclo limpo.
    const oldDough = this.dough;
    const oldCutRoot = this.cutRoot;
    const dynamicItems = new Set([oldDough, oldCutRoot, ...this.cutSlices]);
    const disposed = new Set();
    this.meltLayer.parent?.remove(this.meltLayer);
    for (const item of dynamicItems) {
      if (!item) continue;
      disposePizzaObject(item, disposed);
      if (item.parent) item.parent.remove(item);
      const pickupIndex = this.world.pickups.indexOf(item);
      if (pickupIndex >= 0) this.world.pickups.splice(pickupIndex, 1);
    }

    this.meltLayer.parent?.remove(this.meltLayer);
    if (this.pizzaBoxHolder) {
      while (this.pizzaBoxHolder.children.length) {
        const slice = this.pizzaBoxHolder.children[0];
        this.pizzaBoxHolder.remove(slice);
      }
    }

    // Uma nova massa é clonada do template, mantendo os mesmos materiais,
    // geometria base e posição da estação de preparo.
    this.dough = this.cloneDough();
    this.dough.name = 'Massa de pizza';
    this.dough.position.copy(this.doughHomePosition);
    this.dough.rotation.copy(this.doughHomeRotation);
    this.dough.scale.copy(this.doughHomeScale);
    this.dough.userData.pickup = {
      name: 'Massa de pizza',
      description: 'Massa fresca para o próximo pedido',
      type: 'dough',
      bottomOffset: -.002,
      holdDistance: 1.12,
    };
    this.scene.add(this.dough);
    this.dough.add(this.meltLayer);
    this.world.pizzaDough = this.dough;
    this.world.pizzaDoughTop = this.dough.children.find((child) => child.userData?.pizzaTop) || null;
    this.world.pickups.push(this.dough);

    // A mesma caixa é reutilizada no ponto de finalização; não acumulamos
    // embalagens nem criamos novas geometrias a cada pedido.
    if (this.pizzaBox.parent !== this.scene) this.scene.add(this.pizzaBox);
    this.pizzaBox.position.copy(this.boxHomePosition);
    this.pizzaBox.rotation.copy(this.boxHomeRotation);
    this.pizzaBox.scale.copy(this.boxHomeScale);
    this.pizzaBox.visible = true;
    this.pizzaBox.userData.pickup = null;
    delete this.pizzaBox.userData.orderId;
    this.pizzaBox.userData.interaction = { ...this.boxInteraction };
    this.pizzaBoxLid.rotation.set(0, 0, 0);
    this.pizzaBoxLid.rotation.x = -1.92;
    const boxPickupIndex = this.world.pickups.indexOf(this.pizzaBox);
    if (boxPickupIndex >= 0) this.world.pickups.splice(boxPickupIndex, 1);
    if (!this.world.interactables.includes(this.pizzaBox)) this.world.interactables.push(this.pizzaBox);

    this.rollMask.clear();
    this.pizzaIngredientCostCents = 0;
    this.pizzaIngredientQualityWeight = 0;
    this.pizzaIngredientQualityGrams = 0;
    this.sauceMask.clear();
    this.cheeseMask.clear();
    this.toppingMask.clear();
    this.rollEffort = 0;
    this.rollCompletedTravel = 0;
    this.rollStrokeTravel = 0;
    this.rollDirection = 0;
    this.rollDirectionChanges = 0;
    this.rollLastPoint = null;
    this.lastStage = 'raw';
    this.sauceStampCount = 0;
    this.cheeseStampCount = 0;
    this.toppingStampCount = 0;
    this.toppingPieceCount = 0;
    this.toppingSpots = [];
    this.toppingSpatialGrid.clear();
    this.toastLevel = 0;
    this.meltMaterial.opacity = 0;
    this.meltMaterial.color.set(0xffffff);
    this.meltLayer.visible = false;
    this.meltLayer.position.y = this.surfaceY + .005;
    this.sauceMaterial.color.set(0xb92a1b);
    this.cheeseMaterials.forEach((material, index) => material.color.set([0xffe9ae, 0xfff2c9, 0xf7d98e][index] || 0xffe9ae));

    this.isInOven = false;
    this.bakeProgress = 0;
    this.bakeState = 'raw';
    this.ovenDoorOpen = false;
    this.ovenTempCurrent = this.ovenTempTarget;
    this.ovenStatusMessage = 'FORNO AQUECIDO';
    if (this.world.ovenDoor) this.world.ovenDoor.rotation.x = 0;

    this.isOnFinishingBoard = false;
    this.selectedSliceCount = 8;
    this.cutLines = [];
    this.cutSlices = [];
    this.cutRoot = null;
    this.cutRootScale.set(1, 1, 1);
    this.sliceSpreadTime = 1;
    this.packedSliceIndices.clear();
    this.boxClosed = false;
    this.boxLidTarget = -1.92;
    this.boxPickupRegistered = false;
    this.deliveryComplete = false;
    this.boundOrderId = null;
    this.resetTimer = 0;

    this.updateUI();
    this.updateOvenUI();
    this.updateFinalizationUI();
    this.adoptNextDough();
    this.ui.showToast('Bancada limpa. A próxima massa está pronta para ser preparada.');
  }

  updateFinalizationUI() {
    const totalCuts = this.selectedSliceCount / 2;
    const allSlicesPacked = this.cutRoot && this.packedSliceIndices.size >= this.selectedSliceCount;
    const status = this.deliveryComplete
      ? 'PEDIDO ENTREGUE'
      : this.boxClosed
        ? (this.boxPickupRegistered ? 'CAIXA FECHADA' : 'FECHANDO CAIXA')
        : allSlicesPacked
          ? 'FECHE A CAIXA'
          : this.cutRoot
            ? 'COLOQUE AS FATIAS NA CAIXA'
            : this.cutLines.length
              ? 'CONTINUE CORTANDO A PIZZA'
              : this.isOnFinishingBoard
                ? 'PRONTO PARA CORTAR — 8 FATIAS'
                : 'AGUARDANDO PIZZA';
    const help = this.deliveryComplete
      ? 'Entrega concluída. A bancada será preparada para o próximo pedido.'
      : this.boxClosed
        ? (this.boxPickupRegistered
          ? 'Pegue a caixa fechada e leve ao balcão de atendimento.'
          : 'Aguarde a tampa terminar de fechar.')
        : allSlicesPacked
          ? 'Todas as fatias estão na caixa. Mire nela e pressione E para fechar a tampa.'
          : this.cutRoot
            ? 'Pegue cada fatia separadamente e pressione E olhando para a caixa aberta.'
            : this.isOnFinishingBoard
              ? 'A pizza sempre será dividida em 8 fatias. Segure o cortador e clique quatro vezes em qualquer parte da pizza; cada clique faz um corte completo automaticamente.'
              : 'Retire a pizza do forno e leve-a à bancada de finalização.';
    this.ui.updateFinalizationStatus({
      status,
      sliceCount: this.selectedSliceCount,
      cutsDone: this.cutLines.length,
      cutsRequired: totalCuts,
      packed: this.packedSliceIndices.size,
      packedRequired: this.selectedSliceCount,
      visible: this.isOnFinishingBoard || Boolean(this.cutRoot) || this.deliveryComplete,
      help,
    });
  }

  toggleOvenDoor() {
    if (this.isInOven && this.bakeState === 'baking' && this.bakeProgress < 1) {
      this.ovenDoorOpen = !this.ovenDoorOpen;
    } else {
      this.ovenDoorOpen = !this.ovenDoorOpen;
    }
    this.ui.showToast(this.ovenDoorOpen ? 'Porta do forno aberta.' : 'Porta do forno fechada.');
    this.updateOvenUI();
  }

  adjustOvenTemperature(amount) {
    this.ovenTempTarget = THREE.MathUtils.clamp(this.ovenTempTarget + amount, 160, 320);
    this.ui.showToast(`Temperatura configurada para ${this.ovenTempTarget}°C.`);
    this.updateOvenUI();
  }

  update(delta = 0) {
    if (this.resetTimer > 0) {
      this.resetTimer = Math.max(0, this.resetTimer - delta);
      if (this.resetTimer <= 0) this.resetPizzaCycle();
    }
    if (this.cutRoot && this.sliceSpreadTime < 1) {
      this.sliceSpreadTime = Math.min(1, this.sliceSpreadTime + delta * 2.6);
      const eased = 1 - Math.pow(1 - this.sliceSpreadTime, 3);
      const offset = .009 * eased;
      for (const slice of this.cutSlices) {
        const dir = slice.userData.spreadDir;
        if (dir && slice.parent === this.cutRoot) slice.position.set(dir.x * offset, 0, dir.z * offset);
      }
    }
    const oven = this.world.ovenDoor;
    if (oven) {
      const target = this.ovenDoorOpen ? Math.PI / 2 : 0;
      oven.rotation.x = THREE.MathUtils.damp(oven.rotation.x, target, 5.5, delta);
    }

    if (this.pizzaBoxLid) {
      this.pizzaBoxLid.rotation.x = THREE.MathUtils.damp(this.pizzaBoxLid.rotation.x, this.boxLidTarget, 6.5, delta);
      if (this.boxClosed && !this.boxPickupRegistered && Math.abs(this.pizzaBoxLid.rotation.x - this.boxLidTarget) < .035) {
        this.boxPickupRegistered = true;
        const interactableIndex = this.world.interactables.indexOf(this.pizzaBox);
        if (interactableIndex >= 0) this.world.interactables.splice(interactableIndex, 1);
        this.pizzaBox.userData.interaction = null;
        this.pizzaBox.userData.pickup = {
          name: 'Caixa de pizza fechada',
          description: 'Pedido pronto para entrega',
          type: 'deliveryBox',
          holdDistance: 1.12,
          bottomOffset: -.01,
        };
        this.world.pickups.push(this.pizzaBox);
        this.ui.showToast('Caixa fechada! Pegue a embalagem e leve até o balcão de atendimento.');
        this.updateFinalizationUI();
      }
    }

    if (this.ovenDoorOpen) this.ovenTempCurrent = Math.max(80, this.ovenTempCurrent - delta * 7.5);
    else this.ovenTempCurrent = THREE.MathUtils.damp(this.ovenTempCurrent, this.ovenTempTarget, .42, delta);
    if (this.world.ovenFireLight) {
      this.world.ovenFireLight.intensity = THREE.MathUtils.mapLinear(this.ovenTempCurrent, 80, 320, 1.1, 4.2);
    }
    if (this.world.ovenInteriorMaterial) {
      this.world.ovenInteriorMaterial.emissiveIntensity = THREE.MathUtils.mapLinear(this.ovenTempCurrent, 80, 320, .18, .9);
    }

    if (this.isInOven && this.bakeState !== 'burnt') {
      const temperatureFactor = THREE.MathUtils.clamp(this.ovenTempCurrent / 230, .35, 1.35);
      const doorFactor = this.ovenDoorOpen ? .13 : 1;
      this.bakeProgress += (delta / this.bakeDuration) * temperatureFactor * doorFactor;
      if (this.bakeProgress >= 1.28) {
        this.bakeState = 'burnt';
        this.ui.showToast('Atenção! A pizza queimou. Retire-a do forno.');
      } else if (this.bakeProgress >= 1 && this.bakeState === 'baking') {
        this.bakeState = 'ready';
        this.ui.showToast('Pizza pronta! Abra o forno e retire com a pá.');
      }
      this.updateBakedAppearance();
    }
    this.updateOvenUI();
  }

  updateBakedAppearance() {
    const progress = THREE.MathUtils.clamp((this.bakeProgress - .55) / .7, 0, 1);
    // Os fios vão derretendo e virando uma camada contínua.
    const melt = THREE.MathUtils.clamp((this.bakeProgress - .15) / .7, 0, 1);
    this.meltLayer.visible = melt > 0;
    this.meltMaterial.opacity = melt;
    this.meltLayer.position.y = this.surfaceY + .004 + melt * .006;
    this.meltMaterial.color.set(0xffffff).lerp(new THREE.Color(0x9a5a2a), progress * .55);
    this.cheeseMaterials.forEach((m) => m.color.set(0xffe9ae).lerp(new THREE.Color(0xc07a2e), progress * .6));
    const toast = Math.round(THREE.MathUtils.clamp((this.bakeProgress - .35) / .8, 0, 1) * 20) / 20;
    const toastChanged = toast !== this.toastLevel;
    this.toastLevel = toast;
    const sauceColor = new THREE.Color(0xb52f23).lerp(new THREE.Color(0x65241b), progress * .35);
    this.sauceMaterial.color.copy(sauceColor);
    const doughMeshes = [];
    this.dough.traverse((node) => {
      if (!node.isMesh) return;
      if (node.userData.canCup && this.bakeProgress > .6) cupPepperoni(node, this.toppingMaterials);
      if (node.userData.pizzaCrust) {
        node.scale.y = 1 + melt * .25;
        if (toastChanged) toastCrust(node.geometry, toast);
      }
      if (!node.userData.pizzaTopping && !node.userData.pizzaCheese) doughMeshes.push(node);
    });
    for (const mesh of doughMeshes) {
      if (mesh.material?.color) {
        if (!mesh.userData.originalBakeColor) mesh.userData.originalBakeColor = mesh.material.color.clone();
        mesh.material.color.copy(mesh.userData.originalBakeColor).lerp(new THREE.Color(0x9c572d), progress * .32);
      }
    }
  }

  updateUI() {
    this.ui.updatePizzaProgress({
      rolled: this.rollProgress,
      sauce: this.sauceProgress,
      cheese: this.cheeseProgress,
      toppings: this.toppingProgress,
    });
  }

  updateOvenUI() {
    const progress = THREE.MathUtils.clamp(this.bakeProgress, 0, 1);
    const remaining = this.isInOven && this.bakeState === 'baking'
      ? Math.max(0, Math.ceil(this.bakeDuration * (1 - this.bakeProgress)))
      : 0;
    this.ui.updateOvenStatus({
      targetTemp: Math.round(this.ovenTempTarget),
      currentTemp: Math.round(this.ovenTempCurrent),
      doorOpen: this.ovenDoorOpen,
      state: this.bakeState,
      inOven: this.isInOven,
      progress,
      remaining,
    });
  }
}

function distanceToSegmentSquared(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  let t = lengthSq > 0 ? ((px - ax) * abx + (pz - az) * abz) / lengthSq : 0;
  t = THREE.MathUtils.clamp(t, 0, 1);
  const dx = px - (ax + abx * t);
  const dz = pz - (az + abz * t);
  return dx * dx + dz * dz;
}


function normalizeAngle(angle) {
  return ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
}

function normalizeHalfTurn(angle) {
  return ((angle % Math.PI) + Math.PI) % Math.PI;
}

function angleDifferenceHalfTurn(a, b) {
  const difference = Math.abs(normalizeHalfTurn(a) - normalizeHalfTurn(b));
  return Math.min(difference, Math.PI - difference);
}
