import { createDefaultInventory, InventorySystem, INGREDIENTS } from './inventory.js';
import { SupplierSystem } from './suppliers.js';
import { UpgradeSystem } from './upgrades.js';
import { StaffSystem } from './staff.js';
import { FEATURES } from './features.js';

const STORAGE_KEY = 'pizzaMaster3D.management.v1';
const STORAGE_VERSION = 1;

export const DECORATIONS = Object.freeze([
  { id: 'plant', name: 'Vaso de folhagem', icon: '🪴', priceCents: 4500, description: 'Adiciona uma planta decorativa ao salão.' },
  { id: 'wallArt', name: 'Quadro artesanal', icon: '🖼️', priceCents: 3200, description: 'Quadro decorativo na parede do salão.' },
  { id: 'warmLamp', name: 'Luminária pendente', icon: '💡', priceCents: 5800, description: 'Iluminação quente adicional sobre o salão.' },
  { id: 'tableCloth', name: 'Toalha de mesa', icon: '🍽️', priceCents: 2600, description: 'Toalha xadrez em uma mesa de clientes.' },
  { id: 'menuBoard', name: 'Quadro de cardápio', icon: '📋', priceCents: 3900, description: 'Cardápio físico decorativo próximo ao atendimento.' },
]);

function defaults() {
  return {
    version: STORAGE_VERSION,
    inventory: createDefaultInventory(),
    deliveries: [],
    purchaseHistory: [],
    equipmentLevels: { oven: 0, fridge: 0, bench: 0 },
    equipmentCondition: { oven: 100, fridge: 100, bench: 100 },
    staff: [],
    salaryBilledDays: [],
    salaryDebtCents: 0,
    decorations: [],
    purchasedExpansions: [],
  };
}

function normalize(raw) {
  const base = defaults();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const levels = raw.equipmentLevels && typeof raw.equipmentLevels === 'object' ? raw.equipmentLevels : {};
  const condition = raw.equipmentCondition && typeof raw.equipmentCondition === 'object' ? raw.equipmentCondition : {};
  return {
    ...base,
    version: STORAGE_VERSION,
    inventory: raw.inventory && typeof raw.inventory === 'object' ? raw.inventory : base.inventory,
    deliveries: Array.isArray(raw.deliveries) ? raw.deliveries.filter((item) => item && typeof item === 'object').slice(-80) : [],
    purchaseHistory: Array.isArray(raw.purchaseHistory) ? raw.purchaseHistory.filter((item) => item && typeof item === 'object').slice(-120) : [],
    equipmentLevels: {
      oven: Math.max(0, Math.min(2, Math.round(Number(levels.oven) || 0))),
      fridge: Math.max(0, Math.min(2, Math.round(Number(levels.fridge) || 0))),
      bench: Math.max(0, Math.min(2, Math.round(Number(levels.bench) || 0))),
    },
    equipmentCondition: {
      oven: Math.max(0, Math.min(100, Number.isFinite(Number(condition.oven)) ? Number(condition.oven) : 100)),
      fridge: Math.max(0, Math.min(100, Number.isFinite(Number(condition.fridge)) ? Number(condition.fridge) : 100)),
      bench: Math.max(0, Math.min(100, Number.isFinite(Number(condition.bench)) ? Number(condition.bench) : 100)),
    },
    staff: Array.isArray(raw.staff) ? raw.staff.filter((item) => item && typeof item === 'object').slice(0, 6) : [],
    ovenSlots: [2, 4].includes(raw.ovenSlots) ? raw.ovenSlots : 1,
    salaryBilledDays: Array.isArray(raw.salaryBilledDays) ? raw.salaryBilledDays.map((day) => Math.max(1, Math.round(Number(day) || 1))).slice(-100) : [],
    salaryDebtCents: Math.max(0, Math.round(Number(raw.salaryDebtCents) || 0)),
    decorations: Array.isArray(raw.decorations) ? [...new Set(raw.decorations.filter((id) => DECORATIONS.some((item) => item.id === id)))] : [],
    purchasedExpansions: Array.isArray(raw.purchasedExpansions) ? raw.purchasedExpansions.filter((id) => typeof id === 'string').slice(-20) : [],
  };
}

// Forno: preço e meta de cada ampliação (pizzas vendidas desde o começo e reputação).
export const OVEN_STEPS = Object.freeze({
  1: { slots: 2, priceCents: 80000, sold: 25, score: 65 },
  2: { slots: 4, priceCents: 180000, sold: 100, score: 75 },
});

export class ManagementSystem {
  constructor(economy, { notify = () => {}, onDeliveryReady = () => {}, getReputation = null } = {}) {
    this.getReputation = getReputation;
    this.economy = economy;
    this.notify = notify;
    this.onDeliveryReady = onDeliveryReady;
    this.saveAccumulator = 0;
    this.state = this.load();
    this.upgrades = new UpgradeSystem(this.state, economy, { save: () => this.save(), notify });
    this.staff = new StaffSystem(this.state, economy, { save: () => this.save(), notify });
    this.inventory = new InventorySystem(this.state.inventory, {
      save: () => this.save(),
      notify,
      getCapacityBonus: () => this.upgrades.getCapacityBonus() + this.staff.getBonuses().storageCapacityBonus,
      onConsumed: (entry) => this.economy.recordIngredientConsumption(entry.ingredientId, entry.quantityGrams, entry.costCents, entry.qualityScore),
    });
    this.suppliers = new SupplierSystem(this.state, this.inventory, economy, {
      save: () => this.save(),
      notify,
      onDeliveryReady: (delivery) => this.onDeliveryReady(delivery),
    });
    this.save();
  }

  load() {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      return raw ? normalize(JSON.parse(raw)) : defaults();
    } catch (error) {
      console.warn('Administração: não foi possível carregar o salvamento; usando estoque e equipamentos iniciais.', error);
      return defaults();
    }
  }

  save() {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(this.state));
      return true;
    } catch (error) {
      console.warn('Administração: não foi possível salvar o estado da pizzaria.', error);
      return false;
    }
  }

  update(delta) {
    const changed = this.suppliers.update(delta);
    this.saveAccumulator += Math.max(0, Number(delta) || 0);
    if (this.saveAccumulator >= 5) {
      this.saveAccumulator = 0;
      this.inventory.flushSave(true);
      this.save();
    }
    return changed;
  }

  consumeIngredient(id, grams) {
    if (!INGREDIENTS[id]) return { ok: false, reason: 'invalid' };
    return this.inventory.consume(id, grams);
  }

  // Ingredientes das entregas que já chegaram (usados para montar as caixas na frente da pizzaria).
  getReadyIngredientIds() {
    const ids = [];
    for (const delivery of this.state.deliveries) {
      if (delivery.status !== 'READY') continue;
      for (const item of delivery.items || []) if (!ids.includes(item.ingredientId)) ids.push(item.ingredientId);
    }
    return ids;
  }

  receiveReadyDeliveries() {
    const result = this.suppliers.receiveReady();
    if (result.ok) {
      this.notify(result.message);
      this.save();
    } else this.notify(result.message);
    return result;
  }

  purchaseIngredients(supplierId, ingredientId, packs) {
    return this.suppliers.purchase(supplierId, ingredientId, packs);
  }

  purchaseOrder(supplierId, items) {
    return this.suppliers.purchaseOrder(supplierId, items);
  }

  purchaseUpgrade(id) { return this.upgrades.purchase(id); }
  repairEquipment(id) { return this.upgrades.repair(id); }
  hireStaff(role) { return this.staff.hire(role); }
  dismissStaff(role) { return this.staff.dismiss(role); }
  upgradeStaff(id) { return this.staff.upgrade(id); }
  get ovenSlots() { return Math.max(1, Math.floor(Number(this.state.ovenSlots) || 1)); }
  // Próxima ampliação do forno e quanto falta da meta (null = forno no máximo).
  getOvenGoal() {
    const step = OVEN_STEPS[this.ovenSlots];
    if (!step) return null;
    const done = this.economy.state.lifetime?.completedOrders || 0;
    // Sem reputação conectada (testes), não há meta a cumprir.
    const reputation = this.getReputation ? Math.floor(this.getReputation()) : null;
    const met = reputation === null || (done >= step.sold && reputation >= step.score);
    return { ...step, done: Math.min(done, step.sold), reputation, met };
  }

  expandOven() {
    const goal = this.getOvenGoal();
    if (!goal) return { ok: false, message: 'O forno já tem 4 vagas.' };
    if (!goal.met) return { ok: false, message: `Meta para ampliar: ${goal.done}/${goal.sold} pizzas vendidas e reputação ${goal.reputation}/${goal.score}.` };
    if (!this.economy.recordAssetPurchase('Ampliação do forno', goal.priceCents, 'Equipamento', 'equipment')) return { ok: false, message: 'Saldo insuficiente para ampliar o forno.' };
    this.state.ovenSlots = goal.slots;
    this.save();
    return { ok: true, message: `Forno ampliado para ${goal.slots} vagas.` };
  }

  purchaseDecoration(id, world = null) {
    if (!FEATURES.decorationShop) return { ok: false, message: 'A compra de decorações está desativada por enquanto.' };
    const item = DECORATIONS.find((entry) => entry.id === id);
    if (!item) return { ok: false, message: 'Personalização não encontrada.' };
    if (this.state.decorations.includes(id)) return { ok: false, message: 'Este item já foi adquirido.' };
    const payment = this.economy.recordAssetPurchase(`Personalização — ${item.name}`, item.priceCents, 'Decoração da pizzaria', 'decoration');
    if (!payment) return { ok: false, message: 'Saldo insuficiente para esta personalização.' };
    this.state.decorations.push(id);
    world?.applyDecoration?.(id);
    this.save();
    this.notify(`${item.name} comprado e instalado na pizzaria.`);
    return { ok: true };
  }

  applyToGame(pizza, orders, world = null) {
    this.upgrades.applyToGame(pizza, orders, this.staff.getBonuses());
    if (world) {
      world.applyManagementUpgrades?.(this.state.equipmentLevels);
      for (const id of this.state.decorations) world.applyDecoration?.(id);
      world.setDeliveryReady?.(this.getReadyIngredientIds());
    }
  }

  recordProduction() {
    this.upgrades.recordProduction();
  }

  billStaffBeforeClosing() {
    const shift = this.economy.state.shift;
    const hasActivity = shift.completedOrders > 0 || shift.operatingSeconds >= 10;
    if (!hasActivity) return { ok: false, totalCents: 0, message: 'Expediente sem atividade.' };
    return this.staff.billForShift();
  }

  getSnapshot(economy = null, reputation = null) {
    const deliveries = this.suppliers.getSnapshot();
    const inventory = this.inventory.getSnapshot(this.state.deliveries);
    const lowStock = inventory.filter((item) => item.lowStock);
    const stockTotal = inventory.reduce((sum, item) => sum + item.quantityGrams, 0);
    return {
      ovenSlots: this.ovenSlots,
      ovenGoal: this.getOvenGoal(),
      balanceCents: economy?.balanceCents ?? this.economy.state.balanceCents,
      dayNumber: economy?.dayNumber ?? this.economy.state.dayNumber,
      reputation: reputation?.score ?? null,
      inventory,
      stockTotalGrams: stockTotal,
      lowStock,
      suppliers: deliveries.suppliers,
      deliveries: deliveries.deliveries,
      purchaseHistory: deliveries.purchaseHistory,
      readyDeliveries: deliveries.readyCount,
      deliveriesInTransit: deliveries.transitCount,
      equipment: this.upgrades.getSnapshot(),
      staff: this.staff.getSnapshot(),
      staffBonuses: this.staff.getBonuses(),
      salaryDebtCents: this.state.salaryDebtCents,
      decorations: (FEATURES.decorationShop ? DECORATIONS : []).map((item) => ({ ...item, purchased: this.state.decorations.includes(item.id) })),
      expansions: [
        { id: 'kitchen', name: 'Ampliação da cozinha', description: 'Novas áreas de preparação e armazenamento.', status: 'planejada', priceCents: 180000 },
        { id: 'dining', name: 'Ampliação do salão', description: 'Mais espaço e novas mesas para clientes.', status: 'planejada', priceCents: 220000 },
        { id: 'outdoor', name: 'Ampliação do pátio', description: 'Área externa com novas mesas e decoração.', status: 'planejada', priceCents: 135000 },
      ],
      recentPurchases: [...this.state.purchaseHistory].slice(-8).reverse(),
      economy: economy || null,
    };
  }
}
