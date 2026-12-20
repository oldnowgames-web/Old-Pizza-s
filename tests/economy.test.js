import test from 'node:test';
import assert from 'node:assert/strict';
import { EconomySystem } from '../js/economy.js';
import { ReputationSystem } from '../js/reputation.js';
import { OrderSystem } from '../js/orders.js';

function installStorage() {
  const values = new Map();
  globalThis.localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  return values;
}

function perfectSnapshot(toppings = ['pepperoni']) {
  return {
    sauceCoverage: 1,
    cheeseCoverage: 1,
    toppingCoverage: 1,
    toppings,
    toppingCounts: Object.fromEntries(toppings.map((id) => [id, 10])),
    bakeState: 'ready',
    sliceCount: 8,
    packedSlices: 8,
  };
}

test('saldo inicial é R$ 500,00 e persiste entre instâncias', () => {
  installStorage();
  const first = new EconomySystem();
  assert.equal(first.getSnapshot().balanceCents, 50000);
  first.state.balanceCents = 48750;
  first.save();
  const second = new EconomySystem();
  assert.equal(second.getSnapshot().balanceCents, 48750);
});

test('entrega válida registra venda, gorjeta e custo real uma única vez', () => {
  installStorage();
  const economy = new EconomySystem();
  economy.random = () => 0;
  const order = {
    id: 'test-pm-order-1', number: '001', priceCents: 3200,
    recipe: { name: 'Pizza de Pepperoni' }, paymentState: 'UNPAID',
    patience: 200, patienceMax: 210,
  };
  const result = { stars: 5, total: 1 };
  const snapshot = perfectSnapshot(['pepperoni']);
  const payment = economy.recordCompletedOrder(order, result, snapshot);
  assert.ok(payment);
  assert.equal(payment.saleCents, 3200);
  assert.ok(payment.tipCents > 0);
  assert.ok(payment.ingredientCostCents > 0);
  assert.equal(order.paymentState, 'PAID');
  assert.equal(economy.recordCompletedOrder(order, result, snapshot), null);
  assert.equal(economy.getSnapshot().salesHistory.length, 1);
  const reloaded = new EconomySystem();
  const replay = { ...order, paymentState: 'UNPAID' };
  assert.equal(reloaded.recordCompletedOrder(replay, result, snapshot), null, 'o bloqueio de duplicidade deve sobreviver ao reload');
});

test('gorjeta não é garantida e custos aumentam com coberturas extras', () => {
  installStorage();
  const economy = new EconomySystem();
  const light = economy.calculateIngredientCost({ sauceCoverage: .5, cheeseCoverage: .5, toppingCounts: { pepperoni: 2 } });
  const heavy = economy.calculateIngredientCost({ sauceCoverage: 1, cheeseCoverage: 1, toppingCounts: { pepperoni: 12, bacon: 8 } });
  assert.ok(heavy > light);
  economy.random = () => 1;
  const noTip = economy.calculateTip({ patience: 210, patienceMax: 210 }, { stars: 5, total: 1 }, 3200);
  assert.equal(noTip, 0);
});

test('fechamento cobra energia e manutenção uma vez e preserva o saldo', () => {
  installStorage();
  const economy = new EconomySystem();
  economy.state.shift.operatingSeconds = 90;
  economy.state.shift.ovenSeconds = 120;
  const report = economy.closeShift({ score: 72 });
  assert.ok(report);
  assert.equal(report.operatingExpensesCents, 2050 + Math.round((120 / 60) * (55 + 22)));
  assert.equal(economy.getSnapshot().dayNumber, 2);
  const balance = economy.getSnapshot().balanceCents;
  assert.equal(economy.closeShift({ score: 72 }), null, 'não deve fechar/ cobrar de novo um expediente vazio');
  assert.equal(economy.getSnapshot().balanceCents, balance);
});

test('pedido entregue só aciona finanças quando a caixa pertence ao pedido ativo', () => {
  installStorage();
  const economy = new EconomySystem();
  economy.random = () => 1;
  const ui = { showToast() {}, updateOrderPanel() {}, showOrderResult() {} };
  const orders = new OrderSystem(ui);
  const order = orders.createOrder('customer-test');
  orders.activate(order);
  orders.addCompletionListener((completedOrder, result, snapshot) => economy.recordCompletedOrder(completedOrder, result, snapshot));
  const before = economy.getSnapshot().balanceCents;
  assert.equal(orders.completeCurrent(perfectSnapshot(order.recipe.toppings), 'pedido-incorreto'), null);
  assert.equal(economy.getSnapshot().balanceCents, before);
  const result = orders.completeCurrent(perfectSnapshot(order.recipe.toppings), order.id);
  assert.ok(result?.financial);
  assert.equal(economy.getSnapshot().salesHistory.length, 1);
  assert.equal(orders.completeCurrent(perfectSnapshot(order.recipe.toppings), order.id), null);
});

test('reputação muda gradualmente e é persistida', () => {
  installStorage();
  const reputation = new ReputationSystem();
  const initial = reputation.getSnapshot().score;
  const updated = reputation.recordReview({ id: 'review-1', number: '001' }, { total: 1, stars: 5 });
  assert.ok(updated.score > initial);
  assert.ok(updated.score - initial < 3);
  const loaded = new ReputationSystem();
  assert.equal(loaded.getSnapshot().reviews, 1);
  assert.equal(loaded.getSnapshot().score, updated.score);
});

test('dados corrompidos retornam aos valores padrão sem interromper o jogo', () => {
  const storage = installStorage();
  storage.set('pizzaMaster3D.economy.v1', '{inválido');
  storage.set('pizzaMaster3D.reputation.v1', '{inválido');
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(new EconomySystem().getSnapshot().balanceCents, 50000);
    assert.equal(new ReputationSystem().getSnapshot().score, 62);
  } finally {
    console.warn = originalWarn;
  }
});
