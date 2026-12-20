const INGREDIENT_LABELS = {
  pepperoni: 'Pepperoni',
  calabresa: 'Calabresa',
  mushroom: 'Cogumelos',
  olive: 'Azeitonas',
  pepper: 'Pimentão',
  bacon: 'Bacon',
};

const RECIPES = [
  { name: 'Pizza de Pepperoni', toppings: ['pepperoni'] },
  { name: 'Pizza Especial', toppings: ['calabresa', 'bacon', 'olive'] },
  { name: 'Pizza Vegetariana', toppings: ['mushroom', 'pepper', 'olive'] },
  { name: 'Pizza de Calabresa', toppings: ['calabresa', 'olive'] },
  { name: 'Pizza da Casa', toppings: ['pepperoni', 'mushroom', 'bacon'] },
  { name: 'Pizza Suprema', toppings: ['calabresa', 'pepper', 'olive', 'bacon'] },
];

export const RECIPE_PRICES_CENTS = {
  'Pizza de Pepperoni': 3200,
  'Pizza Especial': 4200,
  'Pizza Vegetariana': 3400,
  'Pizza de Calabresa': 3000,
  'Pizza da Casa': 3800,
  'Pizza Suprema': 4400,
};

const BASE_INGREDIENTS = [
  { id: 'sauceBowl', name: 'Molho de tomate', icon: '🍅', quantity: 1 },
  { id: 'cheeseBowl', name: 'Muçarela', icon: '🧀', quantity: 1 },
];

const TOPPING_ICONS = {
  pepperoni: '🍕', calabresa: '🥩', mushroom: '🍄', olive: '🫒', pepper: '🫑', bacon: '🥓',
};

export class OrderSystem {
  constructor(ui) {
    this.ui = ui;
    this.sequence = 0;
    this.currentOrder = null;
    this.tickets = [];
    this.lastResult = null;
    this.onComplete = null;
    this.completionListeners = new Set();
    this.queueCount = 0;
    this.renderAccumulator = 0;
  }

  addCompletionListener(listener) {
    if (typeof listener !== 'function') return () => {};
    this.completionListeners.add(listener);
    return () => this.completionListeners.delete(listener);
  }

  createOrder(customerId, patienceMultiplier = 1, { special = false } = {}) {
    this.sequence += 1;
    const recipe = RECIPES[Math.floor(Math.random() * RECIPES.length)];
    const toppings = [...recipe.toppings];
    const uniqueId = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${this.sequence.toString(36)}`;
    const ingredients = [
      ...BASE_INGREDIENTS.map((entry) => ({ ...entry })),
      ...toppings.map((id) => ({ id, name: INGREDIENT_LABELS[id], icon: TOPPING_ICONS[id] || '🍕', quantity: 1 })),
    ];
    // Pedido especial: vale mais, dá gorjeta alta, espera menos e a equipe deixa para você.
    const patience = Math.round((special ? 160 : 210) * Math.max(.9, Math.min(1.05, Number(patienceMultiplier) || 1)));
    const price = RECIPE_PRICES_CENTS[recipe.name] || 3200;
    return {
      special,
      id: `PM-${uniqueId}`,
      number: String(this.sequence).padStart(3, '0'),
      customerId,
      recipe: { name: recipe.name, toppings },
      priceCents: special ? Math.round(price * 1.5) : price,
      paymentState: 'UNPAID',
      ingredients,
      status: 'AGUARDANDO FILA',
      elapsed: 0,
      patienceMax: patience,
      patience,
      started: false,
    };
  }

  activate(order) {
    if (!order) return false;
    if (!this.tickets.includes(order)) this.tickets.push(order);
    order.status = 'AGUARDANDO PREPARO';
    order.started = true;
    this.sync();
    return true;
  }

  clearCurrent(orderId) {
    if (this.currentOrder?.id !== orderId) return false;
    this.remove(this.currentOrder);
    return true;
  }

  // O pedido atual do jogador é a comanda mais antiga que nenhum pizzaiolo assumiu.
  sync() {
    this.currentOrder = this.tickets.find((ticket) => !ticket.cook) || null;
    this.render();
  }

  remove(order) {
    this.tickets = this.tickets.filter((ticket) => ticket !== order);
    this.sync();
  }

  update(delta, pizza) {
    const order = this.currentOrder;
    if (!order) {
      this.render();
      return;
    }
    // Durante o tutorial o tempo do pedido fica parado para o jogador aprender sem pressa.
    if (!this.timePaused) order.elapsed += Math.min(delta, .05) * Math.max(.65, Math.min(1.15, Number(this.servicePatienceMultiplier) || 1));
    order.patience = Math.max(0, order.patienceMax - order.elapsed);
    order.status = this.getPizzaStatus(pizza);
    this.renderAccumulator += delta;
    if (this.renderAccumulator >= .08) {
      this.renderAccumulator = 0;
      this.render();
    }
  }

  getPizzaStatus(pizza) {
    if (!pizza) return 'AGUARDANDO PREPARO';
    if (pizza.deliveryComplete) return 'PEDIDO ENTREGUE';
    if (pizza.boxClosed) return 'PRONTO PARA ENTREGA';
    if (pizza.cutRoot) return 'FINALIZANDO E EMBALANDO';
    if (pizza.isOnFinishingBoard) return 'CORTE E FINALIZAÇÃO';
    if (pizza.isInOven) return pizza.bakeState === 'ready' ? 'RETIRAR DO FORNO' : pizza.bakeState === 'burnt' ? 'PIZZA PASSOU DO PONTO' : 'ASSANDO NO FORNO';
    if (pizza.rollProgress > 0 || pizza.sauceProgress > 0 || pizza.cheeseProgress > 0 || pizza.toppingProgress > 0) return 'EM PREPARO';
    return 'AGUARDANDO PREPARO';
  }

  evaluate(snapshot, order = this.currentOrder) {
    if (!order || !snapshot) return null;
    const requested = new Set(order.recipe.toppings);
    const actual = new Set(snapshot.toppings || []);
    const missing = [...requested].filter((id) => !actual.has(id));
    const extras = [...actual].filter((id) => !requested.has(id));
    const recipeMatch = Math.max(0, 1 - missing.length * .30 - extras.length * .30);
    const ingredientQuality = Math.max(.75, Math.min(1.2, Number(snapshot.ingredientQuality) || 1));
    const normalizedQuality = clamp01((ingredientQuality - .75) / .45);
    const ingredientQualityFactor = .90 + normalizedQuality * .10;
    const ingredientScore = Math.min(1, recipeMatch * ingredientQualityFactor);

    const sauceCoverage = clamp01(snapshot.sauceCoverage || 0);
    const cheeseCoverage = clamp01(snapshot.cheeseCoverage || 0);
    const toppingCoverage = clamp01(snapshot.toppingCoverage || 0);
    const coverageScore = (sauceCoverage + cheeseCoverage + toppingCoverage) / 3;
    const bakeScore = snapshot.bakeState === 'ready' ? 1 : snapshot.bakeState === 'burnt' ? 0 : .25;
    const cutScore = snapshot.sliceCount === 8 && snapshot.packedSlices === 8 ? 1 : .2;
    const serviceScore = clamp01(order.patience / order.patienceMax);
    const total = ingredientScore * .40 + coverageScore * .10 + bakeScore * .30 + cutScore * .10 + serviceScore * .10;
    const stars = total >= .92 ? 5 : total >= .80 ? 4 : total >= .64 ? 3 : total >= .45 ? 2 : 1;

    const mood = stars >= 4 ? 'Cliente satisfeito!' : stars === 3 ? 'Cliente razoavelmente satisfeito.' : 'Cliente desapontado.';
    const ingredientPercent = Math.round(ingredientScore * 100);
    const qualityLabel = ingredientQuality >= 1.08 ? 'Premium' : ingredientQuality >= .96 ? 'Padrão' : 'Econômica';
    const bakeLabel = snapshot.bakeState === 'ready' ? 'Excelente' : snapshot.bakeState === 'burnt' ? 'Queimada' : 'Incompleto';
    const serviceLabel = order.elapsed < 75 ? 'Rápido' : order.elapsed < 145 ? 'Regular' : order.patience > 0 ? 'Demorado' : 'Muito demorado';
    return {
      orderId: order.id,
      stars,
      total,
      mood,
      missing: missing.map((id) => INGREDIENT_LABELS[id]),
      extras: extras.map((id) => INGREDIENT_LABELS[id]),
      ingredientQuality: Number(snapshot.ingredientQuality) || 1,
      stats: [
        { label: 'Ingredientes', value: `${ingredientPercent}%` },
        { label: 'Qualidade dos insumos', value: qualityLabel },
        { label: 'Cobertura', value: `${Math.round(coverageScore * 100)}%` },
        { label: 'Cozimento', value: bakeLabel },
        { label: 'Corte', value: cutScore === 1 ? '8 fatias corretas' : 'Incompleto' },
        { label: 'Atendimento', value: serviceLabel },
      ],
    };
  }

  completeCurrent(snapshot, boundOrderId = null) {
    const order = this.currentOrder;
    if (!order) {
      this.ui.showToast('Ainda não há um cliente aguardando atendimento.');
      return null;
    }
    if (!boundOrderId) {
      this.ui.showToast('Esta caixa não está vinculada a um pedido. Feche-a enquanto um cliente estiver sendo atendido.');
      return null;
    }
    if (boundOrderId !== order.id) {
      this.ui.showToast('Esta pizza pertence a outro pedido. Termine o pedido atual antes de entregar.');
      return null;
    }
    if (order.paymentState === 'PAID') {
      this.ui.showToast('Este pedido já foi pago. Não é possível registrar outra entrega.');
      return null;
    }
    if (!snapshot) {
      this.ui.showToast('Não foi possível identificar os ingredientes e o estado da pizza.');
      return null;
    }
    const result = this.evaluate(snapshot, order);
    if (!result) {
      this.ui.showToast('Não foi possível avaliar esta preparação. A entrega não foi concluída.');
      return null;
    }
    return this.finish(order, result, snapshot);
  }

  // Registra o pagamento e libera o cliente (jogador ou equipe).
  finish(order, result, snapshot) {
    this.lastResult = result;
    for (const listener of this.completionListeners) {
      try {
        const details = listener(order, result, snapshot);
        if (details && typeof details === 'object') result.financial = details;
      } catch (error) {
        console.error('Pedidos: falha em um listener de conclusão.', error);
      }
    }
    // Na versão 0.9, o pedido só pode ser concluído depois que o sistema
    // financeiro confirmar o registro da venda.
    if (this.completionListeners.size && !result.financial) {
      this.ui.showToast('Não foi possível registrar o pagamento. A entrega foi mantida pendente.');
      return null;
    }
    order.status = 'CONCLUÍDO';
    this.remove(order);
    try {
      this.onComplete?.(order, result, snapshot);
    } catch (error) {
      console.error('Pedidos: falha no callback de conclusão.', error);
    }
    this.ui.showOrderResult(result);
    this.render();
    return result;
  }

  render() {
    const order = this.currentOrder;
    if (!order) {
      this.ui.updateOrderPanel(null);
      return;
    }
    this.ui.updateOrderPanel({
      id: order.id,
      number: order.number,
      title: order.special ? `⭐ ${order.recipe.name}` : order.recipe.name,
      priceCents: order.priceCents,
      ingredients: order.ingredients,
      status: order.status,
      elapsed: order.elapsed,
      patience: order.patience,
      patienceMax: order.patienceMax,
      queueCount: this.queueCount,
    });
  }
}

function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}
