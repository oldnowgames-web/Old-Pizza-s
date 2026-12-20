import test from 'node:test';
import assert from 'node:assert/strict';
import { TutorialGuide, TUTORIAL_STEP_COUNT } from '../js/tutorial.js';

function classList(hidden = true) {
  return { contains: (value) => value === 'hidden' ? hidden : false };
}
function makeHarness() {
  const rendered = [];
  const ui = {
    financeScreen: { classList: classList(true) },
    managementScreen: { classList: classList(true) },
    pause: { classList: classList(true) },
    managementTab: 'overview',
    renderTutorialGuide: (data) => rendered.push(data),
    hideTutorialGuide: () => {},
    markTutorialCompleted: () => {},
    showToast: () => {},
  };
  const context = {
    ui,
    player: { distanceTravelled: 0, isLocked: true },
    interactions: { held: null },
    pizza: {
      rollProgress: 0, sauceProgress: 0, cheeseProgress: 0, toppingProgress: 0,
      toppingSpots: [], bakeState: 'raw', isInOven: false, boxClosed: false,
      cutLines: [], packedSliceIndices: new Set(), deliveryComplete: false,
    },
    orders: { currentOrder: null },
    management: { state: { purchaseHistory: [], deliveries: [] } },
  };
  const guide = new TutorialGuide(ui);
  guide.start(context);
  return { guide, context, ui, rendered };
}

test('tutorial é uma sequência longa de tarefas práticas', () => {
  assert.ok(TUTORIAL_STEP_COUNT >= 15);
});

test('tutorial não avança por clicar em próximo: exige movimento real', () => {
  const { guide, context, rendered } = makeHarness();
  guide.update(context);
  assert.match(rendered.at(-1).title, /Conheça a cozinha/);
  context.player.distanceTravelled = 1.4;
  guide.update(context);
  assert.match(rendered.at(-1).title, /Veja o dia/);
});

test('etapa do relógio exige pausar e retomar', () => {
  const { guide, context, rendered, ui } = makeHarness();
  context.player.distanceTravelled = 1.4;
  guide.update(context);
  ui.pause.classList = classList(false);
  context.player.isLocked = false;
  guide.update(context);
  assert.match(rendered.at(-1).title, /Veja o dia/);
  ui.pause.classList = classList(true);
  context.player.isLocked = true;
  guide.update(context);
  assert.match(rendered.at(-1).title, /Pegue o rolo/);
});

test('etapas de produção só avançam com progresso real e coberturas pedidas', () => {
  const { guide, context, rendered, ui } = makeHarness();
  context.player.distanceTravelled = 1.4;
  guide.update(context);
  ui.pause.classList = classList(false); context.player.isLocked = false; guide.update(context);
  ui.pause.classList = classList(true); context.player.isLocked = true; guide.update(context);
  context.interactions.held = { userData: { pickup: { type: 'rollingPin' } } };
  guide.update(context);
  context.pizza.rollProgress = 1; guide.update(context);
  context.pizza.sauceProgress = 1; guide.update(context);
  context.pizza.cheeseProgress = 1; guide.update(context);
  context.orders.currentOrder = { started: true, recipe: { name: 'Pizza Especial', toppings: ['calabresa', 'olive'] } };
  guide.update(context);
  assert.match(rendered.at(-1).title, /Siga a receita/);
  context.pizza.toppingProgress = 1;
  context.pizza.toppingSpots = [{ type: 'calabresa' }];
  guide.update(context);
  context.pizza.toppingSpots.push({ type: 'olive' });
  guide.update(context);
  assert.match(rendered.at(-1).title, /Asse no ponto/);
});

test('etapas financeiras e administrativas exigem abrir os painéis e visitar as abas', () => {
  const { guide, context, ui, rendered } = makeHarness();
  // Avança até a etapa financeira com dados simulados de uma partida já concluída.
  context.player.distanceTravelled = 1.4; guide.update(context);
  ui.pause.classList = classList(false); context.player.isLocked = false; guide.update(context);
  ui.pause.classList = classList(true); context.player.isLocked = true; guide.update(context);
  context.orders.currentOrder = { started: true, recipe: { name: 'Teste', toppings: ['pepperoni'] } }; guide.update(context);
  context.interactions.held = { userData: { pickup: { type: 'rollingPin' } } }; guide.update(context);
  context.pizza.rollProgress = 1; guide.update(context);
  context.pizza.sauceProgress = 1; guide.update(context);
  context.pizza.cheeseProgress = 1; guide.update(context);
  context.orders.currentOrder = { started: true, recipe: { name: 'Teste', toppings: ['pepperoni'] } }; guide.update(context);
  context.pizza.toppingProgress = 1; context.pizza.toppingSpots = [{ type: 'pepperoni' }]; guide.update(context);
  context.pizza.bakeState = 'ready'; context.pizza.isInOven = false; guide.update(context);
  context.pizza.boxClosed = true; context.pizza.cutLines = [1,2,3,4]; context.pizza.packedSliceIndices = new Set([0,1,2,3,4,5,6,7]); guide.update(context);
  context.pizza.deliveryComplete = true; guide.update(context);
  assert.match(rendered.at(-1).title, /lixeira/);
  context.world = { trashBin: { position: {} } };
  context.player.camera = { position: { distanceTo: () => 1 } };
  guide.update(context);
  ui.financeScreen.classList = classList(false); guide.update(context);
  assert.match(rendered.at(-1).title, /Abra a administração/);
  ui.managementScreen.classList = classList(false); guide.update(context);
  assert.match(rendered.at(-1).title, /Consulte o estoque/);
  for (const tab of ['inventory','suppliers']) {
    ui.managementTab = tab;
    guide.update(context);
  }
  assert.match(rendered.at(-1).title, /Faça uma compra/);
  context.management.state.purchaseHistory.push({ id: 'PO-TUTORIAL-1' });
  guide.update(context);
  assert.match(rendered.at(-1).title, /Receba a mercadoria/);
  context.management.state.deliveries.push({ id: 'PO-TUTORIAL-1', status: 'RECEIVED' });
  guide.update(context);
  for (const tab of ['equipment','staff']) {
    ui.managementTab = tab;
    guide.update(context);
  }
  assert.equal(guide.active, false);
  assert.match(rendered.at(-1).title, /Você está pronto/);
});

function makeGatedHarness() {
  const modes = [];
  const rendered = [];
  const ui = {
    financeScreen: { classList: classList(true) },
    managementScreen: { classList: classList(true) },
    pause: { classList: classList(true) },
    managementTab: 'overview',
    renderTutorialGuide: (data) => rendered.push(data),
    hideTutorialGuide: () => {},
    markTutorialCompleted: () => {},
    showToast: () => {},
  };
  const context = {
    ui,
    player: { distanceTravelled: 0, isLocked: true },
    interactions: { held: null },
    pizza: { rollProgress: 0, sauceProgress: 0, cheeseProgress: 0, toppingProgress: 0, toppingSpots: [], bakeState: 'raw', isInOven: false, boxClosed: false, cutLines: [], packedSliceIndices: new Set(), deliveryComplete: false },
    orders: { currentOrder: null },
    management: { state: { purchaseHistory: [], deliveries: [] } },
  };
  const guide = new TutorialGuide(ui, { setStoreMode: (mode) => modes.push(mode) });
  return { guide, context, modes, rendered, ui };
}

test('loja fecha ao iniciar o tutorial da primeira partida e abre ao pular', () => {
  const { guide, context, modes } = makeGatedHarness();
  guide.start(context, { gateStore: true });
  assert.deepEqual(modes, ['closed']);
  guide.finish({ skipped: true });
  assert.equal(modes.at(-1), 'open');
});

test('cliente de treino só é liberado ao chegar na etapa do pedido', () => {
  const { guide, context, modes, ui } = makeGatedHarness();
  guide.start(context, { gateStore: true });
  context.player.distanceTravelled = 1.4; guide.update(context);
  ui.pause.classList = classList(false); context.player.isLocked = false; guide.update(context);
  ui.pause.classList = classList(true); context.player.isLocked = true; guide.update(context);
  context.interactions.held = { userData: { pickup: { type: 'rollingPin' } } }; guide.update(context);
  context.pizza.rollProgress = 1; guide.update(context);
  context.pizza.sauceProgress = 1; guide.update(context);
  assert.ok(!modes.includes('training'));
  context.pizza.cheeseProgress = 1; guide.update(context);
  assert.equal(modes.at(-1), 'training');
});

test('refazer o tutorial com a loja já liberada não mexe na abertura', () => {
  const { guide, context, modes } = makeGatedHarness();
  guide.start(context, { gateStore: false });
  guide.finish({ skipped: true });
  assert.deepEqual(modes, []);
});

test('passos expõem grupo, teclas e contador para o novo painel', () => {
  const { guide, context, rendered } = makeGatedHarness();
  guide.start(context);
  const first = rendered.at(-1);
  assert.equal(first.group, 'BÁSICO');
  assert.deepEqual(first.keys, ['W', 'A', 'S', 'D']);
  assert.equal(first.stepNumber, 1);
});

test('marcador 3D indica pá, cortador, potes e computador conforme o passo', () => {
  const { guide, context } = makeGatedHarness();
  guide.start(context);
  assert.equal(guide.getTarget(context), 'prepBench');
  context.player.distanceTravelled = 1.4; guide.update(context);
  context.ui.pause.classList = classList(false); context.player.isLocked = false; guide.update(context);
  context.ui.pause.classList = classList(true); context.player.isLocked = true; guide.update(context);
  assert.equal(guide.getTarget(context), 'rollingPin');
  context.interactions.held = { userData: { pickup: { type: 'rollingPin' } } }; guide.update(context);
  assert.equal(guide.getTarget(context), 'dough');
  context.pizza.rollProgress = 1; guide.update(context);
  assert.equal(guide.getTarget(context), 'sauceBowl');
  context.interactions.held = { userData: { pickup: { type: 'sauceBowl' } } };
  assert.equal(guide.getTarget(context), 'dough');
});
