import { dayPlan } from './daySummary.js';
const STORAGE_KEY = 'pizzaMaster3D.economy.v1';
const STORAGE_VERSION = 1;
const MAX_TRANSACTIONS = 600;
const MAX_SALES_HISTORY = 300;
const MAX_REPORTS = 60;

const TOPPING_COSTS_CENTS = {
  pepperoni: 72,
  calabresa: 64,
  mushroom: 48,
  olive: 34,
  pepper: 38,
  bacon: 78,
};

const INGREDIENT_BASE_COSTS_CENTS = {
  dough: 245,
  sauce: 145,
  cheese: 355,
};

function createShift() {
  return {
    salesCents: 0,
    tipsCents: 0,
    ingredientCostsCents: 0,
    operatingExpensesCents: 0,
    assetPurchasesCents: 0,
    completedOrders: 0,
    ratingTotal: 0,
    ratingCount: 0,
    ovenSeconds: 0,
    operatingSeconds: 0,
    recipeCounts: {},
    wastedPizzas: 0,
    wastedCents: 0,
  };
}

function createDefaultState() {
  return {
    version: STORAGE_VERSION,
    balanceCents: 50000,
    dayNumber: 1,
    lifetime: {
      salesCents: 0,
      tipsCents: 0,
      ingredientCostsCents: 0,
      operatingExpensesCents: 0,
      assetPurchasesCents: 0,
      completedOrders: 0,
      ratingTotal: 0,
      ratingCount: 0,
      recipeCounts: {},
    },
    shift: createShift(),
    transactions: [],
    salesHistory: [],
    reports: [],
    processedOrderIds: [],
  };
}

function safeInteger(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.round(number)) : fallback;
}

function normalizeCountMap(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result = {};
  for (const [key, count] of Object.entries(value)) {
    const parsed = safeInteger(count, 0);
    if (parsed > 0) result[String(key).slice(0, 80)] = parsed;
  }
  return result;
}

function normalizeState(raw) {
  const defaults = createDefaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const lifetime = raw.lifetime && typeof raw.lifetime === 'object' ? raw.lifetime : {};
  const shift = raw.shift && typeof raw.shift === 'object' ? raw.shift : {};
  return {
    version: STORAGE_VERSION,
    balanceCents: Number.isFinite(Number(raw.balanceCents)) ? Math.round(Number(raw.balanceCents)) : defaults.balanceCents,
    dayNumber: Math.max(1, safeInteger(raw.dayNumber, 1)),
    lifetime: {
      salesCents: safeInteger(lifetime.salesCents),
      tipsCents: safeInteger(lifetime.tipsCents),
      ingredientCostsCents: safeInteger(lifetime.ingredientCostsCents),
      operatingExpensesCents: safeInteger(lifetime.operatingExpensesCents),
      assetPurchasesCents: safeInteger(lifetime.assetPurchasesCents),
      completedOrders: safeInteger(lifetime.completedOrders),
      ratingTotal: Math.max(0, Number(lifetime.ratingTotal) || 0),
      ratingCount: safeInteger(lifetime.ratingCount),
      recipeCounts: normalizeCountMap(lifetime.recipeCounts),
    },
    shift: {
      ...createShift(),
      salesCents: safeInteger(shift.salesCents),
      tipsCents: safeInteger(shift.tipsCents),
      ingredientCostsCents: safeInteger(shift.ingredientCostsCents),
      operatingExpensesCents: safeInteger(shift.operatingExpensesCents),
      assetPurchasesCents: safeInteger(shift.assetPurchasesCents),
      completedOrders: safeInteger(shift.completedOrders),
      ratingTotal: Math.max(0, Number(shift.ratingTotal) || 0),
      ratingCount: safeInteger(shift.ratingCount),
      ovenSeconds: Math.max(0, Number(shift.ovenSeconds) || 0),
      operatingSeconds: Math.max(0, Number(shift.operatingSeconds) || 0),
      recipeCounts: normalizeCountMap(shift.recipeCounts),
      wastedPizzas: safeInteger(shift.wastedPizzas),
      wastedCents: safeInteger(shift.wastedCents),
    },
    transactions: Array.isArray(raw.transactions) ? raw.transactions.filter(isValidRecord).slice(-MAX_TRANSACTIONS) : [],
    salesHistory: Array.isArray(raw.salesHistory) ? raw.salesHistory.filter(isValidRecord).slice(-MAX_SALES_HISTORY) : [],
    reports: Array.isArray(raw.reports) ? raw.reports.filter(isValidRecord).slice(-MAX_REPORTS) : [],
    processedOrderIds: Array.isArray(raw.processedOrderIds)
      ? raw.processedOrderIds.filter((id) => typeof id === 'string').slice(-1000)
      : [],
  };
}

function isValidRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

function money(cents) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(cents) || 0) / 100);
}

function createId(prefix, sequence) {
  const unique = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${sequence.toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  return `${prefix}-${unique}`;
}

export class EconomySystem {
  constructor() {
    this.transactionSequence = 0;
    this.saveAccumulator = 0;
    this.random = Math.random;
    this.state = this.load();
  }

  load() {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return createDefaultState();
      return normalizeState(parsed);
    } catch (error) {
      console.warn('Economia: não foi possível carregar o salvamento; usando valores padrão.', error);
      return createDefaultState();
    }
  }

  save() {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(this.state));
      return true;
    } catch (error) {
      console.warn('Economia: não foi possível salvar os dados financeiros.', error);
      return false;
    }
  }

  update(delta, pizzaPreparation = null) {
    const dt = Math.max(0, Math.min(Number(delta) || 0, .1));
    if (!dt) return;
    this.state.shift.operatingSeconds += dt;
    if (pizzaPreparation?.isInOven && pizzaPreparation.bakeState === 'baking') {
      this.state.shift.ovenSeconds += dt;
    }
    this.saveAccumulator += dt;
    if (this.saveAccumulator >= 5) {
      this.saveAccumulator = 0;
      this.save();
    }
  }

  calculateIngredientCost(snapshot = {}) {
    const sauce = clamp01(snapshot.sauceCoverage);
    const cheese = clamp01(snapshot.cheeseCoverage);
    const counts = snapshot.toppingCounts && typeof snapshot.toppingCounts === 'object'
      ? snapshot.toppingCounts
      : {};
    let total = INGREDIENT_BASE_COSTS_CENTS.dough
      + Math.round(INGREDIENT_BASE_COSTS_CENTS.sauce * sauce)
      + Math.round(INGREDIENT_BASE_COSTS_CENTS.cheese * cheese);
    for (const [id, unitCost] of Object.entries(TOPPING_COSTS_CENTS)) {
      total += Math.min(80, safeInteger(counts[id])) * unitCost;
    }
    return total;
  }

  calculateTip(order, result, priceCents) {
    if (!result || result.stars < 4) return 0;
    // Pedido especial bem feito sempre paga gorjeta alta.
    if (order?.special) return Math.round(priceCents * .35);
    const score = clamp01(result.total);
    const patienceRatio = order?.patienceMax > 0
      ? clamp01(order.patience / order.patienceMax)
      : 0;
    const chance = Math.max(.08, Math.min(.75, .12 + (score - .78) * 1.2 + patienceRatio * .10));
    if (this.random() > chance) return 0;
    const rate = .035 + score * .08;
    const variance = .8 + this.random() * .4;
    return Math.max(100, Math.round(priceCents * rate * variance));
  }

  pushTransaction(type, label, amountCents, orderId = null, details = '') {
    this.transactionSequence += 1;
    const transaction = {
      id: createId('TX', this.transactionSequence),
      type,
      label,
      amountCents: Math.round(amountCents),
      orderId,
      details,
      dayNumber: this.state.dayNumber,
      timestamp: Date.now(),
    };
    this.state.transactions.push(transaction);
    if (this.state.transactions.length > MAX_TRANSACTIONS) {
      this.state.transactions.splice(0, this.state.transactions.length - MAX_TRANSACTIONS);
    }
    return transaction;
  }

  canAfford(amountCents) {
    const amount = Math.max(0, safeInteger(amountCents));
    return this.state.balanceCents >= amount;
  }

  recordAssetPurchase(label, amountCents, details = '', type = 'purchase') {
    const amount = Math.max(0, safeInteger(amountCents));
    if (!amount || !this.canAfford(amount)) return null;
    this.state.balanceCents -= amount;
    this.state.shift.assetPurchasesCents += amount;
    this.state.lifetime.assetPurchasesCents += amount;
    const transaction = this.pushTransaction(type, label, -amount, null, details);
    this.save();
    return transaction;
  }

  recordExpense(label, amountCents, type = 'expense', details = '') {
    const amount = Math.max(0, safeInteger(amountCents));
    if (!amount) return null;
    this.state.balanceCents -= amount;
    this.state.shift.operatingExpensesCents += amount;
    this.state.lifetime.operatingExpensesCents += amount;
    const transaction = this.pushTransaction(type, label, -amount, null, details);
    this.save();
    return transaction;
  }

  recordIngredientConsumption(ingredientId, quantityGrams, costCents, qualityScore = 1) {
    const amount = Math.max(0, safeInteger(costCents));
    const grams = Math.max(0, Number(quantityGrams) || 0);
    if (!amount || !grams) return null;
    this.state.shift.ingredientCostsCents += amount;
    this.state.lifetime.ingredientCostsCents += amount;
    const label = `Consumo de ingrediente — ${String(ingredientId || 'ingrediente')}`;
    const transaction = this.pushTransaction('ingredient', label, -amount, null,
      `${grams.toFixed(1)} g utilizados · Qualidade ${Math.round((Number(qualityScore) || 1) * 100)}%`);
    // O consumo é frequente durante pinceladas; ele será persistido em lote pelo
    // loop financeiro (5 s) e no beforeunload, evitando escritas a cada mousemove.
    return transaction;
  }

  recordCompletedOrder(order, result, snapshot) {
    if (!order?.id || !result || this.state.processedOrderIds.includes(order.id) || order.paymentState === 'PAID') {
      return null;
    }

    const basePriceCents = Math.max(0, safeInteger(order.priceCents, 0));
    if (!basePriceCents) return null;
    const quality = clamp01(result.total);
    // O valor recebido acompanha a qualidade real: uma pizza perfeita paga o
    // preço integral; preparações ruins reduzem o valor, sem zerar a operação.
    const saleCents = Math.round(basePriceCents * (.70 + quality * .30));
    const tipCents = Math.round((this.calculateTip(order, result, basePriceCents)) * dayPlan(this.state.dayNumber).tip);
    const inventoryTracked = snapshot.inventoryTracked === true;
    const alreadyRecognizedIngredientCost = inventoryTracked
      ? safeInteger(snapshot.inventoryIngredientCostCents, 0)
      : 0;
    // Com estoque físico, o valor da compra já saiu do caixa quando a mercadoria
    // foi adquirida. O consumo reconhece o custo no lucro, mas não debita o caixa
    // novamente. O custo fixo da massa permanece reconhecido na venda.
    const ingredientCostCents = inventoryTracked
      ? 245 + alreadyRecognizedIngredientCost
      : this.calculateIngredientCost(snapshot);
    const ingredientCostToRecognize = inventoryTracked ? 245 : ingredientCostCents;
    const recipeName = order.recipe?.name || 'Pizza';
    const stars = Math.max(1, Math.min(5, safeInteger(result.stars, 1)));

    this.state.balanceCents += saleCents + tipCents - (inventoryTracked ? 245 : ingredientCostCents);
    this.state.shift.salesCents += saleCents;
    this.state.shift.tipsCents += tipCents;
    this.state.shift.ingredientCostsCents += ingredientCostToRecognize;
    this.state.shift.completedOrders += 1;
    this.state.shift.ratingTotal += stars;
    this.state.shift.ratingCount += 1;
    this.state.shift.recipeCounts[recipeName] = (this.state.shift.recipeCounts[recipeName] || 0) + 1;

    this.state.lifetime.salesCents += saleCents;
    this.state.lifetime.tipsCents += tipCents;
    this.state.lifetime.ingredientCostsCents += ingredientCostToRecognize;
    this.state.lifetime.completedOrders += 1;
    this.state.lifetime.ratingTotal += stars;
    this.state.lifetime.ratingCount += 1;
    this.state.lifetime.recipeCounts[recipeName] = (this.state.lifetime.recipeCounts[recipeName] || 0) + 1;

    this.pushTransaction('sale', `Venda — ${recipeName}`, saleCents, order.id, `Pedido ${order.number || order.id}`);
    if (tipCents > 0) this.pushTransaction('tip', 'Gorjeta do cliente', tipCents, order.id, `Pedido ${order.number || order.id}`);
    if (inventoryTracked) {
      this.pushTransaction('ingredient', 'Custo da massa base', -245, order.id, `Massa utilizada em ${recipeName}; insumos do estoque reconhecidos no consumo.`);
    } else {
      this.pushTransaction('ingredient', 'Custo dos ingredientes', -ingredientCostCents, order.id, `Ingredientes realmente utilizados em ${recipeName}`);
    }
    this.state.salesHistory.push({
      orderId: order.id,
      orderNumber: order.number || order.id,
      recipe: recipeName,
      saleCents,
      tipCents,
      ingredientCostCents,
      inventoryIngredientCostCents: alreadyRecognizedIngredientCost,
      totalReceivedCents: saleCents + tipCents,
      stars,
      timestamp: Date.now(),
      dayNumber: this.state.dayNumber,
    });
    if (this.state.salesHistory.length > MAX_SALES_HISTORY) {
      this.state.salesHistory.splice(0, this.state.salesHistory.length - MAX_SALES_HISTORY);
    }

    this.state.processedOrderIds.push(order.id);
    if (this.state.processedOrderIds.length > 1000) this.state.processedOrderIds.splice(0, this.state.processedOrderIds.length - 1000);
    order.paymentState = 'PAID';
    this.save();

    return {
      basePriceCents,
      saleCents,
      tipCents,
      ingredientCostCents,
      inventoryIngredientCostCents: alreadyRecognizedIngredientCost,
      totalReceivedCents: saleCents + tipCents,
      balanceCents: this.state.balanceCents,
    };
  }

  // Valor estimado de uma pizza jogada fora (os ingredientes já entraram nos custos).
  recordWaste() {
    this.state.shift.wastedPizzas += 1;
    this.state.shift.wastedCents += this.calculateIngredientCost({ sauceCoverage: 1, cheeseCoverage: 1 });
    this.save();
  }

  closeShift(reputation = null) {
    const shift = this.state.shift;
    const hasActivity = shift.completedOrders > 0 || shift.operatingSeconds >= 10;
    if (!hasActivity) return null;

    const ovenMinutes = shift.ovenSeconds / 60;
    const energyCents = Math.round(1400 + ovenMinutes * 55);
    const maintenanceCents = Math.round(650 + ovenMinutes * 22);
    const totalExpensesCents = energyCents + maintenanceCents;

    this.state.balanceCents -= totalExpensesCents;
    shift.operatingExpensesCents += totalExpensesCents;
    this.state.lifetime.operatingExpensesCents += totalExpensesCents;
    this.pushTransaction('energy', 'Energia elétrica', -energyCents, null, `Forno ativo por ${ovenMinutes.toFixed(1)} min`);
    this.pushTransaction('maintenance', 'Manutenção e conservação', -maintenanceCents, null, 'Custo operacional do expediente');

    const plan = dayPlan(this.state.dayNumber);
    const goalMet = shift.completedOrders >= plan.goal;
    const bonusCents = goalMet ? plan.bonusCents : 0;
    if (bonusCents) {
      this.state.balanceCents += bonusCents;
      this.pushTransaction('bonus', 'Bônus da meta do dia', bonusCents);
    }
    const netProfitCents = bonusCents + shift.salesCents + shift.tipsCents
      - shift.ingredientCostsCents - shift.operatingExpensesCents;
    const report = {
      id: `DAY-${this.state.dayNumber}-${Date.now().toString(36)}`,
      dayNumber: this.state.dayNumber,
      orders: shift.completedOrders,
      salesCents: shift.salesCents,
      tipsCents: shift.tipsCents,
      ingredientCostsCents: shift.ingredientCostsCents,
      operatingExpensesCents: shift.operatingExpensesCents,
      assetPurchasesCents: shift.assetPurchasesCents,
      netProfitCents,
      goalMet,
      bonusCents,
      wastedPizzas: shift.wastedPizzas,
      wastedCents: shift.wastedCents,
      balanceAfterCents: this.state.balanceCents,
      reputation: Number(reputation?.score ?? reputation ?? 0),
      recipeCounts: { ...shift.recipeCounts },
      timestamp: Date.now(),
    };
    this.state.reports.push(report);
    if (this.state.reports.length > MAX_REPORTS) this.state.reports.shift();
    this.state.dayNumber += 1;
    this.state.shift = createShift();
    this.save();
    return report;
  }

  getSnapshot(reputation = null) {
    const shift = this.state.shift;
    const lifetime = this.state.lifetime;
    const currentProfitCents = shift.salesCents + shift.tipsCents
      - shift.ingredientCostsCents - shift.operatingExpensesCents;
    const lifetimeProfitCents = lifetime.salesCents + lifetime.tipsCents
      - lifetime.ingredientCostsCents - lifetime.operatingExpensesCents;
    const recipeCounts = lifetime.recipeCounts || {};
    const topRecipe = Object.entries(recipeCounts).sort((a, b) => b[1] - a[1])[0] || null;
    return {
      balanceCents: this.state.balanceCents,
      dayNumber: this.state.dayNumber,
      currentShift: { ...shift, recipeCounts: { ...shift.recipeCounts }, profitCents: currentProfitCents },
      lifetime: { ...lifetime, recipeCounts: { ...lifetime.recipeCounts }, profitCents: lifetimeProfitCents },
      averageStars: lifetime.ratingCount ? lifetime.ratingTotal / lifetime.ratingCount : 0,
      topRecipe: topRecipe ? { name: topRecipe[0], count: topRecipe[1] } : null,
      transactions: [...this.state.transactions].slice(-40).reverse(),
      salesHistory: [...this.state.salesHistory].slice(-30).reverse(),
      reports: [...this.state.reports].slice(-12).reverse(),
      reputation: reputation && typeof reputation === 'object' ? reputation : null,
    };
  }
}

export { money as formatBRL };
