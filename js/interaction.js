import * as THREE from 'three';
import { makeShape, shapeFromBox, penetration, segmentHitsBox, floorHeight } from './collision.js';
import { FACADE_Z, CITY_EDGE_MIN_X, CITY_EDGE_MAX_X } from './worldLimits.js';
import { gameAudio } from './audio.js';
import { disposeObjectResources } from './resourceUtils.js';

// Passagens que não podem receber objetos soltos (porta automática e portinhola).
const RECOVERY_REACHES = Object.freeze([1, .75, .5]);

const KEEP_CLEAR = [
  { minX: -2.2, maxX: 2.2, minZ: FACADE_Z - .65, maxZ: FACADE_Z + .65, minY: 0, maxY: 2.6 },
  { minX: 3.03, maxX: 4.0, minZ: 3.5, maxZ: 4.5, minY: 0, maxY: 1.1 },
].map(shapeFromBox);

/** Sistema de mira, seleção, manipulação e uso de ferramentas. */
export class InteractionSystem {
  constructor(camera, world, ui, domElement, pizzaPreparation) {
    this.camera = camera;
    this.world = world;
    this.scene = world.scene;
    this.pickups = world.pickups;
    this.interactables = world.interactables;
    this.placementSurfaces = world.placementSurfaces;
    this.ui = ui;
    this.domElement = domElement;
    this.pizza = pizzaPreparation;
    this.managementActionHandler = null;

    this.raycaster = new THREE.Raycaster();
    this.dropRaycaster = new THREE.Raycaster();
    // Reutiliza a lista de estações visíveis para não alocar um novo array a cada quadro.
    this.visibleInteractables = [];
    // Buffers reutilizados pelo Raycaster: intersectObjects aceita um array de
    // destino, evitando criar arrays novos a cada quadro.
    this.pickupHits = [];
    this.stationHits = [];
    this.supportHits = [];
    // Atualiza a matriz de cada pickup somente na primeira vez em que ele entra
    // no raycast; novos pickups (por exemplo, fatias e a caixa fechada) também
    // são sincronizados sem forçar atualização da cena inteira.
    this.initializedPickupMatrices = new WeakSet();
    // Cache de limites e volumes de colisão dos pickups. Os modelos normalmente
    // ficam parados; só recalculamos seu volume quando a transformação ou a
    // estrutura do objeto realmente muda.
    this.localBoundsCache = new WeakMap();
    this.pickupObstacleCache = new WeakMap();
    this.dynamicColliderShapeCache = new WeakMap();
    this.heldObstacleBuffer = [];
    this.npcObstacleBuffer = [];
    this.openBoxShapes = [];
    this.openBoxCache = null;
    this.openBoxTrayShape = {};
    this.openBoxLidShape = {};
    this.openBoxBounds = new THREE.Box3();
    this.openBoxPosition = new THREE.Vector3();
    this.openBoxCenter = new THREE.Vector3();
    this.boundsWorldPosition = new THREE.Vector3();
    this.supportOrigin = new THREE.Vector3();
    this.dropBlockers = [];
    this.dropCandidate = { x: 0, z: 0, ring: 0 };
    this.dropProbeShape = {};
    this.resolvePosition = new THREE.Vector3();
    this.resolveDelta = new THREE.Vector3();
    this.resolveNext = new THREE.Vector3();
    this.resolveResult = new THREE.Vector3();
    this.resolveAxes = ['x', 'z', 'y'];
    this.resolveAxisComparator = (a, b) => Math.abs(this.resolveDelta[b]) - Math.abs(this.resolveDelta[a]);
    this.resolveBeforeShape = {};
    this.resolveCandidateShape = {};
    this.recoverShapeScratch = {};
    this.liftShapeScratch = {};
    this.liftClearanceShapeScratch = {};
    this.liftPreviousShapeScratch = {};
    this.recoverCandidateScratch = new THREE.Vector3();
    this.liftRaisedPositionScratch = new THREE.Vector3();
    this.cameraRightScratch = new THREE.Vector3();
    this.cameraUpScratch = new THREE.Vector3();
    this.heldTargetScratch = new THREE.Vector3();
    this.smoothedTargetScratch = new THREE.Vector3();
    this.dropTargetScratch = new THREE.Vector3();
    this.paintCheckPoint = new THREE.Vector3();
    this.workWorldPoint = new THREE.Vector3();
    this.workLocalPoint = new THREE.Vector3();
    this.doughSurfacePoint = new THREE.Vector3();
    this.rollBoardPoint = new THREE.Vector3();
    this.toolSurfacePoint = new THREE.Vector3();
    this.toolSurfaceLocalPoint = new THREE.Vector3();
    this.rollDirectionScratch = { x: 0, z: 0 };
    this.desiredHeldPosition = new THREE.Vector3();
    this.pickupReach = 4.2;
    this.raycaster.far = this.pickupReach;
    this.center = new THREE.Vector2(0, 0);
    this.down = new THREE.Vector3(0, -1, 0);
    this.forward = new THREE.Vector3();
    this.currentPickup = null;
    this.currentStation = null;
    this.highlighted = null;
    this.held = null;
    this.heldDistance = 1.18;
    // Deslocamento livre da mão em relação ao centro da visão.
    this.heldOffsetX = 0;
    this.heldOffsetY = 0;
    this.heldRotation = 0;
    this.primaryDown = false;
    this.lastWorkLocal = null;
    this.heldStartTransform = null;
    this.lastHeldSafePosition = null;
    this.lastHeldSafeTransform = null;
    this.rollingAngle = 0;
    this.staticObstacles = null;
    this.cutterKick = 0;
    this.dropMarkerTimer = 0;
    this.dropInfo = null;
    this.lastHintToast = 0;
    this.dropMarker = this.createDropMarker();

    this.onKeyDown = (event) => {
      // Permite segurar as setas para mover o objeto continuamente; ações
      // como pegar, soltar e girar continuam sendo executadas só uma vez.
      if (this.held && this.handleHeldMovementKey(event)) return;
      if (event.repeat) return;
      if (event.code === 'KeyE') {
        if (this.currentStation?.userData?.interaction?.kind === 'trash') {
          const type = this.held?.userData.pickup?.type;
          if (!this.held || ['pizzaPeel', 'dough', 'pizzaSlice'].includes(type)) {
            const discarded = this.pizza.discardPizza(this.held);
            if (discarded && type !== 'pizzaPeel') this.clearHeldReference();
            // Pá vazia (sem pizza para jogar fora): solta a pá em vez de
            // deixá-la presa na mão diante da lixeira.
            if (!discarded && type === 'pizzaPeel') this.dropItem();
            return;
          }
        }
        const heldType = this.held?.userData.pickup?.type;
        if (heldType === 'pizzaPeel') {
          const carrying = this.pizza.dough.parent === this.held;
          const stillBaking = this.pizza.isInOven && this.pizza.bakeState === 'baking' && !this.pizza.ovenDoorOpen;
          if (this.isOvenFocused() && !stillBaking) this.pizza.handlePeelAtOven(this.held);
          else if (carrying) this.pizza.tryUnloadPizzaAtFinishingStation(this.held, this.camera);
          else if (this.pizza.canLoadOnPeel() && this.pizza.isNearDough(this.camera)) this.pizza.tryLoadPizzaOnPeel(this.held, this.camera);
          else this.dropItem();
        } else if (heldType === 'pizzaSlice') {
          if (this.currentStation?.userData?.interaction?.kind === 'pizzaBox' && this.pizza.placeSliceInBox(this.held)) {
            this.clearHeldReference();
          } else this.dropItem();
        } else if (heldType === 'deliveryBox') {
          if (this.currentStation?.userData?.interaction?.kind === 'serviceCounter') {
            if (this.pizza.deliverBox(this.held)) this.clearHeldReference();
          } else this.dropItem();
        } else if (this.held) {
          this.dropItem();
        } else if (this.currentPickup) {
          // Além do clique, E também recolhe o objeto que está sob a mira.
          this.pickUpItem(this.currentPickup);
        } else if (this.currentStation) {
          const data = this.currentStation.userData.interaction;
          if (data.kind === 'oven') this.pizza.toggleOvenDoor();
          else if (data.kind === 'pizzaBox') this.pizza.interactWithPizzaBox();
          else if (data.kind === 'customerGate') this.ui.showToast(this.world.toggleCustomerGate() ? 'Portinhola aberta. Pode passar para o salão.' : 'Portinhola fechada.');
          else if (data.kind === 'managementTerminal') { this.ui.nextDevice = 'pc'; this.managementActionHandler?.('open', 'overview'); }
          else if (data.kind === 'serviceCounter' && this.counterHandler?.()) { /* atendido */ }
          else if (data.kind === 'storageInventory') {
            this.ui.nextDevice = /geladeira|freezer|refrigerad|congelad/i.test(Object.values(data).join(' ')) ? 'fridge' : 'stock';
            this.managementActionHandler?.('open', 'inventory');
          }
          else if (data.kind === 'deliveryReceiving') this.managementActionHandler?.('receive');
          else this.ui.showToast(data.message);
        }
      }
      if (event.code === 'KeyR' && this.held && !['pizzaPeel', 'rollingPin'].includes(this.held.userData.pickup?.type)) this.rotateHeldItem();
      if (this.isOvenFocused() && event.code === 'BracketLeft') this.pizza.adjustOvenTemperature(-10);
      if (this.isOvenFocused() && event.code === 'BracketRight') this.pizza.adjustOvenTemperature(10);
    };

    this.onPointerDown = (event) => {
      if (event.button !== 0 || document.pointerLockElement !== this.domElement) return;
      event.preventDefault();
      if (this.held) {
        const type = this.held.userData.pickup?.type;
        if (type === 'pizzaCutter') {
          // Corte simplificado: um clique sobre a pizza gera uma linha completa
          // e centralizada. Não é necessário arrastar nem acertar as bordas.
          if (this.pizza.performNextCut(this.camera)) this.cutterKick = 1;
          return;
        }
        if (this.isWorkingTool(type)) {
          this.primaryDown = true;
          this.lastWorkLocal = null;
                this.ui.showToast(this.getToolStartMessage(this.held.userData.pickup));
        } else {
          const now = performance.now();
          if (now - this.lastHintToast > 2500) {
            this.lastHintToast = now;
            this.ui.showToast('Pressione E para soltar ou usar o objeto.');
          }
        }
      } else if (this.currentPickup) {
        this.pickUpItem(this.currentPickup);
        // O mesmo clique que pega o ingrediente já permite arrastar e preencher.
        this.primaryDown = this.isPaintTool(this.held?.userData.pickup?.type);
      }
    };

    this.onPointerUp = (event) => {
      if (event.button !== 0) return;
      const heldType = this.held?.userData.pickup?.type;
      if (heldType === 'rollingPin') this.pizza.finishRollStroke();
      this.primaryDown = false;
      this.lastWorkLocal = null;
      };

    this.onWheel = (event) => {
      if (!this.held || document.pointerLockElement !== this.domElement || this.primaryDown) return;
      event.preventDefault();
      const step = event.shiftKey ? .08 : .18;
      this.heldDistance = THREE.MathUtils.clamp(this.heldDistance + Math.sign(event.deltaY) * step, .55, 2.8);
    };

    // Enquanto o botão estiver pressionado, o ingrediente continua sendo aplicado.
    this.onPointerMove = (event) => {
      if (document.pointerLockElement !== this.domElement) return;
      if (!this.isPaintTool(this.held?.userData.pickup?.type)) return;
      this.primaryDown = (event.buttons & 1) === 1;
      if (!this.primaryDown) this.lastWorkLocal = null;
    };
    window.addEventListener('pointermove', this.onPointerMove);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('pointerup', this.onPointerUp);
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.domElement.addEventListener('wheel', this.onWheel, { passive: false });
  }

  setManagementActionHandler(handler) {
    this.managementActionHandler = typeof handler === 'function' ? handler : null;
  }

  isPaintTool(type) {
    return ['sauceBowl', 'cheeseBowl', 'toppingBowl'].includes(type);
  }

  isWorkingTool(type) {
    return ['rollingPin', 'sauceBowl', 'cheeseBowl', 'toppingBowl'].includes(type);
  }

  getToolStartMessage(pickup) {
    const type = pickup?.type;
    if (type === 'rollingPin') return 'Segure o clique e sacuda o rolo para cima e para baixo sobre a massa, fazendo passadas de ida e volta. Ficar parado não conta.';
    if (type === 'sauceBowl') return 'Espalhe o molho: mantenha o clique e passe por toda a massa.';
    if (type === 'cheeseBowl') return 'Adicione muçarela: mantenha o clique e distribua por toda a pizza.';
    return `Distribua ${pickup?.ingredientName || 'a cobertura'}: mantenha o clique e faça faixas por toda a pizza.`;
  }

  findRoot(object, key) {
    let node = object;
    while (node && !node.userData[key]) node = node.parent;
    return node || null;
  }

  isOvenFocused() {
    return this.currentStation?.userData?.interaction?.kind === 'oven';
  }

  setHighlight(object) {
    if (this.highlighted === object) return;
    if (this.highlighted) this.applyHighlight(this.highlighted, false);
    this.highlighted = object;
    if (this.highlighted) this.applyHighlight(this.highlighted, true);
  }

  applyHighlight(root, enabled) {
    root.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const isValid = (m) => (Array.isArray(m) ? m.length > 0 && m.every((x) => x?.isMaterial) : Boolean(m?.isMaterial));
      let cached = node.userData.pmHighlight;
      // Meshes clonados herdam um pmHighlight "serializado" (sem materiais reais).
      if (cached && !(isValid(cached.original) && isValid(cached.highlighted))) {
        delete node.userData.pmHighlight;
        cached = null;
      }
      if (!cached) {
        if (!isValid(node.material)) return;
        const original = node.material;
        const highlighted = Array.isArray(original)
          ? original.map((material) => this.makeHighlightMaterial(material))
          : this.makeHighlightMaterial(original);
        cached = { original, highlighted };
        node.userData.pmHighlight = cached;
      }
      node.material = enabled ? cached.highlighted : cached.original;
    });
  }

  makeHighlightMaterial(material) {
    const clone = material.clone();
    if (clone.emissive) {
      clone.emissive.set(0x8a3d0c);
      clone.emissiveIntensity = Math.max(clone.emissiveIntensity || 0, .32);
    }
    return clone;
  }

  /** Atualiza apenas transformações animadas que participam da mira/interação. */
  syncDynamicRaycastMatrices() {
    // A porta do forno e a tampa da caixa são animadas por PizzaPreparation.update()
    // antes da consulta de interação neste mesmo quadro.
    const ovenDoor = this.world.ovenDoor;
    if (ovenDoor?.parent) ovenDoor.updateWorldMatrix(true, true);

    const customerGate = this.world.customerGate?.group;
    if (customerGate?.parent) customerGate.updateWorldMatrix(true, true);

    // A caixa pode voltar à posição inicial quando um novo ciclo de pizza começa.
    const pizzaBox = this.pizza.pizzaBox;
    if (pizzaBox?.parent) pizzaBox.updateWorldMatrix(true, true);
  }

  /** Sincroniza apenas pickups recém-criados/adicionados à lista. */
  syncNewPickupMatrices() {
    for (let i = 0; i < this.pickups.length; i++) {
      const pickup = this.pickups[i];
      if (!pickup || this.initializedPickupMatrices.has(pickup)) continue;
      if (pickup.parent) pickup.updateWorldMatrix(true, true);
      this.initializedPickupMatrices.add(pickup);
    }
  }

  /** Atualiza as poucas fatias enquanto a animação de abertura está ativa. */
  syncAnimatedPickupMatrices() {
    if (!this.pizza.cutRoot || this.pizza.sliceSpreadTime >= 1) return;
    for (const slice of this.pizza.cutSlices) {
      if (slice?.parent) slice.updateWorldMatrix(true, true);
    }
  }

  /** Reutiliza o mesmo array e filtra somente as estações atualmente visíveis. */
  getVisibleInteractables() {
    const visible = this.visibleInteractables;
    visible.length = 0;
    for (let i = 0; i < this.interactables.length; i++) {
      const station = this.interactables[i];
      if (station?.visible) visible.push(station);
    }
    return visible;
  }

  update(delta = 1 / 60) {
    // A câmera muda com frequência; o restante da cena não precisa ser
    // percorrido inteiro a cada quadro só para atualizar a mira.
    this.camera.updateWorldMatrix(true, false);
    this.syncDynamicRaycastMatrices();
    this.raycaster.setFromCamera(this.center, this.camera);
    this.raycaster.far = this.pickupReach;
    if (!this.held) this.hideDropMarker();

    if (this.held) {
      this.updateHeldOrUseTool(delta);
      this.updateDropMarker(delta);
      this.setHighlight(null);
      this.currentPickup = null;
      this.stationHits.length = 0;
      this.raycaster.intersectObjects(this.getVisibleInteractables(), true, this.stationHits);
      this.currentStation = this.stationHits.length ? this.findRoot(this.stationHits[0].object, 'interaction') : null;
      this.ui.setCrosshairActive(Boolean(this.currentStation));
      const heldType = this.held.userData.pickup?.type;
      this.ui.showHeldItem(
        this.held.userData.pickup,
        this.currentStation?.userData?.interaction || null,
        heldType === 'pizzaPeel' && this.pizza.dough.parent === this.held,
      );
      this.ui.showOvenPanel(this.pizza.isInOven || this.currentStation?.userData?.interaction?.kind === 'oven');
      return;
    }

    this.syncNewPickupMatrices();
    this.syncAnimatedPickupMatrices();
    this.pickupHits.length = 0;
    this.stationHits.length = 0;
    this.raycaster.intersectObjects(this.pickups, true, this.pickupHits);
    this.raycaster.intersectObjects(this.getVisibleInteractables(), true, this.stationHits);
    this.currentPickup = this.pickupHits.length ? this.findRoot(this.pickupHits[0].object, 'pickup') : null;
    this.currentStation = this.stationHits.length ? this.findRoot(this.stationHits[0].object, 'interaction') : null;

    this.setHighlight(this.currentPickup);
    this.ui.setCrosshairActive(Boolean(this.currentPickup || this.currentStation));
    if (this.currentPickup) this.ui.showPickupInteraction(this.currentPickup.userData.pickup);
    else if (this.currentStation) this.ui.showInteraction(this.currentStation.userData.interaction);
    else this.ui.hideInteraction();
    this.ui.showOvenPanel(this.pizza.isInOven || this.currentStation?.userData?.interaction?.kind === 'oven');
  }

  updateHeldOrUseTool(delta = 1 / 60) {
    const pickup = this.held.userData.pickup;
    const type = pickup?.type;
    if (this.primaryDown && this.isWorkingTool(type)) {
      // A matriz da câmera já foi atualizada no início de update(). O ponto da
      // mira é transformado uma única vez e gravado em vetores reutilizáveis.
      const hit = this.pizza.getAimHit(this.camera, true);
      const localCheck = hit ? this.pizza.toDoughLocal(hit.point, this.paintCheckPoint) : null;
      // Ingredientes aceitam a mira um pouco além da borda (a pintura é limitada à
      // massa), para o arrasto não falhar nos cantos.
      const onDough = Boolean(hit && (this.isPaintTool(type)
        ? Math.hypot(localCheck.x, localCheck.z) <= this.pizza.baseRadius * 1.2
        : localCheck.x * localCheck.x + localCheck.z * localCheck.z <= (this.pizza.baseRadius * .92) ** 2));
      if (onDough) {
        const point = this.workWorldPoint.copy(hit.point);
        const localPoint = this.workLocalPoint.copy(localCheck);

        if (type === 'rollingPin') {
          // A massa só avança quando o rolo percorre a superfície para cima e
          // para baixo. O próprio deslocamento também gira o cilindro.
          this.camera.getWorldDirection(this.forward);
          this.forward.y = 0;
          this.forward.normalize();
          const rollPoint = this.pizza.toBoardLocal(point, this.rollBoardPoint);
          this.rollDirectionScratch.x = this.forward.x;
          this.rollDirectionScratch.z = this.forward.z;
          const rollDelta = this.pizza.rollOnSurface(rollPoint, this.rollDirectionScratch);
          if (Math.abs(rollDelta) > 0) this.rollingAngle += rollDelta / .065;
        } else {
          const movedEnough = !this.lastWorkLocal || localPoint.distanceTo(this.lastWorkLocal) > .025;
          if (movedEnough) {
            const from = this.lastWorkLocal || localPoint;
            if (type === 'sauceBowl') this.pizza.applySauceBetweenLocal(from, localPoint);
            else if (type === 'cheeseBowl') this.pizza.applyCheeseBetweenLocal(from, localPoint);
            else this.pizza.applyToppingBetweenLocal(from, localPoint, pickup.ingredientId);
          }
        }
        if (this.lastWorkLocal) this.lastWorkLocal.copy(localPoint);
        else this.lastWorkLocal = localPoint.clone();

        const surfacePoint = this.pizza.getDoughPointAtBoardHit(point, this.toolSurfacePoint, this.toolSurfaceLocalPoint);
        if (type === 'rollingPin') {
          // O eixo do rolo permanece horizontal na tela: local X do modelo
          // acompanha o eixo direita/esquerda da câmera, mesmo ao olhar de lado.
          this.heldRotation = this.camera.rotation.y;
          this.held.rotation.set(this.rollingAngle, this.heldRotation, 0);
        } else {
          this.held.rotation.set(0, this.heldRotation, 0);
        }

        if (type === 'rollingPin') {
          // Durante o trabalho, o rolo segue o ponto mirado na massa. A colisão
          // usa o formato orientado do rolo (e não uma caixa grande alinhada ao
          // mundo), permitindo mover o utensílio por toda a superfície sem
          // fazê-lo atravessar a bancada ou outros objetos.
          const desiredRollPosition = this.desiredHeldPosition.copy(this.held.position);
          desiredRollPosition.x = surfacePoint.x;
          desiredRollPosition.z = surfacePoint.z;
          // A caixa precisa das matrizes da ferramenta e de seus filhos,
          // não das matrizes de todos os objetos da pizzaria.
          const rollerBounds = this.getLocalBounds(this.held);
          const bottomOffset = rollerBounds.min.y;
          desiredRollPosition.y = this.pizza.getDoughSurfaceY(this.doughSurfacePoint) + .004 - bottomOffset;
          const safeRollPosition = this.resolveHeldTarget(
            this.held,
            desiredRollPosition,
            { ignoreDough: true },
          );
          this.held.position.copy(safeRollPosition);
          this.recordLastHeldSafeTransform();
        } else {
          // As outras ferramentas mantêm o acompanhamento suave com colisão
          // deslizante da versão 0.4.3.
          const currentBounds = this.getLocalBounds(this.held);
          const bottomOffset = currentBounds.min.y;
          const desiredToolPosition = this.desiredHeldPosition.set(
            surfacePoint.x,
            this.pizza.getDoughSurfaceY(this.doughSurfacePoint) + .045 - bottomOffset,
            surfacePoint.z,
          );
          const safeToolPosition = this.resolveHeldTarget(this.held, desiredToolPosition, { ignoreDough: true });
          this.held.position.copy(safeToolPosition);
          this.recordLastHeldSafeTransform();
        }
        return;
      }
      this.lastWorkLocal = null;
      if (type === 'rollingPin') this.pizza.breakRollStroke();
    }
    this.updateHeldItem(delta);
  }

  pickUpItem(item) {
    if (!item?.userData?.pickup || this.held) return;
    // Fatias são filhas do grupo da pizza até serem recolhidas. Desanexá-las
    // preservando a transformação mundial faz o sistema de mão funcionar igual
    // aos demais utensílios.
    if (item.userData.pickup.type === 'pizzaSlice' && item.parent !== this.scene) {
      this.scene.attach(item);
    }
    this.held = item;
    this.heldStartTransform = { position: item.position.clone(), rotation: item.rotation.clone() };
    this.lastHeldSafePosition = item.position.clone();
    this.lastHeldSafeTransform = { position: item.position.clone(), rotation: item.rotation.clone() };
    this.heldDistance = THREE.MathUtils.clamp(item.userData.pickup.holdDistance || 1.0, .55, 2.8);
    this.heldOffsetX = 0;
    this.heldOffsetY = 0;
    // Ao pegar o rolo, alinhe o cilindro da esquerda para a direita
    // da visão do jogador, com um pegador em cada extremidade.
    this.heldRotation = item.userData.pickup.type === 'rollingPin'
      ? this.camera.rotation.y
      : item.rotation.y;
    if (item.userData.pickup.type === 'rollingPin') {
      this.rollingAngle = item.rotation.x;
      item.rotation.set(this.rollingAngle, this.heldRotation, 0);
    }
    this.primaryDown = false;
    this.lastWorkLocal = null;
    this.currentPickup = null;
    this.setHighlight(null);
    this.ui.showToast(`${item.userData.pickup.name} na mão. Use as setas para ajustar a posição, scroll para aproximar/afastar e E para soltar.`);
    this.updateHeldItem();
  }

  handleHeldMovementKey(event) {
    const nudge = event.shiftKey ? .18 : .10;
    let handled = true;
    switch (event.code) {
      case 'ArrowLeft': this.heldOffsetX = THREE.MathUtils.clamp(this.heldOffsetX - nudge, -.9, .9); break;
      case 'ArrowRight': this.heldOffsetX = THREE.MathUtils.clamp(this.heldOffsetX + nudge, -.9, .9); break;
      case 'ArrowUp': this.heldOffsetY = THREE.MathUtils.clamp(this.heldOffsetY + nudge, -.75, .75); break;
      case 'ArrowDown': this.heldOffsetY = THREE.MathUtils.clamp(this.heldOffsetY - nudge, -.75, .75); break;
      case 'PageUp': this.heldDistance = THREE.MathUtils.clamp(this.heldDistance - .14, .55, 2.8); break;
      case 'PageDown': this.heldDistance = THREE.MathUtils.clamp(this.heldDistance + .14, .55, 2.8); break;
      case 'Home':
        this.heldOffsetX = 0;
        this.heldOffsetY = 0;
        this.heldDistance = THREE.MathUtils.clamp(this.held.userData.pickup?.holdDistance || 1.0, .55, 2.8);
        break;
      default: handled = false;
    }
    if (handled) {
      event.preventDefault();
      if (!event.repeat) {
        if (event.code !== 'Home') this.ui.showToast('Posição do objeto ajustada. Use Shift + setas para movimentos maiores.');
        else this.ui.showToast('Posição do objeto centralizada.');
      }
    }
    return handled;
  }

  isDescendantOf(object, ancestor) {
    let parent = object?.parent;
    while (parent) {
      if (parent === ancestor) return true;
      parent = parent.parent;
    }
    return false;
  }

  /** Caixa do objeto no seu próprio eixo (sem a rotação em Y), relativa à origem. */
  getLocalBounds(item) {
    const cached = this.localBoundsCache.get(item);
    const parent = item.parent;
    const parentRotation = parent?.rotation;
    const parentScale = parent?.scale;
    if (cached
      && cached.parent === parent
      && cached.childrenLength === item.children.length
      && cached.rotationX === item.rotation.x
      && cached.rotationZ === item.rotation.z
      && cached.scaleX === item.scale.x
      && cached.scaleY === item.scale.y
      && cached.scaleZ === item.scale.z
      && cached.parentRotationX === (parentRotation?.x ?? 0)
      && cached.parentRotationY === (parentRotation?.y ?? 0)
      && cached.parentRotationZ === (parentRotation?.z ?? 0)
      && cached.parentScaleX === (parentScale?.x ?? 1)
      && cached.parentScaleY === (parentScale?.y ?? 1)
      && cached.parentScaleZ === (parentScale?.z ?? 1)) return cached.box;
    return this.measureLocalBounds(item);
  }

  measureLocalBounds(item) {
    const parent = item.parent;
    const parentRotation = parent?.rotation;
    const parentScale = parent?.scale;
    const cached = this.localBoundsCache.get(item);
    const box = cached?.box || new THREE.Box3();
    const yaw = item.rotation.y;
    item.rotation.y = 0;
    item.updateWorldMatrix(true, true);
    box.setFromObject(item);
    item.rotation.y = yaw;
    item.updateWorldMatrix(true, true);
    if (box.isEmpty()) {
      box.min.set(-.12, -.12, -.12);
      box.max.set(.12, .12, .12);
    } else {
      item.getWorldPosition(this.boundsWorldPosition);
      box.min.sub(this.boundsWorldPosition);
      box.max.sub(this.boundsWorldPosition);
    }
    this.localBoundsCache.set(item, {
      box,
      parent,
      childrenLength: item.children.length,
      rotationX: item.rotation.x,
      rotationZ: item.rotation.z,
      scaleX: item.scale.x,
      scaleY: item.scale.y,
      scaleZ: item.scale.z,
      parentRotationX: parentRotation?.x ?? 0,
      parentRotationY: parentRotation?.y ?? 0,
      parentRotationZ: parentRotation?.z ?? 0,
      parentScaleX: parentScale?.x ?? 1,
      parentScaleY: parentScale?.y ?? 1,
      parentScaleZ: parentScale?.z ?? 1,
    });
    return box;
  }

  heldShape(item, position = item.position, yaw = item.rotation.y) {
    return makeShape(this.getLocalBounds(item), position, yaw);
  }

  /** Escreve uma forma em objeto reutilizável, sem criar outro objeto por teste. */
  writeHeldShape(item, position, yaw, target) {
    const local = this.getLocalBounds(item);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const ox = (local.min.x + local.max.x) / 2;
    const oz = (local.min.z + local.max.z) / 2;
    target.x = position.x + ox * c + oz * s;
    target.z = position.z - ox * s + oz * c;
    target.hx = (local.max.x - local.min.x) / 2;
    target.hz = (local.max.z - local.min.z) / 2;
    target.yaw = yaw;
    target.minY = position.y + local.min.y;
    target.maxY = position.y + local.max.y;
    return target;
  }

  /** Volume de um pickup, atualizado somente quando a transformação muda. */
  getPickupObstacleShape(item) {
    let cached = this.pickupObstacleCache.get(item);
    const parent = item.parent;
    const position = item.position;
    const rotation = item.rotation;
    const scale = item.scale;
    const parentPosition = parent?.position;
    const parentRotation = parent?.rotation;
    const parentScale = parent?.scale;
    const dirty = !cached
      || cached.parent !== parent
      || cached.childrenLength !== item.children.length
      || cached.px !== position.x || cached.py !== position.y || cached.pz !== position.z
      || cached.rx !== rotation.x || cached.ry !== rotation.y || cached.rz !== rotation.z
      || cached.sx !== scale.x || cached.sy !== scale.y || cached.sz !== scale.z
      || cached.ppx !== (parentPosition?.x ?? 0) || cached.ppy !== (parentPosition?.y ?? 0) || cached.ppz !== (parentPosition?.z ?? 0)
      || cached.prx !== (parentRotation?.x ?? 0) || cached.pry !== (parentRotation?.y ?? 0) || cached.prz !== (parentRotation?.z ?? 0)
      || cached.psx !== (parentScale?.x ?? 1) || cached.psy !== (parentScale?.y ?? 1) || cached.psz !== (parentScale?.z ?? 1);

    if (!cached) {
      cached = { shape: {}, worldPosition: new THREE.Vector3() };
      this.pickupObstacleCache.set(item, cached);
    }
    if (dirty) {
      const local = this.getLocalBounds(item);
      item.updateWorldMatrix(true, false);
      const elements = item.matrixWorld.elements;
      cached.worldPosition.set(elements[12], elements[13], elements[14]);
      const c = Math.cos(rotation.y);
      const s = Math.sin(rotation.y);
      const ox = (local.min.x + local.max.x) / 2;
      const oz = (local.min.z + local.max.z) / 2;
      const shape = cached.shape;
      shape.x = cached.worldPosition.x + ox * c + oz * s;
      shape.z = cached.worldPosition.z - ox * s + oz * c;
      shape.hx = (local.max.x - local.min.x) / 2;
      shape.hz = (local.max.z - local.min.z) / 2;
      shape.yaw = rotation.y;
      shape.minY = cached.worldPosition.y + local.min.y;
      shape.maxY = cached.worldPosition.y + local.max.y;
      cached.parent = parent;
      cached.childrenLength = item.children.length;
      cached.px = position.x; cached.py = position.y; cached.pz = position.z;
      cached.rx = rotation.x; cached.ry = rotation.y; cached.rz = rotation.z;
      cached.sx = scale.x; cached.sy = scale.y; cached.sz = scale.z;
      cached.ppx = parentPosition?.x ?? 0; cached.ppy = parentPosition?.y ?? 0; cached.ppz = parentPosition?.z ?? 0;
      cached.prx = parentRotation?.x ?? 0; cached.pry = parentRotation?.y ?? 0; cached.prz = parentRotation?.z ?? 0;
      cached.psx = parentScale?.x ?? 1; cached.psy = parentScale?.y ?? 1; cached.psz = parentScale?.z ?? 1;
    }
    return cached.shape;
  }

  getStaticObstacles() {
    // Os colisores fixos só são remontados quando a cena avisa que algo mudou.
    const revision = this.world.colliderRevision || 0;
    if (!this.staticObstacles || this.staticObstaclesRevision !== revision) {
      this.staticObstacles = (this.world.colliders || [])
        .filter((collider) => collider.active !== false && !collider.dynamic)
        .map(shapeFromBox);
      this.staticObstaclesRevision = revision;
    }
    return this.staticObstacles;
  }

  /** Volumes da caixa aberta (bandeja e tampa), que não é um pickup. */
  getOpenBoxShapes(item) {
    const shapes = this.openBoxShapes;
    const box = this.world.pizzaBox;
    if (!box || box === item || !box.visible || this.pickups.includes(box)) {
      shapes.length = 0;
      this.openBoxCache = null;
      return shapes;
    }
    const lid = this.world.pizzaBoxLid;
    const bp = box.position, br = box.rotation, bs = box.scale;
    const boxParent = box.parent;
    const bpp = boxParent?.position, bpr = boxParent?.rotation, bps = boxParent?.scale;
    const lp = lid?.position, lr = lid?.rotation, ls = lid?.scale;
    const cache = this.openBoxCache;
    const dirty = !cache
      || cache.box !== box || cache.lid !== lid || cache.boxParent !== boxParent
      || cache.bpx !== bp.x || cache.bpy !== bp.y || cache.bpz !== bp.z
      || cache.bppx !== (bpp?.x ?? 0) || cache.bppy !== (bpp?.y ?? 0) || cache.bppz !== (bpp?.z ?? 0)
      || cache.bprx !== (bpr?.x ?? 0) || cache.bpry !== (bpr?.y ?? 0) || cache.bprz !== (bpr?.z ?? 0)
      || cache.bpsx !== (bps?.x ?? 1) || cache.bpsy !== (bps?.y ?? 1) || cache.bpsz !== (bps?.z ?? 1)
      || cache.brx !== br.x || cache.bry !== br.y || cache.brz !== br.z
      || cache.bsx !== bs.x || cache.bsy !== bs.y || cache.bsz !== bs.z
      || cache.lpx !== (lp?.x ?? 0) || cache.lpy !== (lp?.y ?? 0) || cache.lpz !== (lp?.z ?? 0)
      || cache.lrx !== (lr?.x ?? 0) || cache.lry !== (lr?.y ?? 0) || cache.lrz !== (lr?.z ?? 0)
      || cache.lsx !== (ls?.x ?? 1) || cache.lsy !== (ls?.y ?? 1) || cache.lsz !== (ls?.z ?? 1);
    if (!dirty) return shapes;

    shapes.length = 0;
    // A bandeja só precisa da matriz da própria caixa; seus filhos não mudam
    // a posição do apoio e não precisam ser percorridos aqui.
    box.updateWorldMatrix(true, false);
    const boxMatrix = box.matrixWorld.elements;
    this.openBoxPosition.set(boxMatrix[12], boxMatrix[13], boxMatrix[14]);
    const tray = this.openBoxTrayShape;
    tray.x = this.openBoxPosition.x;
    tray.z = this.openBoxPosition.z;
    tray.hx = .47;
    tray.hz = .47;
    tray.yaw = 0;
    tray.minY = this.openBoxPosition.y - .02;
    tray.maxY = this.openBoxPosition.y + .16;
    shapes.push(tray);
    if (lid) {
      lid.updateWorldMatrix(true, true);
      this.openBoxBounds.setFromObject(lid);
      this.openBoxBounds.getCenter(this.openBoxCenter);
      const lidShape = this.openBoxLidShape;
      lidShape.x = this.openBoxCenter.x;
      lidShape.z = this.openBoxCenter.z;
      lidShape.hx = (this.openBoxBounds.max.x - this.openBoxBounds.min.x) / 2;
      lidShape.hz = (this.openBoxBounds.max.z - this.openBoxBounds.min.z) / 2;
      lidShape.yaw = 0;
      lidShape.minY = this.openBoxBounds.min.y;
      lidShape.maxY = this.openBoxBounds.max.y;
      shapes.push(lidShape);
    }
    this.openBoxCache = {
      box, lid, boxParent,
      bpx: bp.x, bpy: bp.y, bpz: bp.z,
      bppx: bpp?.x ?? 0, bppy: bpp?.y ?? 0, bppz: bpp?.z ?? 0,
      bprx: bpr?.x ?? 0, bpry: bpr?.y ?? 0, bprz: bpr?.z ?? 0,
      bpsx: bps?.x ?? 1, bpsy: bps?.y ?? 1, bpsz: bps?.z ?? 1,
      brx: br.x, bry: br.y, brz: br.z,
      bsx: bs.x, bsy: bs.y, bsz: bs.z,
      lpx: lp?.x ?? 0, lpy: lp?.y ?? 0, lpz: lp?.z ?? 0,
      lrx: lr?.x ?? 0, lry: lr?.y ?? 0, lrz: lr?.z ?? 0,
      lsx: ls?.x ?? 1, lsy: ls?.y ?? 1, lsz: ls?.z ?? 1,
    };
    return shapes;
  }

  /** Sobre a caixa aberta, a mão sobe o suficiente para o objeto não entrar por baixo nem pelas laterais. */
  liftOverOpenBox(item, target) {
    const tray = this.getOpenBoxShapes(item)[0];
    if (!tray) return;
    const local = this.getLocalBounds(item);
    const shape = this.writeHeldShape(item, target, item.rotation.y, this.liftClearanceShapeScratch);
    // Margem para começar a subir antes de encostar na borda. A colisão com a
    // bandeja considera apenas o plano XZ neste teste de passagem lateral.
    shape.hx += .1;
    shape.hz += .1;
    shape.minY = -10;
    shape.maxY = 10;
    const floorY = tray.maxY + .025 - local.min.y;
    if (target.y >= floorY || penetration(shape, tray) <= 0) return;
    target.y = floorY;
    if (item.position.y >= floorY) return;
    // Sobe antes de avançar, para passar por cima da borda.
    const raised = this.liftRaisedPositionScratch.copy(item.position);
    raised.y = floorY;
    this.writeHeldShape(item, raised, item.rotation.y, this.liftShapeScratch);
    this.writeHeldShape(item, item.position, item.rotation.y, this.liftPreviousShapeScratch);
    if (this.canOccupy(this.liftShapeScratch, this.getStaticObstacles(), this.liftPreviousShapeScratch)) item.position.y = floorY;
  }

  getHeldObstacles(item, ignoreDough = false) {
    const obstacles = this.heldObstacleBuffer;
    obstacles.length = 0;
    const fixed = this.getStaticObstacles();
    for (let i = 0; i < fixed.length; i++) obstacles.push(fixed[i]);
    const boxShapes = this.getOpenBoxShapes(item);
    for (let i = 0; i < boxShapes.length; i++) obstacles.push(boxShapes[i]);

    // Veículos se movem: atualize os valores dos formatos reutilizados, sem
    // criar uma shape nova a cada tentativa de movimentação.
    for (const collider of this.world.colliders || []) {
      if (!collider.dynamic || collider.active === false) continue;
      let shape = this.dynamicColliderShapeCache.get(collider);
      if (!shape) {
        shape = {};
        this.dynamicColliderShapeCache.set(collider, shape);
      }
      shape.x = (collider.minX + collider.maxX) / 2;
      shape.z = (collider.minZ + collider.maxZ) / 2;
      shape.hx = (collider.maxX - collider.minX) / 2;
      shape.hz = (collider.maxZ - collider.minZ) / 2;
      shape.yaw = 0;
      shape.minY = collider.minY ?? 0;
      shape.maxY = collider.maxY ?? 2.6;
      obstacles.push(shape);
    }

    for (const other of this.pickups) {
      if (!other || other === item || !other.visible || !other.parent || this.isDescendantOf(other, item)) continue;
      if (ignoreDough && other === this.pizza.dough) continue;
      obstacles.push(this.getPickupObstacleShape(other));
    }

    // Personagens (clientes, equipe e pedestres): objetos de colisão reutilizados
    // por índice, com as posições atualizadas a cada consulta.
    const bodies = this.world.npcBodies || [];
    for (let i = 0; i < bodies.length; i++) {
      const npc = bodies[i];
      let shape = this.npcObstacleBuffer[i];
      if (!shape) shape = this.npcObstacleBuffer[i] = {};
      shape.x = npc.x;
      shape.z = npc.z;
      shape.hx = npc.radius * .85;
      shape.hz = npc.radius * .85;
      shape.yaw = 0;
      shape.minY = 0;
      shape.maxY = 1.75;
      obstacles.push(shape);
    }
    this.npcObstacleBuffer.length = bodies.length;
    return obstacles;
  }

  insideWorld(shape) {
    if (shape.minY < floorHeight(shape.x, shape.z) - .012) return false;
    const outside = shape.z > 13.55;
    const city = shape.z > 28.7;
    const halfWorld = city ? 0 : (outside ? 6.25 + .34 : 4.55 + .34);
    const minX = city ? CITY_EDGE_MIN_X + .34 : -halfWorld;
    const maxX = city ? CITY_EDGE_MAX_X - .34 : halfWorld;
    const maxZ = city ? 53.2 : outside ? 52.6 : 14.55;
    const c = Math.abs(Math.cos(shape.yaw));
    const s = Math.abs(Math.sin(shape.yaw));
    const halfX = c * shape.hx + s * shape.hz;
    const halfZ = s * shape.hx + c * shape.hz;
    if (shape.z <= FACADE_Z && shape.maxY > 3.32) return false;
    return shape.x - halfX >= minX && shape.x + halfX <= maxX
      && shape.z - halfZ >= -3.89 && shape.z + halfZ <= maxZ;
  }

  /** Permite sair de um contato existente, mas nunca aprofundar a interseção. */
  canOccupy(shape, obstacles, previous = null) {
    if (!this.insideWorld(shape) && (!previous || this.insideWorld(previous))) return false;
    for (const obstacle of obstacles) {
      const depth = penetration(shape, obstacle);
      if (depth <= 0) continue;
      const before = previous ? penetration(previous, obstacle) : 0;
      if (before > 0 && depth <= before + 1e-6) continue;
      return false;
    }
    return true;
  }

  /** Há parede ou divisória entre o jogador e o ponto? */
  wallBetween(x, z) {
    const from = this.camera.position;
    const colliders = this.world.colliders || [];
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.active !== false && !box.dynamic
        && (box.maxY ?? 2.6) >= 2.3 && (box.minY ?? 0) < 1.2
        && segmentHitsBox(from.x, from.z, x, z, box)) return true;
    }
    return false;
  }

  resolveHeldTarget(item, target, options = {}) {
    const obstacles = options.obstacles || this.getHeldObstacles(item, options.ignoreDough === true);
    const position = this.resolvePosition.copy(item.position);
    const yaw = item.rotation.y;
    const delta = this.resolveDelta.subVectors(target, position);
    const axes = this.resolveAxes;
    axes.sort(this.resolveAxisComparator);
    const before = this.resolveBeforeShape;
    const candidate = this.resolveCandidateShape;
    const next = this.resolveNext;

    // Cada eixo é resolvido em passos curtos: ao encostar num móvel, o objeto
    // desliza pela lateral em vez de atravessar ou congelar. Vetores e formas
    // temporárias são reutilizados para não gerar lixo a cada subpasso.
    for (let axisIndex = 0; axisIndex < axes.length; axisIndex++) {
      const axis = axes[axisIndex];
      const steps = Math.ceil(Math.abs(delta[axis]) / .03);
      for (let step = 0; step < steps; step++) {
        let increment = delta[axis] / steps;
        this.writeHeldShape(item, position, yaw, before);
        let moved = false;
        for (let attempt = 0; attempt < 5 && !moved; attempt++, increment /= 2) {
          next.copy(position);
          next[axis] += increment;
          this.writeHeldShape(item, next, yaw, candidate);
          if (this.canOccupy(candidate, obstacles, before)) {
            position.copy(next);
            moved = true;
          }
        }
        if (!moved) break;
      }
    }
    return this.resolveResult.copy(position);
  }

  /** O objeto ficou para trás (porta estreita, canto): procura um ponto livre perto do jogador. */
  recoverHeldItem(target, cachedObstacles = null) {
    const item = this.held;
    const obstacles = cachedObstacles || this.getHeldObstacles(item);
    const camera = this.camera.position;
    const candidate = this.recoverCandidateScratch;
    const shape = this.recoverShapeScratch;
    for (let i = 0; i < RECOVERY_REACHES.length; i++) {
      candidate.copy(camera).lerp(target, RECOVERY_REACHES[i]);
      candidate.y = target.y;
      if (this.wallBetween(candidate.x, candidate.z)) continue;
      this.writeHeldShape(item, candidate, item.rotation.y, shape);
      if (this.canOccupy(shape, obstacles)) {
        item.position.copy(candidate);
        return;
      }
    }
    // Último recurso: se ficou muito longe, volta para junto do corpo.
    if (Math.hypot(item.position.x - camera.x, item.position.z - camera.z) > 2.6) {
      item.position.set(camera.x, 1.2, camera.z);
    }
  }

  updateHeldItem(delta = 1 / 60) {
    if (!this.held) return;
    const isRollingPin = this.held.userData.pickup?.type === 'rollingPin';
    let heldObstacles = null;
    if (isRollingPin) {
      // O eixo comprido continua horizontal em relação à visão do jogador.
      // O mesmo conjunto de obstáculos serve para validar o giro e o deslocamento.
      const previous = this.heldShape(this.held);
      const yaw = this.camera.rotation.y;
      heldObstacles = this.getHeldObstacles(this.held);
      if (this.canOccupy(this.heldShape(this.held, this.held.position, yaw), heldObstacles, previous)) {
        this.heldRotation = yaw;
      }
      this.held.rotation.y = this.heldRotation;
    } else {
      this.held.rotation.y = this.heldRotation;
    }

    this.camera.getWorldDirection(this.forward);
    const cameraRight = this.cameraRightScratch.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const cameraUp = this.cameraUpScratch.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const target = this.heldTargetScratch.copy(this.camera.position)
      .addScaledVector(this.forward, this.heldDistance)
      .addScaledVector(cameraRight, this.heldOffsetX)
      .addScaledVector(cameraUp, this.heldOffsetY);
    target.y += isRollingPin ? -.22 : -.28;
    this.liftOverOpenBox(this.held, target);

    // Resposta mais imediata: o utensílio acompanha a mão sem parecer preso
    // a uma mola lenta. Vetores reutilizados evitam alocações por quadro.
    const followSpeed = isRollingPin ? 54 : 46;
    const follow = 1 - Math.exp(-Math.min(delta, .05) * followSpeed);
    const smoothedTarget = this.smoothedTargetScratch.copy(this.held.position).lerp(target, follow);
    const resolved = heldObstacles
      ? this.resolveHeldTarget(this.held, smoothedTarget, { obstacles: heldObstacles })
      : this.resolveHeldTarget(this.held, smoothedTarget);
    this.held.position.copy(resolved);
    if (this.held.position.distanceToSquared(target) > .81) this.recoverHeldItem(target, heldObstacles);
    this.recordLastHeldSafeTransform();
    if (this.held.userData.pickup?.type === 'pizzaCutter') this.animateCutter(delta);
  }

  recordLastHeldSafeTransform() {
    if (!this.held) return;
    if (!this.lastHeldSafePosition) this.lastHeldSafePosition = new THREE.Vector3();
    this.lastHeldSafePosition.copy(this.held.position);
    if (!this.lastHeldSafeTransform) {
      this.lastHeldSafeTransform = { position: new THREE.Vector3(), rotation: new THREE.Euler() };
    }
    this.lastHeldSafeTransform.position.copy(this.held.position);
    this.lastHeldSafeTransform.rotation.copy(this.held.rotation);
  }

  getDropTarget() {
    this.camera.getWorldDirection(this.forward);
    const right = this.cameraRightScratch.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    return this.dropTargetScratch.copy(this.camera.position)
      .addScaledVector(this.forward, this.heldDistance)
      .addScaledVector(right, this.heldOffsetX);
  }

  /** Altura do apoio sob o ponto: superfície liberada ou piso. */
  supportHeight(x, z) {
    this.supportOrigin.set(x, Math.max(2, this.camera.position.y + .3), z);
    this.dropRaycaster.set(this.supportOrigin, this.down);
    this.dropRaycaster.far = 4;
    this.supportHits.length = 0;
    this.dropRaycaster.intersectObjects(this.placementSurfaces, false, this.supportHits);
    return this.supportHits.length ? this.supportHits[0].point.y : floorHeight(x, z);
  }

  /** O miolo do objeto precisa estar todo no mesmo apoio (nada de ficar pendurado). */
  supportedAt(shape) {
    const center = this.supportHeight(shape.x, shape.z);
    const c = Math.cos(shape.yaw);
    const s = Math.sin(shape.yaw);
    const halfX = shape.hx * .5;
    const halfZ = shape.hz * .5;
    if (Math.abs(this.supportHeight(shape.x - halfX * c, shape.z + halfX * s) - center) > .04) return null;
    if (Math.abs(this.supportHeight(shape.x + halfX * c, shape.z - halfX * s) - center) > .04) return null;
    if (Math.abs(this.supportHeight(shape.x - halfZ * s, shape.z - halfZ * c) - center) > .04) return null;
    if (Math.abs(this.supportHeight(shape.x + halfZ * s, shape.z + halfZ * c) - center) > .04) return null;
    return center;
  }

  getSafeDropPosition(item, desiredX, desiredZ) {
    const local = this.getLocalBounds(item);
    const yaw = item.rotation.y;
    // A lista de bloqueadores é reutilizada. As formas retornadas por
    // getHeldObstacles também são buffers estáveis até a próxima consulta.
    const blockers = this.dropBlockers;
    blockers.length = 0;
    const heldObstacles = this.getHeldObstacles(item);
    for (let i = 0; i < heldObstacles.length; i++) blockers.push(heldObstacles[i]);
    for (let i = 0; i < KEEP_CLEAR.length; i++) blockers.push(KEEP_CLEAR[i]);

    // Objetos compridos (como o rolo) podem ser deitados a 90° quando só assim cabem.
    const elongated = (local.max.x - local.min.x) > (local.max.z - local.min.z) * 2.5;
    const angleCount = elongated ? 2 : 1;
    const candidate = this.dropCandidate;
    const probe = this.dropProbeShape;
    for (let angleIndex = 0; angleIndex < angleCount; angleIndex++) {
      const angle = angleIndex === 0 ? yaw : yaw + Math.PI / 2;
      // Preserva exatamente a ordem anterior: posição desejada, depois quatro
      // anéis de 16 pontos. Os candidatos são gerados sob demanda, sem array.
      for (let candidateIndex = 0; candidateIndex <= 64; candidateIndex++) {
        if (candidateIndex === 0) {
          candidate.x = desiredX;
          candidate.z = desiredZ;
          candidate.ring = 0;
        } else {
          const ring = Math.ceil(candidateIndex / 16);
          const step = (candidateIndex - 1) % 16;
          const offsetAngle = (step / 16) * Math.PI * 2;
          candidate.x = desiredX + Math.cos(offsetAngle) * ring * .12;
          candidate.z = desiredZ + Math.sin(offsetAngle) * ring * .12;
          candidate.ring = ring;
        }
        const c = Math.cos(angle);
        const si = Math.sin(angle);
        const ox = (local.min.x + local.max.x) / 2;
        const oz = (local.min.z + local.max.z) / 2;
        probe.x = candidate.x + ox * c + oz * si;
        probe.z = candidate.z - ox * si + oz * c;
        probe.hx = (local.max.x - local.min.x) / 2;
        probe.hz = (local.max.z - local.min.z) / 2;
        probe.yaw = angle;
        probe.minY = local.min.y;
        probe.maxY = local.max.y;
        const surfaceY = this.supportedAt(probe);
        if (surfaceY === null) continue;
        const result = new THREE.Vector3(candidate.x, surfaceY - local.min.y + .006, candidate.z);
        const shape = makeShape(local, result, angle);
        if (!this.insideWorld(shape) || this.wallBetween(shape.x, shape.z)) continue;
        let blocked = false;
        for (let i = 0; i < blockers.length; i++) {
          if (penetration(shape, blockers[i]) > 0) { blocked = true; break; }
        }
        if (blocked) continue;
        result.surfaceY = surfaceY;
        result.shape = shape;
        result.yaw = angle;
        result.relocated = candidate.ring > 0 || angle !== yaw;
        return result;
      }
    }
    return null;
  }

  createDropMarker() {
    const group = new THREE.Group();
    group.name = 'Marcador de colocação';
    // Retângulo com o tamanho e o giro reais do objeto, mostrando onde ele vai ficar.
    const outline = new THREE.LineBasicMaterial({ color: 0x6fe08a, depthTest: false, transparent: true });
    const fill = new THREE.MeshBasicMaterial({ color: 0x6fe08a, transparent: true, opacity: .24, depthWrite: false, side: THREE.DoubleSide });
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const edges = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new THREE.Vector3(x, 0, z))), outline);
    group.add(new THREE.Mesh(plane, fill), edges);
    group.renderOrder = 10;
    group.visible = false;
    group.userData = { outline, fill };
    this.scene.add(group);
    return group;
  }

  hideDropMarker() {
    if (this.dropMarker) this.dropMarker.visible = false;
    this.dropInfo = null;
    this.dropMarkerTimer = 0;
  }

  updateDropMarker(delta) {
    const marker = this.dropMarker;
    if (!this.held || this.primaryDown) { marker.visible = false; return; }
    this.dropMarkerTimer -= delta;
    if (this.dropMarkerTimer <= 0 || !this.dropInfo) {
      this.dropMarkerTimer = .1;
      const target = this.getDropTarget();
      const pos = this.getSafeDropPosition(this.held, target.x, target.z);
      let shape = pos?.shape;
      let y = pos?.surfaceY;
      if (!pos) {
        // Sem lugar válido: mostra em vermelho onde o jogador está tentando soltar.
        shape = makeShape(this.getLocalBounds(this.held), { x: target.x, y: 0, z: target.z }, this.held.rotation.y);
        y = this.supportHeight(target.x, target.z);
      }
      this.dropInfo = { pos, shape, y, color: !pos ? 0xff5a4d : pos.relocated ? 0xffc14d : 0x6fe08a };
    }
    const { shape, y, color } = this.dropInfo;
    marker.visible = true;
    marker.position.set(shape.x, y + .012, shape.z);
    marker.rotation.y = shape.yaw;
    marker.scale.set(shape.hx, 1, shape.hz);
    marker.userData.outline.color.setHex(color);
    marker.userData.fill.color.setHex(color);
  }

  animateCutter(delta) {
    const wheel = this.held.userData.wheel;
    this.cutterKick = Math.max(0, this.cutterKick - delta * 3.2);
    this.held.rotation.x = -Math.sin(this.cutterKick * Math.PI) * .45;
    if (wheel && this.cutterKick > 0) wheel.rotation.y += delta * 22;
  }

  rotateHeldItem() {
    if (!this.held) return;
    const previousRotation = this.held.rotation.clone();
    const previousYaw = this.heldRotation;
    const nextYaw = previousYaw + Math.PI / 8;
    const steps = 8;
    let blocked = false;
    const obstacles = this.getHeldObstacles(this.held);

    // Verifica a rotação em pequenos incrementos, não apenas no ângulo final.
    for (let i = 1; i <= steps; i++) {
      this.held.rotation.y = THREE.MathUtils.lerp(previousYaw, nextYaw, i / steps);
      const previousShape = this.heldShape(this.held, this.held.position, previousYaw);
      if (!this.canOccupy(this.heldShape(this.held), obstacles, previousShape)) {
        blocked = true;
        break;
      }
    }

    if (blocked) {
      this.heldRotation = previousYaw;
      this.held.rotation.copy(previousRotation);
      this.ui.showToast('Sem espaço para girar o objeto aqui. Afaste-o dos móveis primeiro.');
    } else {
      this.heldRotation = nextYaw;
      this.recordLastHeldSafeTransform();
    }
  }


  clearHeldReference() {
    this.held = null;
    this.heldStartTransform = null;
    this.lastHeldSafePosition = null;
    this.lastHeldSafeTransform = null;
    this.primaryDown = false;
    this.lastWorkLocal = null;
    this.hideDropMarker();
    this.ui.hideInteraction();
  }

  dropItem() {
    if (!this.held) return;
    const item = this.held;
    if (item.userData.pickup?.type === 'rollingPin') this.pizza.finishRollStroke();
    this.primaryDown = false;
    this.lastWorkLocal = null;
    this.camera.updateWorldMatrix(true, false);
    this.camera.getWorldDirection(this.forward);
    // Utensílios que giram durante o uso voltam a ficar deitados ao serem soltos.
    if (['pizzaCutter', 'rollingPin'].includes(item.userData.pickup?.type)) item.rotation.x = 0;
    const target = this.getDropTarget();
    const safePosition = this.getSafeDropPosition(item, target.x, target.z);

    if (!safePosition) {
      // Sem posição válida: o objeto continua na mão.
      gameAudio.play('alert', 1.2);
      this.ui.showToast('Não dá para soltar aqui. Escolha um lugar livre e plano.');
      return false;
    }
    item.position.copy(safePosition);
    this.heldRotation = safePosition.yaw;
    item.rotation.y = safePosition.yaw;
    item.updateWorldMatrix(true, true);
      this.ui.showToast(safePosition.relocated
        ? `${item.userData.pickup.name} colocado no espaço livre mais próximo.`
        : `${item.userData.pickup.name} colocado.`);

    this.held = null;
    this.heldStartTransform = null;
    this.lastHeldSafePosition = null;
    this.lastHeldSafeTransform = null;
    this.hideDropMarker();
    this.ui.hideInteraction();
    return true;
  }

  clear() {
    if (this.held?.userData.pickup?.type === 'rollingPin') this.pizza.breakRollStroke();
    this.primaryDown = false;
    this.lastWorkLocal = null;
    this.currentPickup = null;
    this.currentStation = null;
    this.setHighlight(null);
    this.hideDropMarker();
    this.ui.hideInteraction();
  }

  dispose() {
    this.clear();
    if (this.held && !this.dropItem() && this.heldStartTransform) {
      this.held.position.copy(this.heldStartTransform.position);
      this.held.rotation.copy(this.heldStartTransform.rotation);
    }
    if (this.dropMarker) {
      this.scene.remove(this.dropMarker);
      disposeObjectResources(this.dropMarker);
      this.dropMarker = null;
    }
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.domElement.removeEventListener('wheel', this.onWheel);
  }
}
