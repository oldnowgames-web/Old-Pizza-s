import { INGREDIENTS } from './inventory.js';

export const SUPPLIERS = Object.freeze({
  economy: { id: 'economy', name: 'Distribuidora Econômica', description: 'Preço baixo e compra em lote.', multiplier: .88, qualityScore: .90, quality: 'Econômico', deliverySeconds: 150, minimumPacks: 3 },
  express: { id: 'express', name: 'Distribuidora Express', description: 'Reposição rápida e pedidos menores.', multiplier: 1.08, qualityScore: 1, quality: 'Padrão', deliverySeconds: 30, minimumPacks: 1 },
  premium: { id: 'premium', name: 'Fornecedor Premium', description: 'Matéria-prima selecionada e custo superior.', multiplier: 1.34, qualityScore: 1.12, quality: 'Premium', deliverySeconds: 78, minimumPacks: 1 },
});

const formatMoney = (cents) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(cents) || 0) / 100);
const safeInt = (value, fallback = 0) => Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : fallback;

export class SupplierSystem {
  constructor(state, inventory, economy, { save = () => {}, notify = () => {}, onDeliveryReady = () => {} } = {}) {
    this.state = state;
    this.inventory = inventory;
    this.economy = economy;
    this.save = save;
    this.notify = notify;
    this.onDeliveryReady = onDeliveryReady;
    this.normalize();
  }

  normalize() {
    if (!Array.isArray(this.state.deliveries)) this.state.deliveries = [];
    if (!Array.isArray(this.state.purchaseHistory)) this.state.purchaseHistory = [];
    this.state.deliveries = this.state.deliveries.filter((item) => item && typeof item === 'object').slice(-80);
    this.state.purchaseHistory = this.state.purchaseHistory.filter((item) => item && typeof item === 'object').slice(-120);
  }

  getPackagePrice(supplierId, ingredientId) {
    const supplier = SUPPLIERS[supplierId];
    const ingredient = INGREDIENTS[ingredientId];
    if (!supplier || !ingredient) return 0;
    return Math.round(ingredient.standardPackCents * supplier.multiplier);
  }

  purchase(supplierId, ingredientId, packs = 1) {
    return this.purchaseOrder(supplierId, [{ ingredientId, packs }]);
  }

  purchaseOrder(supplierId, requestedItems = []) {
    const supplier = SUPPLIERS[supplierId];
    if (!supplier) return { ok: false, message: 'Fornecedor inválido.' };
    if (!Array.isArray(requestedItems) || !requestedItems.length) {
      return { ok: false, message: 'Selecione ao menos um ingrediente para comprar.' };
    }

    const grouped = new Map();
    for (const requested of requestedItems) {
      const ingredientId = String(requested?.ingredientId || '');
      const ingredient = INGREDIENTS[ingredientId];
      const packs = safeInt(requested?.packs, 0);
      if (!ingredient || packs < supplier.minimumPacks || packs > 20) {
        return { ok: false, message: `Cada item selecionado precisa ter no mínimo ${supplier.minimumPacks} pacote(s) e no máximo 20.` };
      }
      grouped.set(ingredientId, (grouped.get(ingredientId) || 0) + packs);
    }

    const items = [];
    let totalCents = 0;
    for (const [ingredientId, packs] of grouped) {
      if (packs > 20) return { ok: false, message: 'O limite é de 20 pacotes por ingrediente em cada pedido.' };
      const ingredient = INGREDIENTS[ingredientId];
      const quantityGrams = ingredient.packGrams * packs;
      const capacity = this.inventory.getAvailableCapacity(ingredientId, this.state.deliveries);
      if (quantityGrams > capacity + 1e-6) {
        return { ok: false, message: `Não há espaço suficiente para ${ingredient.name}. Capacidade livre: ${Math.floor(capacity)} g.` };
      }
      const unitPriceCents = this.getPackagePrice(supplierId, ingredientId);
      const paidCents = unitPriceCents * packs;
      totalCents += paidCents;
      items.push({
        ingredientId,
        ingredientName: ingredient.name,
        packageCount: packs,
        packageGrams: ingredient.packGrams,
        quantityGrams,
        paidCents,
        costCentsPer100g: paidCents / (quantityGrams / 100),
        qualityScore: supplier.qualityScore,
      });
    }

    const purchaseId = `PO-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const details = items.map((item) => `${item.ingredientName}: ${item.packageCount} × ${item.packageGrams} g`).join('; ');
    const payment = this.economy.recordAssetPurchase(
      `Compra de estoque — ${items.length} ingrediente(s)`,
      totalCents,
      `${supplier.name} · ${details}`,
      'inventoryPurchase',
    );
    if (!payment) return { ok: false, message: `Saldo insuficiente. Pedido de ${formatMoney(totalCents)} não realizado.` };

    const delivery = {
      id: purchaseId,
      supplierId,
      supplierName: supplier.name,
      status: 'IN_TRANSIT',
      createdAt: Date.now(),
      dayNumber: this.economy.state.dayNumber,
      remainingSeconds: supplier.deliverySeconds,
      items,
      totalCents,
      receivedAt: null,
    };
    this.state.deliveries.push(delivery);
    this.state.purchaseHistory.push({
      id: purchaseId,
      supplierId,
      supplierName: supplier.name,
      items: items.map((item) => ({ ingredientId: item.ingredientId, ingredientName: item.ingredientName, quantityGrams: item.quantityGrams, packageCount: item.packageCount, paidCents: item.paidCents })),
      totalCents,
      dayNumber: delivery.dayNumber,
      timestamp: Date.now(),
    });
    this.state.purchaseHistory = this.state.purchaseHistory.slice(-120);
    this.save();
    this.notify(`Pedido confirmado: ${items.map((item) => item.ingredientName).join(', ')}. Previsão de entrega em ${supplier.deliverySeconds} segundos de jogo.`);
    return { ok: true, delivery, totalCents, payment };
  }

  update(delta) {
    const dt = Math.max(0, Math.min(Number(delta) || 0, .1));
    if (!dt) return false;
    let changed = false;
    for (const delivery of this.state.deliveries) {
      if (delivery.status !== 'IN_TRANSIT') continue;
      delivery.remainingSeconds = Math.max(0, delivery.remainingSeconds - dt);
      if (delivery.remainingSeconds <= 0) {
        delivery.status = 'READY';
        changed = true;
        this.onDeliveryReady(delivery);
        this.notify(`Mercadoria chegou: ${delivery.items.map((item) => item.ingredientName).join(', ')}. Vá até as caixas na frente da pizzaria e pressione E.`);
      }
    }
    if (changed) this.save();
    return changed;
  }

  receiveReady() {
    const ready = this.state.deliveries.filter((item) => item.status === 'READY');
    if (!ready.length) return { ok: false, received: 0, message: 'Não há mercadorias aguardando recebimento.' };

    // Pré-valida todas as mercadorias antes de alterar o estoque. Assim, uma
    // entrega nunca é parcialmente adicionada e duplicada numa tentativa futura.
    const incomingByIngredient = new Map();
    for (const delivery of ready) {
      for (const line of delivery.items || []) {
        if (!INGREDIENTS[line?.ingredientId] || !Number.isFinite(Number(line.quantityGrams)) || Number(line.quantityGrams) <= 0) {
          return { ok: false, received: 0, message: 'Uma entrega contém dados inválidos. Nenhum ingrediente foi adicionado.' };
        }
        incomingByIngredient.set(line.ingredientId, (incomingByIngredient.get(line.ingredientId) || 0) + Number(line.quantityGrams));
      }
    }
    for (const [ingredientId, incomingGrams] of incomingByIngredient) {
      const current = this.inventory.getQuantity(ingredientId);
      const capacity = this.inventory.getCapacity(ingredientId);
      if (current + incomingGrams > capacity + 1e-6) {
        const ingredient = INGREDIENTS[ingredientId];
        return { ok: false, received: 0, message: `Não foi possível receber ${ingredient?.name || ingredientId}: libere espaço no armazenamento antes de confirmar.` };
      }
    }

    let receivedLines = 0;
    const receivedNames = [];
    for (const delivery of ready) {
      for (const line of delivery.items || []) {
        const result = this.inventory.addStock(line.ingredientId, line.quantityGrams, {
          qualityScore: line.qualityScore,
          costCentsPer100g: line.costCentsPer100g,
        });
        // A pré-validação torna overflow impossível em condições normais; ainda
        // assim, não marca a entrega como recebida caso algum dado esteja inválido.
        if (!result.ok || result.overflowGrams > .01) {
          return { ok: false, received: 0, message: 'Não foi possível concluir o recebimento. Verifique a capacidade do estoque.' };
        }
        receivedLines += 1;
        receivedNames.push(`${line.ingredientName} (${line.quantityGrams} g)`);
      }
      delivery.status = 'RECEIVED';
      delivery.receivedAt = Date.now();
    }

    this.save();
    this.inventory.flushSave(true);
    return { ok: true, received: receivedLines, message: `Mercadorias recebidas: ${receivedNames.join(', ')}.` };
  }

  getSnapshot() {
    return {
      suppliers: Object.values(SUPPLIERS).map((supplier) => ({
        ...supplier,
        products: Object.values(INGREDIENTS).map((ingredient) => ({
          ...ingredient,
          priceCents: this.getPackagePrice(supplier.id, ingredient.id),
          availableCapacityGrams: this.inventory.getAvailableCapacity(ingredient.id, this.state.deliveries),
        })),
      })),
      deliveries: [...this.state.deliveries].slice(-20).reverse().map((delivery) => ({ ...delivery, items: delivery.items.map((item) => ({ ...item })) })),
      purchaseHistory: [...this.state.purchaseHistory].slice(-15).reverse(),
      readyCount: this.state.deliveries.filter((item) => item.status === 'READY').length,
      transitCount: this.state.deliveries.filter((item) => item.status === 'IN_TRANSIT').length,
    };
  }
}
