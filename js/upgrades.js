const CATALOG = {
  oven: {
    id: 'oven', name: 'Forno a lenha', icon: '🔥',
    levels: [
      { level: 0, name: 'Forno básico', priceCents: 0, description: 'Tempo de preparo padrão.' },
      { level: 1, name: 'Forno reforçado', priceCents: 42000, description: 'Reduz em 9% o tempo de assamento.' },
      { level: 2, name: 'Forno profissional', priceCents: 85000, description: 'Reduz em mais 9% o tempo de assamento.' },
    ],
    repairBaseCents: 14500,
  },
  fridge: {
    id: 'fridge', name: 'Geladeira e armazenamento', icon: '🧊',
    levels: [
      { level: 0, name: 'Capacidade básica', priceCents: 0, description: 'Capacidade normal de armazenamento.' },
      { level: 1, name: 'Capacidade intermediária', priceCents: 30000, description: 'Aumenta em 1.500 g a capacidade de cada ingrediente.' },
      { level: 2, name: 'Capacidade avançada', priceCents: 68000, description: 'Aumenta em mais 2.000 g a capacidade de cada ingrediente.' },
    ],
    repairBaseCents: 8500,
  },
  bench: {
    id: 'bench', name: 'Bancada de preparo', icon: '🧑‍🍳',
    levels: [
      { level: 0, name: 'Bancada básica', priceCents: 0, description: 'Espaço de preparo padrão.' },
    ],
    repairBaseCents: 11000,
  },
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));

export class UpgradeSystem {
  constructor(state, economy, { save = () => {}, notify = () => {} } = {}) {
    this.state = state;
    this.economy = economy;
    this.save = save;
    this.notify = notify;
    this.normalize();
  }

  normalize() {
    if (!this.state.equipmentLevels || typeof this.state.equipmentLevels !== 'object') this.state.equipmentLevels = {};
    if (!this.state.equipmentCondition || typeof this.state.equipmentCondition !== 'object') this.state.equipmentCondition = {};
    for (const id of Object.keys(CATALOG)) {
      this.state.equipmentLevels[id] = clamp(Math.round(this.state.equipmentLevels[id] || 0), 0, CATALOG[id].levels.length - 1);
      this.state.equipmentCondition[id] = clamp(this.state.equipmentCondition[id] ?? 100, 0, 100);
    }
  }

  getLevel(id) { return this.state.equipmentLevels[id] || 0; }
  getCondition(id) { return this.state.equipmentCondition[id] ?? 100; }

  purchase(id) {
    const item = CATALOG[id];
    if (!item) return { ok: false, message: 'Equipamento inválido.' };
    const current = this.getLevel(id);
    if (current >= item.levels.length - 1) return { ok: false, message: `${item.name} já está no nível máximo.` };
    const next = item.levels[current + 1];
    const payment = this.economy.recordAssetPurchase(`Melhoria — ${next.name}`, next.priceCents, item.name, 'equipmentUpgrade');
    if (!payment) return { ok: false, message: `Saldo insuficiente para ${next.name}.` };
    this.state.equipmentLevels[id] = next.level;
    this.save();
    this.notify(`${next.name} adquirido. Os benefícios foram aplicados.`);
    return { ok: true, level: next.level };
  }

  repair(id) {
    const item = CATALOG[id];
    if (!item) return { ok: false, message: 'Equipamento inválido.' };
    const condition = this.getCondition(id);
    if (condition >= 99.5) return { ok: false, message: `${item.name} não precisa de manutenção.` };
    const price = Math.max(2500, Math.round(item.repairBaseCents * (100 - condition) / 100));
    if (!this.economy.canAfford(price)) return { ok: false, message: `Saldo insuficiente para a manutenção de ${item.name}.` };
    const payment = this.economy.recordExpense(`Manutenção — ${item.name}`, price, 'equipmentMaintenance', `Condição restaurada de ${Math.round(condition)}% para 100%.`);
    if (!payment) return { ok: false, message: 'Não foi possível registrar a manutenção.' };
    this.state.equipmentCondition[id] = 100;
    this.save();
    this.notify(`${item.name}: manutenção concluída.`);
    return { ok: true, priceCents: price };
  }

  recordProduction() {
    this.state.equipmentCondition.oven = clamp(this.getCondition('oven') - .22, 0, 100);
    this.state.equipmentCondition.bench = clamp(this.getCondition('bench') - .10, 0, 100);
    this.state.equipmentCondition.fridge = clamp(this.getCondition('fridge') - .015, 0, 100);
    this.save();
  }

  getCapacityBonus() {
    return this.getLevel('fridge') === 1 ? 1500 : this.getLevel('fridge') === 2 ? 3500 : 0;
  }

  applyToGame(pizza, orders, staffBonuses = {}) {
    if (pizza) {
      const ovenUpgrade = this.getLevel('oven');
      const ovenDamage = this.getCondition('oven') < 35 ? 1.15 : this.getCondition('oven') < 60 ? 1.07 : 1;
      const staffFactor = staffBonuses.prepMultiplier || 1;
      pizza.bakeDuration = 27 * (1 - ovenUpgrade * .09) * ovenDamage;
      pizza.rollTravelRequired = 1.28 * (1 - this.getLevel('bench') * .06) * staffFactor;
    }
    if (orders) orders.servicePatienceMultiplier = staffBonuses.servicePatienceMultiplier || 1;
  }

  getSnapshot() {
    return Object.values(CATALOG).map((item) => {
      const level = this.getLevel(item.id);
      const next = item.levels[Math.min(level + 1, item.levels.length - 1)];
      const condition = this.getCondition(item.id);
      const repairCents = condition >= 99.5 ? 0 : Math.max(2500, Math.round(item.repairBaseCents * (100 - condition) / 100));
      return { ...item, level, current: item.levels[level], next: level < item.levels.length - 1 ? next : null, condition, repairCents, maxed: level >= item.levels.length - 1 };
    });
  }
}

export { CATALOG as UPGRADE_CATALOG };
