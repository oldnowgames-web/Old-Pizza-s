const INGREDIENT_DEFINITIONS = {
  sauce: { name: 'Molho de tomate', icon: '🍅', unit: 'g', initial: 1500, minimum: 500, capacity: 4000, gramsPerCell: .8, gramsPerUse: .8, packGrams: 500, standardPackCents: 450 },
  cheese: { name: 'Muçarela', icon: '🧀', unit: 'g', initial: 1500, minimum: 500, capacity: 4000, gramsPerCell: 1.4, gramsPerUse: 1.4, packGrams: 500, standardPackCents: 1100 },
  pepperoni: { name: 'Pepperoni', icon: '🍕', unit: 'g', initial: 750, minimum: 250, capacity: 2200, gramsPerCell: 0, gramsPerUse: 2.4, packGrams: 250, standardPackCents: 1350 },
  calabresa: { name: 'Calabresa', icon: '🥩', unit: 'g', initial: 750, minimum: 250, capacity: 2200, gramsPerCell: 0, gramsPerUse: 2.8, packGrams: 250, standardPackCents: 1050 },
  mushroom: { name: 'Cogumelos', icon: '🍄', unit: 'g', initial: 600, minimum: 200, capacity: 1800, gramsPerCell: 0, gramsPerUse: 2.2, packGrams: 250, standardPackCents: 800 },
  olive: { name: 'Azeitonas', icon: '🫒', unit: 'g', initial: 600, minimum: 200, capacity: 1800, gramsPerCell: 0, gramsPerUse: 1.2, packGrams: 250, standardPackCents: 620 },
  pepper: { name: 'Pimentão', icon: '🫑', unit: 'g', initial: 600, minimum: 200, capacity: 1800, gramsPerCell: 0, gramsPerUse: 1.6, packGrams: 250, standardPackCents: 520 },
  bacon: { name: 'Bacon', icon: '🥓', unit: 'g', initial: 750, minimum: 250, capacity: 2200, gramsPerCell: 0, gramsPerUse: 2.3, packGrams: 250, standardPackCents: 1450 },
};

const QUALITY_LABELS = [
  { min: 1.08, id: 'premium', label: 'Premium' },
  { min: .96, id: 'standard', label: 'Padrão' },
  { min: 0, id: 'economy', label: 'Econômico' },
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));
const safeNumber = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export const INGREDIENTS = Object.freeze(Object.fromEntries(
  Object.entries(INGREDIENT_DEFINITIONS).map(([id, value]) => [id, Object.freeze({ id, ...value })]),
));

export function createDefaultInventory() {
  return Object.fromEntries(Object.entries(INGREDIENT_DEFINITIONS).map(([id, item]) => [id, {
    quantityGrams: item.initial,
    minimumGrams: item.minimum,
    averageCostCentsPer100g: item.standardPackCents / (item.packGrams / 100),
    qualityScore: 1,
    batchesReceived: 1,
  }]));
}

export class InventorySystem {
  constructor(state, { save = () => {}, onConsumed = () => {}, notify = () => {}, getCapacityBonus = () => 0 } = {}) {
    this.state = state && typeof state === 'object' ? state : createDefaultInventory();
    this.saveCallback = save;
    this.onConsumed = onConsumed;
    this.notify = notify;
    this.getCapacityBonus = getCapacityBonus;
    this.lastEmptyNotice = new Map();
    this.dirty = false;
    this.normalize();
  }

  normalize() {
    const defaults = createDefaultInventory();
    for (const [id, fallback] of Object.entries(defaults)) {
      const current = this.state[id] && typeof this.state[id] === 'object' ? this.state[id] : {};
      this.state[id] = {
        quantityGrams: clamp(current.quantityGrams ?? fallback.quantityGrams, 0, 1_000_000),
        minimumGrams: clamp(current.minimumGrams ?? fallback.minimumGrams, 0, 1_000_000),
        averageCostCentsPer100g: clamp(current.averageCostCentsPer100g ?? fallback.averageCostCentsPer100g, 0, 100_000),
        qualityScore: clamp(current.qualityScore ?? 1, .75, 1.2),
        batchesReceived: Math.max(0, Math.round(safeNumber(current.batchesReceived, 1))),
        costRemainderCents: clamp(current.costRemainderCents ?? 0, 0, .999999),
      };
    }
  }

  getCapacity(id) {
    const item = INGREDIENTS[id];
    if (!item) return 0;
    const bonus = Math.max(0, safeNumber(this.getCapacityBonus(), 0));
    // Estoque que já existe continua válido mesmo se o bônus de capacidade acabar.
    return Math.max(item.capacity + bonus, this.getQuantity(id));
  }

  getReservedGrams(id, deliveries = []) {
    return deliveries.reduce((total, delivery) => {
      if (!['IN_TRANSIT', 'READY'].includes(delivery.status)) return total;
      return total + (delivery.items || []).reduce((sum, line) => sum + (line.ingredientId === id ? line.quantityGrams : 0), 0);
    }, 0);
  }

  getAvailableCapacity(id, deliveries = []) {
    return Math.max(0, this.getCapacity(id) - this.getQuantity(id) - this.getReservedGrams(id, deliveries));
  }

  getQuantity(id) {
    return Math.max(0, safeNumber(this.state[id]?.quantityGrams, 0));
  }

  getQuality(id) {
    return clamp(this.state[id]?.qualityScore ?? 1, .75, 1.2);
  }

  getQualityLabel(score) {
    return QUALITY_LABELS.find((entry) => score >= entry.min)?.label || 'Econômico';
  }

  canConsume(id, quantityGrams) {
    return Boolean(INGREDIENTS[id]) && this.getQuantity(id) + 1e-6 >= Math.max(0, quantityGrams);
  }

  consume(id, quantityGrams) {
    const definition = INGREDIENTS[id];
    const amount = Math.max(0, safeNumber(quantityGrams));
    if (!definition || amount <= 0) return { ok: false, reason: 'invalid' };
    const row = this.state[id];
    if (row.quantityGrams + 1e-6 < amount) {
      const now = Date.now();
      if (now - (this.lastEmptyNotice.get(id) || 0) > 3000) {
        this.notify(`${definition.name} esgotado ou insuficiente. Compre mais no terminal administrativo.`);
        this.lastEmptyNotice.set(id, now);
      }
      return { ok: false, reason: 'insufficient', ingredientId: id, availableGrams: row.quantityGrams };
    }
    const quality = row.qualityScore;
    const previousQuantity = row.quantityGrams;
    // Acumula frações de centavo entre microconsumos (ex.: pinceladas de molho),
    // evitando arredondar cada gesto para cima e inflar artificialmente o custo.
    const rawCostCents = amount * row.averageCostCentsPer100g / 100 + row.costRemainderCents;
    const costCents = Math.max(0, Math.floor(rawCostCents + 1e-9));
    row.costRemainderCents = Math.max(0, rawCostCents - costCents);
    row.quantityGrams = Math.max(0, row.quantityGrams - amount);
    if (previousQuantity >= 5 && row.quantityGrams < 5) {
      this.notify(`🚨 ${definition.name} acabou! Faça um pedido no computador (aba Fornecedores).`);
    } else if (previousQuantity > row.minimumGrams && row.quantityGrams <= row.minimumGrams) {
      this.notify(`Estoque baixo: ${definition.name} chegou ao nível mínimo de ${Math.round(row.minimumGrams)} g. Considere fazer uma reposição.`);
    }
    this.dirty = true;
    this.onConsumed({ ingredientId: id, quantityGrams: amount, costCents, qualityScore: quality });
    return { ok: true, ingredientId: id, quantityGrams: amount, costCents, qualityScore: quality };
  }

  addStock(id, quantityGrams, { qualityScore = 1, costCentsPer100g = null, deliveries = [] } = {}) {
    const definition = INGREDIENTS[id];
    const amount = Math.max(0, safeNumber(quantityGrams));
    if (!definition || amount <= 0) return { ok: false, reason: 'invalid' };
    const row = this.state[id];
    const capacity = this.getCapacity(id);
    const accepted = Math.min(amount, Math.max(0, capacity - row.quantityGrams));
    if (accepted <= 0) return { ok: false, reason: 'capacity' };
    const unitCost = Math.max(0, safeNumber(costCentsPer100g, row.averageCostCentsPer100g));
    const quality = clamp(qualityScore, .75, 1.2);
    const total = row.quantityGrams + accepted;
    if (total > 0) {
      row.averageCostCentsPer100g = ((row.quantityGrams * row.averageCostCentsPer100g) + (accepted * unitCost)) / total;
      row.qualityScore = ((row.quantityGrams * row.qualityScore) + (accepted * quality)) / total;
    }
    row.quantityGrams = total;
    row.batchesReceived += 1;
    this.dirty = true;
    return { ok: true, acceptedGrams: accepted, overflowGrams: amount - accepted, deliveries };
  }

  flushSave(force = false) {
    if (!this.dirty && !force) return true;
    this.dirty = false;
    return this.saveCallback();
  }

  getSnapshot(deliveries = []) {
    return Object.entries(INGREDIENTS).map(([id, definition]) => {
      const row = this.state[id];
      const quantityGrams = this.getQuantity(id);
      const capacityGrams = this.getCapacity(id);
      const reservedGrams = this.getReservedGrams(id, deliveries);
      const qualityScore = this.getQuality(id);
      const ratio = capacityGrams > 0 ? quantityGrams / capacityGrams : 0;
      return {
        ...definition,
        quantityGrams,
        capacityGrams,
        reservedGrams,
        availableCapacityGrams: Math.max(0, capacityGrams - quantityGrams - reservedGrams),
        minimumGrams: row.minimumGrams,
        averageCostCentsPer100g: Math.round(row.averageCostCentsPer100g),
        qualityScore,
        qualityLabel: this.getQualityLabel(qualityScore),
        lowStock: quantityGrams <= row.minimumGrams,
        empty: quantityGrams <= 0,
        ratio,
      };
    });
  }
}
