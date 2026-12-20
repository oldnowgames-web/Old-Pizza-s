import test from 'node:test';
import assert from 'node:assert/strict';
import { Crew } from '../js/crew.js';
import { OrderSystem } from '../js/orders.js';
import { EconomySystem } from '../js/economy.js';
import { ManagementSystem } from '../js/management.js';

const ui = { updateOrderPanel() {}, showToast() {}, showOrderResult() {} };
function game(pizza = {}) {
  const economy = new EconomySystem();
  economy.state.balanceCents = 500000;
  const management = new ManagementSystem(economy);
  const orders = new OrderSystem(ui);
  orders.addCompletionListener((o, r, s) => economy.recordCompletedOrder(o, r, s));
  const crew = new Crew({ management, orders, pizza: { isInOven: false, scene: 1, dough: { parent: 1 }, ...pizza }, customers: { waitingForOrder: () => 0, takeOrder: () => false } });
  const hire = (role, level = 1) => { const { person } = management.hireStaff(role); person.level = level; return person; };
  const order = () => { const o = orders.createOrder('c'); orders.activate(o); return o; };
  const run = (n = 1) => { for (let i = 0; i < n; i++) crew.update(.5); };
  return { economy, management, orders, crew, hire, order, run };
}

test('demitir pizzaiolo não passa a comanda na frente da pizza do jogador', () => {
  const g = game();
  g.hire('pizzaiolo', 3); g.order(); g.run(60);
  const mine = g.order(); g.crew.pizza.boundOrderId = mine.id;
  g.management.dismissStaff('pizzaiolo'); g.run();
  assert.equal(g.orders.currentOrder, mine);
});
test('contratar não reduz a chegada de clientes', () => {
  const g = game(); g.run(); assert.equal(g.crew.customers.spawnInterval, 17.5);
  g.hire('pizzaiolo'); g.run(); assert.ok(g.crew.customers.spawnInterval < 17.5);
});
function fakePizza() {
  const pizza = { isInOven: false, scene: 1, dough: { parent: 1 }, calls: [], sauce: 190, cheese: 185 };
  pizza.prepNeeds = (level) => ({ sauce: pizza.sauce, cheese: level > 1 ? pizza.cheese : 0, work: true });
  pizza.instantPrep = (level) => { pizza.calls.push(level); return true; };
  return pizza;
}
function prepGame(level) {
  const pizza = fakePizza();
  const g = game(pizza); g.crew.pizza = pizza; const cook = g.hire('pizzaiolo', level); g.order();
  return { ...g, pizza, cook };
}
test('pizzaiolo prepara a massa na hora, uma vez por massa', () => {
  const g = prepGame(2); g.run(10);
  assert.deepEqual(g.pizza.calls, [2]); assert.equal(g.cook.done, 1);
  g.pizza.dough = { parent: 1 }; g.run();
  assert.deepEqual(g.pizza.calls, [2, 2]);
});
test('sem queijo o nível 2 entrega só o molho; sem molho não faz', () => {
  const a = prepGame(2); a.management.state.inventory.cheese.quantityGrams = 0; a.run(5);
  assert.deepEqual(a.pizza.calls, [1]);
  const b = prepGame(1); b.management.state.inventory.sauce.quantityGrams = 0; b.run(5);
  assert.deepEqual(b.pizza.calls, []);
});
test('nível 3 exige forno maior e libera o próximo pizzaiolo', () => {
  const g = game(); g.economy.state.balanceCents = 1000000;
  const first = g.hire('pizzaiolo', 2); first.done = 99;
  assert.equal(g.management.upgradeStaff(first.id).ok, false);
  g.management.expandOven();
  assert.equal(g.management.upgradeStaff(first.id).ok, true);
  const second = g.hire('pizzaiolo', 2); second.done = 99;
  assert.equal(g.management.upgradeStaff(second.id).ok, false);
  g.management.expandOven();
  assert.equal(g.management.upgradeStaff(second.id).ok, true);
});
test('sem saldo a equipe para e volta quando recebe', () => {
  const g = game(); g.hire('attendant'); g.economy.state.balanceCents = 0;
  assert.equal(g.management.staff.billForShift().insufficient, true);
  assert.equal(g.management.staff.onStrike, true);
  assert.equal(g.management.staff.getBonuses().servicePatienceMultiplier, 1);
  g.economy.state.balanceCents = 10000; g.run();
  assert.equal(g.management.staff.onStrike, false);
  assert.equal(g.economy.state.balanceCents, 10000 - 6000);
});
test('demitir cobra a diária do dia', () => {
  const g = game(); g.hire('attendant'); const before = g.economy.state.balanceCents;
  g.management.dismissStaff('attendant');
  assert.equal(g.economy.state.balanceCents, before - 6000);
});
test('auxiliar nível 2 recompra pelo fornecedor rápido o que couber', () => {
  const g = game(); g.hire('assistant', 2);
  g.management.state.inventory.sauce.quantityGrams = 100; g.management.state.inventory.cheese.quantityGrams = 100; g.run(100);
  assert.equal(g.management.state.deliveries.length >= 2, true);
});
test('estoque continua válido após demitir o auxiliar', () => {
  const g = game(); g.hire('assistant'); const inv = g.management.inventory;
  g.management.state.inventory.sauce.quantityGrams = 4500; g.management.dismissStaff('assistant');
  assert.ok(inv.getCapacity('sauce') >= inv.getQuantity('sauce'));
});
test('pizza da equipe usa a qualidade do ingrediente', () => {
  const g = game(); g.management.state.inventory.sauce.qualityScore = 1.12; g.hire('pizzaiolo', 3);
  g.order(); g.run(60);
  assert.ok([...g.crew.jobs.values()][0].quality > 1);
});

test('pizzaiolos adicionais continuam salvos após expandir o forno e recarregar a administração', () => {
  const previousStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  try {
    const g = game();
    const first = g.hire('pizzaiolo');
    g.management.state.ovenSlots = 2;
    g.management.save();
    const second = g.hire('pizzaiolo');
    assert.ok(first && second);
    assert.equal(g.management.staff.getAll('pizzaiolo').length, 2);
    const reloaded = new (g.management.constructor)(g.economy);
    assert.equal(reloaded.staff.getAll('pizzaiolo').length, 2);
    assert.equal(reloaded.staff.getSnapshot().find((role) => role.id === 'pizzaiolo').max, 2);
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test('clientes e lotação crescem com o nível da equipe', () => {
  const g = game(); g.run();
  assert.equal(g.crew.customers.maxCustomers, 6);
  g.hire('pizzaiolo'); g.run();
  const helperInterval = g.crew.customers.spawnInterval;
  assert.equal(g.crew.customers.maxCustomers, 6);
  g.crew.staff.getAll('pizzaiolo')[0].level = 4; g.run();
  assert.ok(g.crew.customers.spawnInterval < helperInterval);
  assert.equal(g.crew.customers.maxCustomers, 8);
});

test('pedido especial vale mais e a equipe deixa para o jogador', async () => {
  const { OrderSystem } = await import('../js/orders.js');
  const orders = new OrderSystem({ updateOrderPanel() {} });
  const normal = orders.createOrder('a');
  const special = orders.createOrder('b', 1, { special: true });
  assert.ok(special.patienceMax < normal.patienceMax);
  const g = game();
  orders.activate(normal); orders.activate(special);
  g.crew.orders = orders; g.crew.pizza = {};
  assert.equal(g.crew.nextTicket(1), null);
  special.patience = 30;
  assert.equal(g.crew.nextTicket(1), special);
});

test('forno só amplia com a meta cumprida', async () => {
  const { ManagementSystem } = await import('../js/management.js');
  const { EconomySystem } = await import('../js/economy.js');
  const economy = new EconomySystem();
  economy.state.balanceCents = 1000000;
  const management = new ManagementSystem(economy, { getReputation: () => 70 });
  assert.equal(management.expandOven().ok, false);
  economy.state.lifetime.completedOrders = 25;
  assert.equal(management.expandOven().ok, true);
  assert.equal(management.expandOven().ok, false);
});
