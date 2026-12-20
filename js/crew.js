// Trabalho da equipe (sem nada de 3D): anotar, cozinhar, entregar e cuidar do estoque.
const TOPPING_USES = 14;

export class Crew {
  constructor({ management, orders, customers, pizza, notify = () => {}, changed = () => {} }) {
    Object.assign(this, { management, orders, customers, pizza, notify, changed });
    this.jobs = new Map(); // id do pizzaiolo -> pizza que ele está fazendo
    this.ready = [];       // pizzas prontas aguardando entrega
    this.timers = {};
    this.idleCurrent = 0;
  }

  get staff() { return this.management.staff; }

  // Conta o tempo de uma tarefa; devolve true quando ela deve ser executada.
  wait(key, active, seconds, delta) {
    this.timers[key] = active ? (this.timers[key] || 0) + delta : 0;
    if (this.timers[key] < seconds) return false;
    this.timers[key] = 0;
    return true;
  }

  update(delta) {
    // Folha atrasada: ninguém trabalha até o caixa cobrir a dívida.
    this.staff.paySalaryDebt();
    if (this.staff.onStrike) {
      for (const id of [...this.jobs.keys()]) this.releaseJob(id);
      this.helperId = null;
      this.timers = {};
      this.updateDemand();
      return;
    }
    this.updateAttendants(delta);
    this.updateHelper(delta);
    this.updateCooks(delta);
    this.updateDemand();
    this.updateAssistant(delta);
  }

  updateAttendants(delta) {
    const attendants = this.staff.getAll('attendant');
    attendants.forEach((person, index) => {
      const { seconds } = this.staff.levelOf(person);
      // O primeiro anota pedidos (nível 1: 2 clientes ao mesmo tempo, nível 2: 3); o segundo cuida das entregas.
      if (index === 0) {
        const slots = (person.level || 1) + 1;
        const waiting = this.customers.waitingForOrder();
        for (let slot = 0; slot < slots; slot++) {
          if (this.wait(`take-${person.id}-${slot}`, waiting > slot, seconds, delta)) {
            if (this.customers.takeOrder(true)) this.staff.addWork(person);
          }
        }
      }
      const delivers = attendants.length === 1 || index === 1;
      if (delivers && this.wait(`give-${person.id}`, this.ready.length > 0, seconds, delta)) {
        if (this.deliverReady()) this.staff.addWork(person);
      }
    });
  }

  // Pizzaiolos de nível 1 e 2 deixam a massa do jogador pronta na hora (só o melhor deles ajuda).
  updateHelper(delta) {
    const helper = this.staff.getAll('pizzaiolo').filter((cook) => cook.level < 3).sort((a, b) => b.level - a.level)[0];
    this.helpAnimation = Math.max(0, (this.helpAnimation || 0) - delta);
    this.helperId = helper && this.helpAnimation > 0 ? helper.id : null;
    const pizza = this.pizza;
    const current = this.orders.currentOrder;
    if (!helper || !current || !pizza?.instantPrep) return;
    if (pizza.boundOrderId && pizza.boundOrderId !== current.id) return;
    const { dough } = pizza;
    if (this.prepped?.dough === dough && this.prepped.level >= helper.level) return;
    let level = helper.level;
    const needs = pizza.prepNeeds(level);
    if (!needs) return;
    const inventory = this.management.inventory;
    const short = needs.sauce > inventory.getQuantity('sauce') ? 'molho'
      : needs.cheese > inventory.getQuantity('cheese') ? 'muçarela' : null;
    if (short) {
      if (this.warnedDough !== dough) this.notify(`${helper.name}: falta ${short} no estoque.`);
      this.warnedDough = dough;
      if (short === 'molho') return;
      level = 1; // sem queijo, ainda entrega a massa com molho
      if (this.prepped?.dough === dough) return;
    }
    if (!pizza.instantPrep(level)) return;
    this.prepped = { dough, level };
    this.helpAnimation = 2;
    this.helperId = helper.id;
    if (!needs.work) return;
    if (this.helpedDough !== dough) { this.helpedDough = dough; this.staff.addWork(helper); }
    this.notify(`${helper.name} deixou a massa ${level > 1 ? 'com molho e queijo' : 'com molho'}. Agora é com você!`);
  }

  // Quanto mais a equipe produz, mais clientes chegam e mais cabem na loja.
  updateDemand() {
    const working = !this.staff.onStrike;
    const cooks = working ? this.staff.getAll('pizzaiolo') : [];
    const attendants = working ? this.staff.getAll('attendant').length : 0;
    const weight = (level) => (level >= 4 ? .55 : level === 3 ? .35 : .2);
    const boost = cooks.reduce((sum, cook) => sum + weight(cook.level), attendants * .1);
    this.customers.spawnInterval = 17.5 / (1 + boost);
    const solo = cooks.filter((cook) => cook.level >= 3).length;
    this.customers.maxCustomers = Math.min(10, 6 + solo * 2);
  }

  // Vagas livres no forno, contando a pizza do jogador.
  freeOvenSlots() {
    const baking = [...this.jobs.values()].filter((job) => job.stage === 'oven').length;
    return this.management.ovenSlots - baking - (this.pizza?.isInOven ? 1 : 0);
  }

  nextTicket(delta) {
    const open = this.orders.tickets.filter((ticket) => !ticket.cook);
    const current = this.orders.currentOrder;
    // A comanda atual é do jogador; se ele não começar em 25 s, a equipe assume.
    const untouched = Boolean(current) && this.pizza?.boundOrderId !== current.id;
    this.idleCurrent = untouched && this.idleFor === current.id ? this.idleCurrent + delta : 0;
    this.idleFor = current?.id;
    // Pedidos especiais ficam com o jogador; a equipe só assume se o cliente estiver perdendo a paciência.
    const free = (ticket) => !ticket.special || ticket.patience < 45;
    if (open.length > 1) return open.slice(1).reverse().find(free) || null;
    return untouched && this.idleCurrent >= 25 && free(current) ? current : null;
  }

  // Devolve a comanda para o FIM da fila, sem passar na frente da pizza do jogador.
  releaseJob(id) {
    const { order } = this.jobs.get(id);
    this.jobs.delete(id);
    order.cook = null;
    const index = this.orders.tickets.indexOf(order);
    if (index >= 0) this.orders.tickets.push(...this.orders.tickets.splice(index, 1));
    this.orders.sync();
  }

  updateCooks(delta) {
    const cooks = this.staff.getAll('pizzaiolo');
    for (const id of this.jobs.keys()) {
      if (cooks.some((cook) => cook.id === id)) continue;
      this.releaseJob(id); // demitido
    }
    let ticket = this.nextTicket(delta);
    // Só os níveis 3 e 4 fazem a pizza inteira sozinhos.
    for (const cook of cooks.filter((entry) => entry.level >= 3)) {
      let job = this.jobs.get(cook.id);
      if (!job) {
        if (!ticket) continue;
        const used = this.takeIngredients(ticket);
        if (used === null) { ticket = null; continue; }
        ticket.cook = cook.id;
        job = { order: ticket, ...used, progress: 0, stage: 'prep' };
        this.jobs.set(cook.id, job);
        this.orders.sync();
        this.notify(`${cook.name} assumiu o pedido #${ticket.number}.`);
        ticket = null;
        continue;
      }
      const step = delta / this.staff.levelOf(cook).seconds;
      // 60% do tempo é preparo e 40% é forno.
      if (job.stage === 'prep') {
        job.progress = Math.min(.6, job.progress + step);
        if (job.progress >= .6 && this.freeOvenSlots() > 0) job.stage = 'oven';
      } else {
        job.progress += step;
        if (job.progress >= 1) {
          this.jobs.delete(cook.id);
          this.ready.push(job);
          this.staff.addWork(cook);
          this.notify(`Pedido #${job.order.number} pronto!${this.staff.getAll('attendant').length ? '' : ' Pressione E no balcão para entregar.'}`);
        }
      }
    }
  }

  // Desconta o estoque de uma pizza inteira; null se faltar algum ingrediente.
  takeIngredients(order) {
    const needs = [['sauce', 190], ['cheese', 185], ...order.recipe.toppings.map((id) => [id, TOPPING_USES * 2])];
    const inventory = this.management.inventory;
    if (needs.some(([id, grams]) => inventory.getQuantity(id) < grams)) {
      if (!order.warned) this.notify(`Falta ingrediente para o pedido #${order.number}. Reponha o estoque.`);
      order.warned = true;
      return null;
    }
    let cost = 0;
    let weighted = 0;
    let total = 0;
    for (const [id, grams] of needs) {
      const used = this.management.consumeIngredient(id, grams);
      cost += used.costCents || 0;
      weighted += grams * (used.qualityScore || 1);
      total += grams;
    }
    return { cost, quality: weighted / total };
  }

  deliverReady() {
    const job = this.ready[0];
    if (!job) return false;
    const snapshot = {
      sauceCoverage: 1, cheeseCoverage: 1, toppingCoverage: 1,
      toppings: [...job.order.recipe.toppings], bakeState: 'ready', sliceCount: 8, packedSlices: 8,
      ingredientQuality: job.quality, inventoryTracked: true, inventoryIngredientCostCents: job.cost,
    };
    const result = this.orders.finish(job.order, this.orders.evaluate(snapshot, job.order), snapshot);
    if (!result) return false;
    this.ready.shift();
    return true;
  }

  updateAssistant(delta) {
    const person = this.staff.getAll('assistant')[0];
    if (!person) return;
    const { seconds } = this.staff.levelOf(person);
    if (this.wait('receive', this.management.getReadyIngredientIds().length > 0, seconds, delta)) {
      if (this.management.receiveReadyDeliveries().ok) { this.staff.addWork(person); this.changed(); }
    }
    if (!this.wait('stock', true, 45, delta)) return;
    const snapshot = this.management.getSnapshot();
    const low = snapshot.lowStock.filter((item) => !(item.reservedGrams > 0));
    if (!low.length) return;
    this.notify(`${person.name}: estoque acabando — ${low.map((item) => item.name).join(', ')}.`);
    if (person.level < 2) return;
    // Usa o fornecedor rápido e compra item por item: o que não couber ou não der para pagar não trava o resto.
    const supplier = snapshot.suppliers.find((entry) => entry.id === 'express');
    if (!supplier) return;
    let bought = 0;
    for (const item of low) {
      for (const packs of [2, 1]) {
        if (this.management.purchaseOrder(supplier.id, [{ ingredientId: item.id, packs }]).ok) { bought += 1; break; }
      }
    }
    if (bought) { this.staff.addWork(person); this.changed(); }
  }
}
