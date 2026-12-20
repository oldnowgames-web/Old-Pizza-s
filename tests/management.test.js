import { FEATURES } from '../js/features.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EconomySystem } from '../js/economy.js';
import { ManagementSystem } from '../js/management.js';
import { INGREDIENTS } from '../js/inventory.js';

function installStorage() {
  const values = new Map();
  globalThis.localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  return values;
}

function createGame() {
  installStorage();
  const economy = new EconomySystem();
  const notices = [];
  const management = new ManagementSystem(economy, { notify: (message) => notices.push(message) });
  return { economy, management, notices };
}

test('estoque inicial contém apenas os oito ingredientes existentes e não permite saldo negativo', () => {
  const { management } = createGame();
  const snapshot = management.getSnapshot();
  assert.deepEqual(snapshot.inventory.map((item) => item.id).sort(), Object.keys(INGREDIENTS).sort());
  const before = management.inventory.getQuantity('sauce');
  const fail = management.consumeIngredient('sauce', before + 1);
  assert.equal(fail.ok, false);
  assert.equal(management.inventory.getQuantity('sauce'), before);
  const success = management.consumeIngredient('sauce', 125);
  assert.equal(success.ok, true);
  assert.equal(management.inventory.getQuantity('sauce'), before - 125);
});

test('consumo reconhece custo de ingredientes sem debitar o dinheiro uma segunda vez', () => {
  const { economy, management } = createGame();
  const openingBalance = economy.state.balanceCents;
  const consumed = management.consumeIngredient('sauce', 100);
  assert.equal(consumed.ok, true);
  assert.equal(economy.state.balanceCents, openingBalance);
  assert.ok(economy.state.shift.ingredientCostsCents > 0);

  economy.random = () => 1;
  const order = {
    id: 'pm-v010-stock-cogs', number: '010', priceCents: 3200,
    recipe: { name: 'Pizza de Pepperoni' }, paymentState: 'UNPAID',
    patience: 100, patienceMax: 100,
  };
  const payment = economy.recordCompletedOrder(order, { stars: 5, total: 1 }, {
    inventoryTracked: true,
    inventoryIngredientCostCents: consumed.costCents,
    ingredientQuality: consumed.qualityScore,
    sauceCoverage: 1, cheeseCoverage: 1, toppingCounts: { pepperoni: 10 },
  });
  assert.ok(payment);
  assert.equal(economy.state.balanceCents, openingBalance + payment.saleCents - 245);
  assert.equal(economy.state.shift.ingredientCostsCents, consumed.costCents + 245);
});

test('compra desconta caixa uma vez, reserva capacidade e só entra no estoque após receber', () => {
  const { economy, management } = createGame();
  const beforeBalance = economy.state.balanceCents;
  const beforeStock = management.inventory.getQuantity('sauce');
  const purchase = management.purchaseIngredients('express', 'sauce', 5);
  assert.equal(purchase.ok, true);
  assert.equal(economy.state.balanceCents, beforeBalance - purchase.delivery.items[0].paidCents);
  assert.equal(economy.state.shift.assetPurchasesCents, purchase.delivery.items[0].paidCents);
  assert.equal(economy.state.shift.operatingExpensesCents, 0);
  assert.equal(management.inventory.getQuantity('sauce'), beforeStock, 'mercadoria em trânsito não aparece no estoque disponível');
  assert.equal(management.purchaseIngredients('express', 'sauce', 1).ok, false, 'espaço reservado não pode ser vendido novamente');

  purchase.delivery.remainingSeconds = .01;
  management.update(.1);
  assert.equal(purchase.delivery.status, 'READY');
  const received = management.receiveReadyDeliveries();
  assert.equal(received.ok, true);
  assert.equal(management.inventory.getQuantity('sauce'), beforeStock + 2500);
  assert.equal(purchase.delivery.status, 'RECEIVED');
});

test('fornecedor econômico respeita compra mínima e pedidos sem saldo são recusados', () => {
  const { economy, management } = createGame();
  assert.equal(management.purchaseIngredients('economy', 'cheese', 1).ok, false);
  economy.state.balanceCents = 100;
  const result = management.purchaseIngredients('express', 'cheese', 1);
  assert.equal(result.ok, false);
  assert.equal(economy.state.balanceCents, 100);
  assert.equal(management.state.deliveries.length, 0);
});

test('qualidade premium melhora o lote recebido e sua qualidade é salva', () => {
  const { management } = createGame();
  const purchase = management.purchaseIngredients('premium', 'bacon', 1);
  assert.equal(purchase.ok, true);
  purchase.delivery.remainingSeconds = 0;
  management.update(.1);
  assert.equal(management.receiveReadyDeliveries().ok, true);
  assert.ok(management.inventory.getQuality('bacon') > 1);
  management.save();
  const loaded = new ManagementSystem(management.economy);
  assert.equal(loaded.inventory.getQuantity('bacon'), management.inventory.getQuantity('bacon'));
  assert.ok(loaded.inventory.getQuality('bacon') > 1);
});

test('melhoria e manutenção alteram o equipamento e são cobradas pela economia', () => {
  const { economy, management } = createGame();
  const upgraded = management.purchaseUpgrade('oven');
  assert.equal(upgraded.ok, true);
  assert.equal(management.upgrades.getLevel('oven'), 1);
  assert.equal(economy.state.shift.assetPurchasesCents, 42000);
  for (let i = 0; i < 100; i++) management.recordProduction();
  assert.ok(management.upgrades.getCondition('oven') < 100);
  const repaired = management.repairEquipment('oven');
  assert.equal(repaired.ok, true);
  assert.equal(management.upgrades.getCondition('oven'), 100);
  assert.ok(economy.state.shift.operatingExpensesCents >= repaired.priceCents);
});

test('funcionários dão bônus, salário é lançado uma vez e demissão remove o bônus', () => {
  const { economy, management } = createGame();
  const hired = management.hireStaff('attendant');
  assert.equal(hired.ok, true);
  assert.equal(management.staff.getBonuses().servicePatienceMultiplier, .85);
  assert.equal(management.hireStaff('attendant').ok, false);
  economy.state.shift.operatingSeconds = 25;
  const payroll = management.billStaffBeforeClosing();
  assert.equal(payroll.ok, true);
  assert.equal(payroll.totalCents, 6000);
  const expenses = economy.state.shift.operatingExpensesCents;
  assert.equal(management.billStaffBeforeClosing().alreadyBilled, true);
  assert.equal(economy.state.shift.operatingExpensesCents, expenses);
  assert.equal(management.dismissStaff('attendant').ok, true);
  assert.equal(management.staff.getBonuses().servicePatienceMultiplier, 1);
});

test('loja de decorações desativada não cobra nem instala, e preserva compras antigas', () => {
  const { economy, management } = createGame();
  const applied = [];
  const world = { applyDecoration(id) { applied.push(id); }, applyManagementUpgrades() {}, setDeliveryReady() {} };
  const before = economy.state.balanceCents;
  assert.equal(management.purchaseDecoration('plant', world).ok, false);
  assert.equal(economy.state.balanceCents, before);
  assert.deepEqual(management.state.decorations, []);
  assert.equal(management.getSnapshot().decorations.length, 0);
  // Save antigo com item comprado: continua salvo e instalado.
  management.state.decorations.push('plant');
  management.save();
  const loaded = new ManagementSystem(economy);
  assert.deepEqual(loaded.state.decorations, ['plant']);
  loaded.applyToGame(null, null, world);
  assert.deepEqual(applied, ['plant']);
});

test('com a loja reativada, personalizações são cobradas, aplicadas e persistem', (t) => {
  FEATURES.decorationShop = true;
  t.after(() => { FEATURES.decorationShop = false; });
  const { economy, management } = createGame();
  let applied = null;
  const world = { applyDecoration(id) { applied = id; } };
  const before = economy.state.balanceCents;
  assert.equal(management.purchaseDecoration('plant', world).ok, true);
  assert.equal(applied, 'plant');
  assert.equal(economy.state.balanceCents, before - 4500);
  assert.equal(management.purchaseDecoration('plant', world).ok, false);
  assert.ok(management.getSnapshot().expansions.length >= 3);
  const loaded = new ManagementSystem(economy);
  assert.ok(loaded.state.decorations.includes('plant'));
});

test('save da versão 0.9 é preservado e o novo sistema recebe estoque inicial separado', () => {
  const storage = installStorage();
  storage.set('pizzaMaster3D.economy.v1', JSON.stringify({ balanceCents: 31415, dayNumber: 4, lifetime: {}, shift: {} }));
  storage.set('pizzaMaster3D.reputation.v1', JSON.stringify({ score: 81, reviews: 9 }));
  const economy = new EconomySystem();
  assert.equal(economy.state.balanceCents, 31415);
  const management = new ManagementSystem(economy);
  assert.equal(management.inventory.getQuantity('sauce'), INGREDIENTS.sauce.initial);
  assert.equal(storage.has('pizzaMaster3D.economy.v1'), true);
  assert.equal(storage.has('pizzaMaster3D.reputation.v1'), true);
  assert.equal(storage.has('pizzaMaster3D.management.v1'), true);
});

test('save de administração corrompido recupera os valores padrão sem interromper o jogo', () => {
  const storage = installStorage();
  storage.set('pizzaMaster3D.management.v1', '{invalido');
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const economy = new EconomySystem();
    const management = new ManagementSystem(economy);
    assert.equal(management.inventory.getQuantity('cheese'), INGREDIENTS.cheese.initial);
  } finally {
    console.warn = originalWarn;
  }
});

test('um pedido de fornecedor aceita vários ingredientes e entrega todos juntos', () => {
  const { economy, management } = createGame();
  const beforeBalance = economy.state.balanceCents;
  const order = management.purchaseOrder('express', [
    { ingredientId: 'sauce', packs: 1 },
    { ingredientId: 'cheese', packs: 2 },
    { ingredientId: 'bacon', packs: 1 },
  ]);
  assert.equal(order.ok, true);
  assert.equal(order.delivery.items.length, 3);
  assert.equal(economy.state.balanceCents, beforeBalance - order.totalCents);
  assert.equal(economy.state.shift.operatingExpensesCents, 0);
  for (const id of ['sauce', 'cheese', 'bacon']) {
    assert.equal(management.inventory.getQuantity(id), INGREDIENTS[id].initial, 'nenhum item entra antes do recebimento');
  }
  order.delivery.remainingSeconds = 0;
  management.update(.1);
  assert.equal(management.receiveReadyDeliveries().ok, true);
  assert.equal(management.inventory.getQuantity('sauce'), INGREDIENTS.sauce.initial + INGREDIENTS.sauce.packGrams);
  assert.equal(management.inventory.getQuantity('cheese'), INGREDIENTS.cheese.initial + INGREDIENTS.cheese.packGrams * 2);
  assert.equal(management.inventory.getQuantity('bacon'), INGREDIENTS.bacon.initial + INGREDIENTS.bacon.packGrams);
});

test('recebimento pré-valida capacidade e não adiciona parte da entrega', () => {
  const { management } = createGame();
  const order = management.purchaseOrder('express', [
    { ingredientId: 'sauce', packs: 1 },
    { ingredientId: 'cheese', packs: 1 },
  ]);
  assert.equal(order.ok, true);
  order.delivery.status = 'READY';
  // Simula uma alteração externa/capacidade reduzida durante o transporte.
  management.state.equipmentLevels.fridge = 0;
  management.state.staff = [];
  management.inventory.getCapacity = (id) => id === 'sauce' ? 1500 : INGREDIENTS[id].capacity;
  const sauceBefore = management.inventory.getQuantity('sauce');
  const cheeseBefore = management.inventory.getQuantity('cheese');
  const receipt = management.receiveReadyDeliveries();
  assert.equal(receipt.ok, false);
  assert.equal(management.inventory.getQuantity('sauce'), sauceBefore);
  assert.equal(management.inventory.getQuantity('cheese'), cheeseBefore);
  assert.equal(order.delivery.status, 'READY');
});


test('alerta de estoque baixo é emitido ao cruzar o nível mínimo', () => {
  const { management, notices } = createGame();
  const initial = management.inventory.getQuantity('sauce');
  const minimum = management.inventory.state.sauce.minimumGrams;
  assert.ok(initial > minimum);
  management.consumeIngredient('sauce', initial - minimum + 1);
  assert.ok(notices.some((message) => message.includes('Estoque baixo: Molho de tomate')));
  const count = notices.length;
  management.consumeIngredient('sauce', 1);
  assert.equal(notices.length, count, 'o aviso de nível mínimo não deve repetir em cada pincelada');
});

test('contratação é recusada quando o caixa não cobre o salário do expediente', () => {
  const { economy, management } = createGame();
  economy.state.balanceCents = 100;
  const hire = management.hireStaff('attendant');
  assert.equal(hire.ok, false);
  assert.equal(management.staff.getSnapshot().some((role) => role.hired), false);
  assert.equal(economy.state.balanceCents, 100);
});
