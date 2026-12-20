import { hasSavedGame, getSaveSummary, clearSavedGame, consumeNewGameFlag } from './saveGame.js';
import * as THREE from 'three';
import { PizzeriaScene } from './scene.js';
import { PlayerController } from './player.js';
import { InteractionSystem } from './interaction.js';
import { PizzaPreparation } from './pizza.js';
import { Crew } from './crew.js';
import { CrewView } from './crewView.js';
import { GameUI } from './ui.js';
import { CustomerManager } from './customers.js';
import { OrderSystem } from './orders.js';
import { EconomySystem, formatBRL } from './economy.js';
import { ReputationSystem } from './reputation.js';
import { ManagementSystem } from './management.js';
import { GameClock } from './gameClock.js';
import { TutorialGuide } from './tutorial.js';
import { FOG_COLOR } from './sky.js';
import { createDayCycle } from './dayCycle.js';
import { dayPlan, showDaySummary } from './daySummary.js';
let dayCycle = null;
import { gameAudio } from './audio.js';
import { settings } from './settings.js';
import { setupOptions, applyQuality, maxPixelRatio } from './options.js';
import { createAdaptiveResolution } from './adaptiveQuality.js';
import { batchDecor } from './staticBatch.js';
import { Crowd, NPC_RADIUS } from './crowd.js';

const ui = new GameUI();
let storeMode = 'open';
let discardSaveOnUnload = false;
// Controla se a pizzaria está aberta: fechada até o tutorial acabar (ou ser pulado).
function setStoreMode(mode) {
  storeMode = mode;
  customers?.setStoreMode(mode);
  if (orders) orders.timePaused = mode === 'training';
  ui.setStoreStatus(mode);
}
const tutorial = new TutorialGuide(ui, { setStoreMode });
let renderer;
let adaptiveResolution = null; // ver adaptiveQuality.js
let halfRateShadows = false;
let shadowFrame = 0;
// Contador opcional de desempenho: abra o jogo com ?fps no endereço.
const fpsBox = new URLSearchParams(location.search).has('fps') ? Object.assign(document.createElement('div'), { id: 'fps-meter' }) : null;
if (fpsBox) {
  Object.assign(fpsBox.style, { position: 'fixed', left: '8px', bottom: '8px', zIndex: 9999, padding: '4px 8px', font: '12px/1.3 monospace', color: '#9f9', background: 'rgba(0,0,0,.55)', borderRadius: '6px', pointerEvents: 'none' });
  document.body.appendChild(fpsBox);
}
let fpsFrames = 0;
let fpsTime = 0;
let player;
let interactions;
let pizzaPreparation;
let crew;
let crewView;
let customers;
let orders;
let economy;
let reputation;
let management;
let gameClock;
let world;
let pendingManagementTab = null;
let closingNoticeShown = false;
const clock = new THREE.Clock();

function init() {
  try {
    const container = document.querySelector('#game-container');
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(FOG_COLOR);
    scene.fog = new THREE.Fog(FOG_COLOR, 62, 172);

    const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, .1, 210);
    camera.position.set(0, 1.66, 2.7);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.prepend(renderer.domElement);
    applyQuality(renderer, scene);
    // Resolução adaptativa: só reduz se o PC não segurar a fluidez (ver adaptiveQuality.js).
    adaptiveResolution = createAdaptiveResolution({
      maxRatio: maxPixelRatio,
      apply: (ratio) => { renderer.setPixelRatio(ratio); renderer.setSize(window.innerWidth, window.innerHeight); },
      canHalfShadows: () => renderer.shadowMap.enabled,
      setHalfShadows: (on) => {
        halfRateShadows = Boolean(on && renderer.shadowMap.enabled);
        renderer.shadowMap.autoUpdate = !halfRateShadows;
        renderer.shadowMap.needsUpdate = true;
        shadowFrame = 0;
      },
    });

    world = new PizzeriaScene(scene);
    // Tampas de mesa/balcão recebem objetos (raycast de apoio): ficam como estão.
    world.placementSurfaces.forEach((surface) => { surface.userData.keepSeparate = true; });
    try { batchDecor(scene); } catch (error) { console.warn('Fusão da decoração ignorada:', error); } // menos chamadas de desenho (staticBatch.js)
    world.camera = camera; // usado para não desenhar/animar pessoas fora da tela (shopDetails.js)
    player = new PlayerController(camera, renderer.domElement, world.colliders);
    player.npcBodies = () => world.npcBodies || [];
    economy = new EconomySystem();
    gameClock = new GameClock(economy.state.dayNumber);
    reputation = new ReputationSystem();
    ui.updateGameClock(gameClock.getSnapshot());
    management = new ManagementSystem(economy, {
      getReputation: () => reputation.state.score,
      notify: (message) => ui.showToast(message),
      onDeliveryReady: () => {
        ui.showToast('📦 Sua entrega chegou! Pegue as caixas na frente da pizzaria e pressione E para guardar no estoque.');
        world.setDeliveryReady(management.getReadyIngredientIds());
        refreshManagementUI();
      },
    });

    orders = new OrderSystem(ui);
    customers = new CustomerManager(world, ui, orders, reputation);
    pizzaPreparation = new PizzaPreparation(world, ui, orders);
    // Primeira partida: a loja fica fechada até o tutorial terminar ou ser pulado.
    setStoreMode(ui.hasCompletedTutorial() ? 'open' : 'closed');
    pizzaPreparation.setIngredientConsumer((ingredientId, grams) => management.consumeIngredient(ingredientId, grams));
    management.applyToGame(pizzaPreparation, orders, world);

    orders.addCompletionListener((order, result, snapshot) => {
      const financial = economy.recordCompletedOrder(order, result, snapshot);
      if (!financial) return null;
      management.recordProduction();
      management.applyToGame(pizzaPreparation, orders, world);
      const reputationSnapshot = reputation.recordReview(order, result);
      result.reputation = reputationSnapshot;
      refreshFinancialUI();
      refreshManagementUI();
      return financial;
    });

    interactions = new InteractionSystem(camera, world, ui, renderer.domElement, pizzaPreparation);
    crew = new Crew({ management, orders, customers, pizza: pizzaPreparation, notify: (message) => ui.showToast(message), changed: () => { world.setDeliveryReady(management.getReadyIngredientIds()); refreshFinancialUI(); } });
    crewView = new CrewView(world, customers, crew, orders);
    pizzaPreparation.ovenBlocked = () => [...crew.jobs.values()].filter((job) => job.stage === 'oven').length >= management.ovenSlots;
    interactions.counterHandler = () => customers.takeOrder() || crew.deliverReady();
    interactions.setManagementActionHandler((action, tab = 'overview') => {
      if (action === 'open') {
        if (player.isLocked) {
          pendingManagementTab = tab;
          player.unlock();
        } else {
          ui.openManagementPanel(getManagementData(), tab);
        }
      } else if (action === 'receive') {
        const result = management.receiveReadyDeliveries();
        world.setDeliveryReady(management.getReadyIngredientIds());
        ui.showToast(result.message);
        refreshManagementUI();
      }
    });

    const startButton = document.querySelector('#start-button');
    const resumeButton = document.querySelector('#resume-button');
    const controlsButton = document.querySelector('#controls-button');
    const tutorialButton = document.querySelector('#tutorial-button');
    const tutorialExitButton = document.querySelector('#tutorial-coach-exit-button');
    const backToPauseButton = document.querySelector('#back-to-pause-button');
    const financeButton = document.querySelector('#finance-button');
    const financeCloseButton = document.querySelector('#finance-close-button');
    const financeCloseDayButton = document.querySelector('#finance-close-day-button');
    const managementButton = document.querySelector('#management-button');
    const managementCloseButton = document.querySelector('#management-close-button');
    const managementScreen = document.querySelector('#management-screen');

    setupOptions({ ui, player, renderer, scene: world.scene, adaptiveResolution });
    // Sons: liberados no primeiro clique/tecla (regra dos navegadores) e música ao entrar no jogo.
    const unlockAudio = () => { gameAudio.unlock(); gameAudio.startMusic(); };
    window.addEventListener('pointerdown', () => gameAudio.unlock(), { once: true });
    document.addEventListener('click', (event) => { if (event.target.closest('button, .start-pill')) gameAudio.play('click'); });
    const startGame = () => {
      unlockAudio();
      if (!ui.hasCompletedTutorial() && !tutorial.active) tutorial.start(getTutorialContext(), { gateStore: true });
      player.lock();
    };
    startButton?.addEventListener('click', startGame);
    document.querySelector('#continue-button')?.addEventListener('click', startGame);
    document.querySelector('#new-game-button')?.addEventListener('click', () => {
      // Sem progresso salvo não há nada a perder: começa direto.
      if (!hasSavedGame()) { startGame(); return; }
      ui.openNewGameWarning(getSaveSummary());
    });
    document.querySelector('#new-game-cancel')?.addEventListener('click', () => ui.closeNewGameWarning());
    document.querySelector('#new-game-confirm')?.addEventListener('click', () => {
      // Apaga o save e recarrega para recriar todos os sistemas do zero; o beforeunload não pode regravar.
      discardSaveOnUnload = true;
      renderer?.setAnimationLoop(null);
      clearSavedGame();
      location.reload();
    });
    resumeButton?.addEventListener('click', () => player.lock());
    // Volta à tela de start: recarregar grava o progresso (beforeunload) e recria tudo do zero.
    document.querySelector('#home-button')?.addEventListener('click', () => {
      renderer?.setAnimationLoop(null);
      location.reload();
    });
    controlsButton?.addEventListener('click', () => ui.showControlsMenu());
    tutorialButton?.addEventListener('click', () => {
      // Refazer o tutorial depois de concluído não fecha a loja; antes disso, a trava continua valendo.
      tutorial.start(getTutorialContext(), { gateStore: !ui.hasCompletedTutorial() });
      player.lock();
    });
    tutorialExitButton?.addEventListener('click', () => {
      const skipped = tutorialExitButton.dataset.complete !== 'true';
      if (skipped && !ui.isTutorialSkipArmed()) {
        ui.armTutorialSkip();
        return;
      }
      tutorial.finish({ skipped });
    });
    backToPauseButton?.addEventListener('click', () => ui.showPauseMenu());
    financeButton?.addEventListener('click', () => ui.openFinancePanel(getFinancialData()));
    financeCloseButton?.addEventListener('click', () => ui.closeFinancePanel());
    managementButton?.addEventListener('click', () => ui.openManagementPanel(getManagementData()));
    managementCloseButton?.addEventListener('click', () => ui.closeManagementPanel());

    financeCloseDayButton?.addEventListener('click', () => closeDay(false));

    const updatePurchasePreview = (input, commit = false) => {
      if (!input) return;
      const data = getManagementData();
      const supplier = (data?.suppliers || []).find((item) => item.id === ui.managementSupplier);
      if (!supplier) return;
      const inputs = [...ui.managementContent.querySelectorAll('[data-pack-count]')];
      let totalCents = 0;
      let selectedCount = 0;
      let invalidCapacity = false;
      for (const itemInput of inputs) {
        const ingredientId = itemInput.dataset.packCount;
        const product = supplier.products.find((entry) => entry.id === ingredientId);
        if (!product) continue;
        const raw = String(itemInput.value ?? '').trim();
        let packs = raw === '' || Number(raw) <= 0 ? 0 : Math.min(20, Math.max(supplier.minimumPacks, Math.round(Number(raw) || 0)));
        if (commit && itemInput === input) itemInput.value = String(packs);
        const subtotal = product.priceCents * packs;
        totalCents += subtotal;
        if (packs > 0) selectedCount++;
        const lineTotal = ui.managementContent.querySelector(`[data-buy-total="${ingredientId}"]`);
        if (lineTotal) lineTotal.textContent = `Subtotal: ${formatBRL(subtotal)}`;
        const lineOverCapacity = packs > 0 && packs * product.packGrams > product.availableCapacityGrams + 1e-6;
        if (lineOverCapacity) invalidCapacity = true;
      }
      const total = ui.managementContent.querySelector('[data-order-total]');
      if (total) total.textContent = `Total: ${formatBRL(totalCents)}`;
      const confirm = ui.managementContent.querySelector('[data-action="purchase-order"]');
      const canAfford = Number(data?.balanceCents || 0) >= totalCents;
      if (confirm) confirm.disabled = selectedCount === 0 || invalidCapacity || !canAfford;
      const message = ui.managementContent.querySelector('[data-order-message]');
      if (message) {
        message.textContent = selectedCount === 0
          ? `Selecione os ingredientes. Mínimo ${supplier.minimumPacks} pacote(s) por item escolhido.`
          : invalidCapacity
            ? 'Quantidade acima do espaço disponível em pelo menos um ingrediente.'
            : !canAfford
              ? 'Saldo insuficiente para confirmar este pedido.'
              : `${selectedCount} ingrediente(s) selecionado(s) · entrega estimada em ${supplier.deliverySeconds} s.`;
      }
    };
    managementScreen?.addEventListener('input', (event) => {
      updatePurchasePreview(event.target.closest('[data-pack-count]'), false);
    });
    managementScreen?.addEventListener('change', (event) => {
      updatePurchasePreview(event.target.closest('[data-pack-count]'), true);
    });

    managementScreen?.addEventListener('click', (event) => {
      const tabButton = event.target.closest('[data-management-tab]');
      if (tabButton) {
        refreshManagementUI(tabButton.dataset.managementTab);
        return;
      }
      const actionButton = event.target.closest('[data-action]');
      if (!actionButton || actionButton.disabled) return;
      handleManagementAction(actionButton);
    });

    player.controls.addEventListener('lock', () => ui.enterGame());
    player.controls.addEventListener('unlock', () => {
      interactions.clear();
      ui.pauseGame();
      if (pendingManagementTab) {
        const tab = pendingManagementTab;
        pendingManagementTab = null;
        ui.openManagementPanel(getManagementData(), tab);
      } else {
        ui.showToast('Pressione CONTINUAR para voltar à pizzaria.');
      }
    });

    window.addEventListener('resize', onResize);
    refreshFinancialUI();
    refreshManagementUI();
    ui.setLoading(70);
    prepareScene(scene, camera).then(() => {
      ui.setLoading(100);
      clock.getDelta();
      renderer.setAnimationLoop(animate);
      setTimeout(() => {
        ui.showStart({ summary: getSaveSummary(), freshGame: consumeNewGameFlag() });
      }, 350);
    });
  } catch (error) {
    console.error(error);
    ui.showError(error?.message || 'Erro inesperado ao carregar o jogo.');
  }
}

async function prepareScene(scene, camera) {
  try {
    const timeout = new Promise((resolve) => setTimeout(resolve, 15000));
    await Promise.race([Promise.all([world.modelsReady, customers?.modelsReady]), timeout]);
    ui.setLoading(85);
    await renderer.compileAsync(scene, camera);
    const culled = [];
    scene.traverse((node) => {
      if (node.frustumCulled) { culled.push(node); node.frustumCulled = false; }
    });
    renderer.render(scene, camera);
    culled.forEach((node) => { node.frustumCulled = true; });
  } catch (error) {
    console.warn('Não foi possível preparar a cena antecipadamente:', error);
  }
}

function animate() {
  const delta = clock.getDelta();
  if (player?.isLocked) adaptiveResolution?.tick(delta);
  if (fpsBox && delta < 1) {
    fpsFrames++; fpsTime += delta;
    if (fpsTime >= 0.5) {
      fpsBox.textContent = `${Math.round(fpsFrames / fpsTime)} fps · resolução ${(adaptiveResolution?.ratio ?? 1).toFixed(2)}x${halfRateShadows ? ' · sombras 1/2' : ''}`;
      fpsFrames = 0; fpsTime = 0;
    }
  }
  if (halfRateShadows) renderer.shadowMap.needsUpdate = (shadowFrame++ & 1) === 0; // sombras a cada 2 quadros
  if (player?.isLocked) {
    // O relógio só corre com a pizzaria aberta; durante o tutorial fica parado.
    const gameTime = gameClock?.update(delta, economy?.state?.dayNumber || 1, storeMode === 'open');
    ui.updateGameClock(gameTime);
    if (gameTime?.isClosingTime && !closingNoticeShown) {
      closingNoticeShown = true;
      closeDay(true);
    }
    player.update(delta);
    customers?.setRushHour(storeMode === 'open' && Boolean(gameTime?.isRush));
    customers?.update(delta, player.camera.position);
    pizzaPreparation?.update(delta);
    if (storeMode === 'open') crew?.update(delta);
    crewView?.update(delta);
    updateCrowd(delta);
    interactions?.update(delta);
    orders?.update(delta, pizzaPreparation);
    economy?.update(delta, pizzaPreparation);
    const deliveriesChanged = management?.update(delta);
    if (deliveriesChanged) refreshManagementUI();
    world?.update(delta, player.camera.position, customers?.getDoorPositions() || []);
    if (world) {
      dayCycle ||= createDayCycle(world.scene);
      dayCycle(gameClock?.minuteOfDay ?? 480, player.camera.position);
      world.setDayMinute(gameClock?.minuteOfDay ?? 480);
    }
    if (pizzaPreparation) pizzaPreparation.onWaste = () => economy?.recordWaste();
    if (storeMode === 'open' && economy && announcedDay !== economy.state.dayNumber) {
      announcedDay = economy.state.dayNumber;
      const plan = dayPlan(announcedDay);
      ui.showToast(`📅 ${plan.name}. Meta: ${plan.goal} pizzas.`);
    }
  }
  if (!player?.isLocked && ui.managementScreen && !ui.managementScreen.classList.contains('hidden')) {
    // Com o painel aberto o tempo das entregas continua correndo.
    if (management?.update(Math.min(delta, .1))) refreshManagementUI();
  }
  tutorial?.update(getTutorialContext());
  updateTutorialGuidance();
  updateStockAlert(delta);
  updateSounds(delta);
  renderer.render(world.scene, cameraFromPlayer());
}

const markerPoint = new THREE.Vector3();
const RECEIVING_POS = { x: 3.1, z: 14.5 }; // frente da pizzaria, ao lado da porta
const markerLabels = {
  prepBench: 'ÁREA DE PREPARO',
  rollingPin: 'ROLO DE MASSA',
  dough: 'MASSA',
  sauceBowl: 'MOLHO',
  cheeseBowl: 'MUÇARELA',
  pizzaPeel: 'PÁ DE PIZZA',
  pizzaCutter: 'CORTADOR',
  pizzaBox: 'CAIXA',
  finishing: 'BANCADA DE FINALIZAÇÃO',
  oven: 'FORNO',
  counter: 'BALCÃO',
  terminal: 'COMPUTADOR',
  receiving: 'RECEBIMENTO',
  trash: 'LIXEIRA',
};
const TOPPING_NAMES = { pepperoni: 'PEPPERONI', calabresa: 'CALABRESA', mushroom: 'COGUMELOS', olive: 'AZEITONAS', pepper: 'PIMENTÃO', bacon: 'BACON' };

const crowd = new Crowd({ canStand: (x, z) => !world.colliders.some((box) => !box.heldOnly && !box.dynamic && box.active !== false
  && Math.hypot(x - Math.max(box.minX, Math.min(x, box.maxX)), z - Math.max(box.minZ, Math.min(z, box.maxZ))) < .18) });
const MOVING_CUSTOMER_STATES = new Set(['WALKING_TO_ENTRANCE', 'ENTERING', 'WALKING_TO_QUEUE', 'WALKING_TO_EXIT', 'LEAVING', 'AWAITING']);
const crowdBodies = [];
const crowdNpcBodies = [];
const crowdBodyCache = new WeakMap();
let crowdPlayerObstacle = null;
const crowdObstacles = [];

function cachedCrowdBody(key, position, movable) {
  let body = crowdBodyCache.get(key);
  if (!body) {
    body = { key, position, movable, radius: NPC_RADIUS };
    crowdBodyCache.set(key, body);
  } else {
    body.position = position;
    body.movable = movable;
  }
  return body;
}

// Junta clientes, equipe e pedestres sem criar arrays/objetos para cada NPC a cada quadro.
// As referências dos personagens são estáveis; apenas posição e estado de movimento mudam.
function updateCrowd(delta) {
  crowdBodies.length = 0;
  for (const customer of customers?.customers || []) {
    crowdBodies.push(cachedCrowdBody(customer, customer.group.position, MOVING_CUSTOMER_STATES.has(customer.state)));
  }
  for (const character of crewView?.people?.values?.() || []) {
    crowdBodies.push(cachedCrowdBody(character, character.group.position, false));
  }
  for (const walker of world.walkers || []) {
    crowdBodies.push(cachedCrowdBody(walker, walker.g.position, true));
  }

  const cameraPosition = player.camera.position;
  if (!crowdPlayerObstacle) {
    crowdPlayerObstacle = { key: player, position: cameraPosition, radius: player.radius, movable: false };
    crowdObstacles.push(crowdPlayerObstacle);
  } else {
    crowdPlayerObstacle.position = cameraPosition;
  }
  crowd.update(Math.min(delta, .05), crowdBodies, crowdObstacles);

  // Lista pública reaproveitada pelo jogador e pelo sistema de colisão dos objetos.
  crowdNpcBodies.length = crowdBodies.length;
  for (let i = 0; i < crowdBodies.length; i++) {
    const body = crowdBodies[i];
    let npc = crowdNpcBodies[i];
    if (!npc) npc = crowdNpcBodies[i] = { x: 0, z: 0, radius: body.radius };
    npc.x = body.position.x;
    npc.z = body.position.z;
    npc.radius = body.radius;
  }
  world.npcBodies = crowdNpcBodies;
}

function findPickup(predicate) {
  return (world?.pickups || []).find((item) => item.userData?.pickup && predicate(item.userData.pickup) && item !== interactions?.held);
}

function objectTop(object, lift) {
  return object.getWorldPosition(markerPoint).add(new THREE.Vector3(0, lift, 0));
}

function getTutorialTarget(name) {
  if (!name) return null;
  if (name.startsWith('topping:')) {
    const id = name.slice(8);
    const tray = findPickup((pickup) => pickup.type === 'toppingBowl' && pickup.ingredientId === id);
    return tray ? { point: objectTop(tray, .38), label: TOPPING_NAMES[id] || 'COBERTURA' } : null;
  }
  const label = markerLabels[name] || '';
  switch (name) {
    case 'prepBench': return { point: markerPoint.set(-2.2, 1.55, -1.5), label };
    case 'rollingPin': case 'pizzaPeel': case 'pizzaCutter': {
      const item = findPickup((pickup) => pickup.type === name);
      return item ? { point: objectTop(item, .4), label } : null;
    }
    case 'sauceBowl': case 'cheeseBowl': {
      const item = findPickup((pickup) => pickup.type === name);
      return item ? { point: objectTop(item, .4), label } : null;
    }
    case 'dough': {
      const dough = pizzaPreparation?.dough;
      return dough ? { point: objectTop(dough, .5), label } : null;
    }
    case 'pizzaBox': return world?.pizzaBox ? { point: objectTop(world.pizzaBox, .75), label } : null;
    case 'finishing': return world?.finishingStation ? { point: objectTop(world.finishingStation, 1.5), label } : null;
    case 'oven': return world?.ovenRoot ? { point: objectTop(world.ovenRoot, 1.75), label } : null;
    case 'terminal': return world?.managementTerminal ? { point: objectTop(world.managementTerminal, 1.75), label } : null;
    case 'counter': return { point: markerPoint.set(-.09, 1.55, 4.0), label };
    case 'trash': return world?.trashBin ? { point: objectTop(world.trashBin, 1.3), label } : null;
    case 'receiving': return { point: markerPoint.set(RECEIVING_POS.x, 1.2, RECEIVING_POS.z), label };
    default: return null;
  }
}

// Destaca elementos do HUD e desenha o marcador flutuante do passo atual.
function updateTutorialGuidance() {
  if (!tutorial) return;
  const visible = tutorial.active && player?.isLocked;
  ui.setTutorialHighlight(visible ? tutorial.getHighlight() : null);
  ui.setTutorialShifted(tutorial.active && ui.isOvenPanelVisible());
  ui.setTutorialDocked(!player?.isLocked && ui.isAdminPanelOpen());
  const name = visible ? tutorial.getTarget(getTutorialContext()) : null;
  const target = getTutorialTarget(name);
  if (!target) { ui.setTutorialMarker(null); return; }
  const point = target.point;
  const markerLabel = target.label;
  const camera = player.camera;
  const ndc = point.clone().project(camera);
  const behind = ndc.z > 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  let x = (ndc.x * .5 + .5) * width;
  let y = (-ndc.y * .5 + .5) * height;
  if (behind) { x = width - x; y = height - y; }
  const margin = 46;
  const offscreen = behind || x < margin || x > width - margin || y < margin || y > height - margin;
  if (!offscreen) {
    ui.setTutorialMarker({ x, y, label: markerLabel });
    return;
  }
  const cx = width / 2;
  const cy = height / 2;
  const angle = Math.atan2(y - cy, x - cx);
  const scale = Math.min((width / 2 - margin) / Math.max(Math.abs(Math.cos(angle)), .001), (height / 2 - margin) / Math.max(Math.abs(Math.sin(angle)), .001));
  ui.setTutorialMarker({ x: cx + Math.cos(angle) * scale, y: cy + Math.sin(angle) * scale, angle, edge: true, label: markerLabel });
}

function getTutorialContext() {
  return { player, interactions, pizza: pizzaPreparation, orders, ui, management, world };
}

function getFinancialData() {
  if (!economy || !reputation) return null;
  const reputationSnapshot = reputation.getSnapshot();
  return { economy: economy.getSnapshot(reputationSnapshot), reputation: reputationSnapshot };
}

function getManagementData() {
  if (!management || !economy || !reputation) return null;
  const reputationSnapshot = reputation.getSnapshot();
  const economySnapshot = economy.getSnapshot(reputationSnapshot);
  return management.getSnapshot(economySnapshot, reputationSnapshot);
}

function refreshFinancialUI() {
  const data = getFinancialData();
  if (!data) return;
  ui.updateEconomyHUD(data);
  if (ui.financeScreen && !ui.financeScreen.classList.contains('hidden')) ui.renderFinancePanel(data);
  refreshManagementUI();
}

function refreshManagementUI(tab = ui.managementTab) {
  const data = getManagementData();
  if (!data || !ui.managementScreen || ui.managementScreen.classList.contains('hidden')) return;
  ui.renderManagementPanel(data, tab);
}

function handleManagementAction(button) {
  const action = button.dataset.action;
  let result = null;
  if (action === 'select-supplier') {
    ui.managementSupplier = button.dataset.supplier || 'express';
    refreshManagementUI('suppliers');
    return;
  }
  if (action === 'purchase-order') {
    const selectedSupplier = getManagementData()?.suppliers?.find((item) => item.id === button.dataset.supplier);
    const minimum = Math.max(1, Number(selectedSupplier?.minimumPacks) || 1);
    const items = [...ui.managementContent.querySelectorAll('[data-pack-count]')]
      .map((input) => ({ ingredientId: input.dataset.packCount, packs: Math.round(Number(input.value) || 0) }))
      .filter((item) => item.packs > 0)
      .map((item) => ({ ...item, packs: Math.max(minimum, Math.min(20, item.packs)) }));
    result = management.purchaseOrder(button.dataset.supplier, items);
  } else if (action === 'buy') {
    const ingredientId = button.dataset.ingredient;
    const quantityInput = ui.managementContent.querySelector(`[data-pack-count="${ingredientId}"]`);
    const selectedSupplier = getManagementData()?.suppliers?.find((item) => item.id === button.dataset.supplier);
    const minimum = Math.max(1, Number(selectedSupplier?.minimumPacks) || 1);
    const packs = Math.max(minimum, Math.min(20, Math.round(Number(quantityInput?.value) || minimum)));
    result = management.purchaseIngredients(button.dataset.supplier, ingredientId, packs);
  } else if (action === 'upgrade') {
    result = management.purchaseUpgrade(button.dataset.equipment);
    if (result.ok) management.applyToGame(pizzaPreparation, orders, world);
  } else if (action === 'repair') {
    result = management.repairEquipment(button.dataset.equipment);
    if (result.ok) management.applyToGame(pizzaPreparation, orders, world);
  } else if (action === 'hire') {
    result = management.hireStaff(button.dataset.role);
    if (result.ok) management.applyToGame(pizzaPreparation, orders, world);
  } else if (action === 'dismiss') {
    result = management.dismissStaff(button.dataset.role);
    if (result.ok) management.applyToGame(pizzaPreparation, orders, world);
  } else if (action === 'staff-upgrade') {
    result = management.upgradeStaff(button.dataset.id);
  } else if (action === 'expand-oven') {
    result = management.expandOven();
  } else if (action === 'decoration') {
    result = management.purchaseDecoration(button.dataset.decoration, world);
  }
  if (result) {
    ui.setManagementNotice(result.message || (result.ok ? 'Alteração registrada e salva.' : 'Não foi possível concluir a operação.'));
    if (result.ok) ui.showToast(result.message || 'Alteração concluída.');
    else ui.showToast(result.message || 'Operação não realizada.');
  }
  refreshFinancialUI();
  refreshManagementUI(ui.managementTab);
}

const soundState = { held: null, roll: 0, sauce: 0, cheese: 0, topping: 0, cuts: 0, oven: false, orders: 0, delivered: false, step: 0, trash: 0 };
// Efeitos sonoros derivados do estado do jogo (sem mexer na lógica de cada sistema).
function updateSounds(delta) {
  if (!player?.isLocked || !pizzaPreparation) return;
  const p = pizzaPreparation;
  const held = interactions?.held || null;
  if (held !== soundState.held) { gameAudio.play(held ? 'pickup' : 'drop'); soundState.held = held; }
  if ((p.rollProgress || 0) > soundState.roll + .01) { gameAudio.play('roll', .15); }
  if ((p.sauceProgress || 0) > soundState.sauce + .01) { gameAudio.play('sauce', .15); }
  if ((p.cheeseProgress || 0) > soundState.cheese + .01) { gameAudio.play('cheese', .12); }
  if ((p.toppingProgress || 0) > soundState.topping + .01) { gameAudio.play('topping', .1); }
  soundState.roll = p.rollProgress || 0; soundState.sauce = p.sauceProgress || 0;
  soundState.cheese = p.cheeseProgress || 0; soundState.topping = p.toppingProgress || 0;
  const cuts = p.cutLines?.length || 0;
  if (cuts > soundState.cuts) gameAudio.play('cut');
  soundState.cuts = cuts;
  if (p.isInOven && !soundState.oven) gameAudio.play('oven');
  if (!p.isInOven && soundState.oven && p.bakeState === 'ready') gameAudio.play('ready');
  soundState.oven = Boolean(p.isInOven);
  const count = orders?.tickets?.length || 0;
  if (count > soundState.orders) gameAudio.play('door', 1);
  soundState.orders = count;
  if (p.deliveryComplete && !soundState.delivered) gameAudio.play('cash');
  soundState.delivered = Boolean(p.deliveryComplete);
  const speed = player.velocity ? Math.hypot(player.velocity.x, player.velocity.z) : 0;
  soundState.step -= delta * (speed > 4 ? 1.7 : 1);
  if (speed > .5 && soundState.step <= 0) { gameAudio.play('step'); soundState.step = .45; }
}

// Fecha o expediente: paga diárias, fecha as contas e começa o próximo dia.
// Automático às 23:59; também usado pelo botão do Painel Financeiro.
let announcedDay = 0;
function closeDay(auto) {
  const payroll = management.billStaffBeforeClosing();
  if (payroll?.insufficient) ui.showToast(payroll.message);
  else if (auto && payroll?.totalCents > 0) ui.showToast(`Diárias pagas: ${formatBRL(payroll.totalCents)}.`);
  const report = economy.closeShift(reputation.getSnapshot());
  if (report) {
    gameClock.syncDay(economy.state.dayNumber);
    closingNoticeShown = false;
    ui.updateGameClock(gameClock.getSnapshot());
    const text = `EXPEDIENTE ${String(report.dayNumber).padStart(2, '0')} FECHADO · ${report.orders} pedidos · Vendas ${formatBRL(report.salesCents)} · Gorjetas ${formatBRL(report.tipsCents)} · Ingredientes ${formatBRL(report.ingredientCostsCents)} · Despesas operacionais ${formatBRL(report.operatingExpensesCents)} · Lucro líquido ${formatBRL(report.netProfitCents)} · Reputação ${Math.round(report.reputation)}/100. Saldo preservado.`;
    ui.setFinanceNotice(text);
    player?.unlock();
    showDaySummary(report, { salaryCents: payroll?.totalCents || 0, unpaid: Boolean(payroll?.insufficient) }, () => player?.lock());
    if (auto) {
      ui.showToast(`🌙 Fim do expediente! Dia ${report.dayNumber} fechado: lucro ${formatBRL(report.netProfitCents)}. Começa o dia ${economy.state.dayNumber}.`);
      gameAudio.play('cash');
    }
  } else {
    ui.setFinanceNotice('Ainda não há atividade suficiente para fechar este expediente. Continue atendendo clientes.');
    if (auto) closingNoticeShown = false;
  }
  refreshFinancialUI();
  refreshManagementUI();
}

let stockAlertTimer = 0;
let stockAlertKey = '';
// Aviso fixo de ingrediente baixo/acabando, visível sem abrir o computador.
function updateStockAlert(delta) {
  stockAlertTimer -= delta;
  if (stockAlertTimer > 0) return;
  stockAlertTimer = 1;
  const box = document.querySelector('#stock-alert');
  if (!box || !management) return;
  const show = player?.isLocked && storeMode === 'open';
  const low = show ? management.getSnapshot().lowStock.slice(0, 5) : [];
  const key = low.map((item) => `${item.id}:${item.empty ? 0 : 1}`).join('|');
  if (key === stockAlertKey) return;
  if (low.length && key.includes(':0') && !stockAlertKey.includes(':0')) gameAudio.play('alert');
  stockAlertKey = key;
  box.classList.toggle('hidden', !low.length);
  box.innerHTML = low.map((item) => `<span class="${item.empty ? 'empty' : ''}">${item.empty ? '🚨' : '⚠'} ${item.name || item.id}${item.empty ? ' acabou' : ' baixo'}</span>`).join('');
}

function cameraFromPlayer() { return player.camera; }

function onResize() {
  if (!renderer || !player) return;
  const camera = player.camera;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  // applyQuality também redimensiona o canvas; preserva a resolução adaptativa atual.
  applyQuality(renderer, world.scene, adaptiveResolution?.ratio ?? null);
}

window.addEventListener('beforeunload', () => {
  renderer?.setAnimationLoop(null);
  player?.dispose();
  interactions?.dispose();
  customers?.dispose();
  if (!discardSaveOnUnload) {
    economy?.save();
    reputation?.save();
    management?.save();
  }
  renderer?.dispose();
});

init();
