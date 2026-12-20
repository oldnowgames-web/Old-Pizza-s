const STAFF_ROLES = {
  attendant: { id: 'attendant', name: 'Atendente', icon: '🛎️', max: 1, description: 'Anota os pedidos e entrega as pizzas prontas. Nível 1 atende 2 clientes por vez; nível 2 atende 3.',
    levels: [{ salaryCents: 6000, seconds: 7 }, { salaryCents: 9000, seconds: 2.5, upgradeCents: 30000, work: 8 }] },
  pizzaiolo: { id: 'pizzaiolo', name: 'Pizzaiolo', icon: '👨‍🍳', max: 3, description: 'Nível 1: deixa a massa aberta com molho na hora. Nível 2: também o queijo. Níveis 3 e 4: cozinha pedidos sozinho.',
    levels: [
      { salaryCents: 7000, seconds: 90 },
      { salaryCents: 10000, seconds: 70, upgradeCents: 20000, work: 5 },
      { salaryCents: 14000, seconds: 58, upgradeCents: 45000, work: 12 },
      { salaryCents: 18000, seconds: 46, upgradeCents: 80000, work: 18 },
    ] },
  assistant: { id: 'assistant', name: 'Auxiliar', icon: '📦', max: 1, description: 'Guarda as entregas e avisa o estoque baixo. No nível 2 também recompra sozinho.',
    levels: [{ salaryCents: 5000, seconds: 8 }, { salaryCents: 8000, seconds: 4, upgradeCents: 30000, work: 5 }] },
};
const formatSalary = (cents) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const NAMES = {
  attendant: ['Marina Costa', 'Rafael Lima', 'Camila Alves'],
  pizzaiolo: ['Ademir Martins', 'Bruna Ferreira', 'Lucas Rocha'],
  assistant: ['Ana Souza', 'Pedro Mendes', 'Julia Santos'],
};

// Nomes antigos salvos em jogos anteriores -> nome atual.
const LEGACY_NAMES = { 'Diego Martins': 'Ademir Martins' };

export class StaffSystem {
  constructor(state, economy, { save = () => {}, notify = () => {} } = {}) {
    this.state = state;
    this.economy = economy;
    this.save = save;
    this.notify = notify;
    if (!Array.isArray(this.state.staff)) this.state.staff = [];
    const seenSingleRoles = new Set();
    const seenCookIds = new Set();
    let acceptedCooks = 0;
    this.state.staff = this.state.staff.filter((person) => {
      if (!person || !STAFF_ROLES[person.role]) return false;
      if (person.role === 'pizzaiolo') {
        const id = String(person.id || `legacy-pizzaiolo-${acceptedCooks}`);
        if (acceptedCooks >= STAFF_ROLES.pizzaiolo.max || seenCookIds.has(id)) return false;
        seenCookIds.add(id);
        acceptedCooks += 1;
        return true;
      }
      if (seenSingleRoles.has(person.role)) return false;
      seenSingleRoles.add(person.role);
      return true;
    }).map((person, index) => ({
      id: String(person.id || (person.role === 'pizzaiolo' ? `EMP-pizzaiolo-${index}` : `EMP-${person.role}`)),
      role: person.role,
      name: LEGACY_NAMES[String(person.name)] || String(person.name || STAFF_ROLES[person.role].name),
      hiredAt: Number(person.hiredAt) || Date.now(),
      active: person.active !== false,
      level: Math.max(1, Math.min(STAFF_ROLES[person.role].levels.length, Math.round(Number(person.level) || 1))),
      done: Math.max(0, Math.round(Number(person.done) || 0)),
    }));
    if (!Array.isArray(this.state.salaryBilledDays)) this.state.salaryBilledDays = [];
    this.state.salaryDebtCents = Math.max(0, Math.round(Number(this.state.salaryDebtCents) || 0));
  }

  getByRole(role) { return this.state.staff.find((person) => person.role === role && person.active); }

  getAll(role) { return this.state.staff.filter((person) => person.role === role && person.active); }

  levelOf(person) {
    const definition = STAFF_ROLES[person?.role];
    if (!definition) return null;
    const level = Math.max(1, Math.min(definition.levels.length, Math.floor(Number(person.level) || 1)));
    return definition.levels[level - 1];
  }

  // O número de pizzaiolos cresce junto com as vagas do forno e com os postos da bancada.
  getMax(role) {
    const definition = STAFF_ROLES[role];
    if (!definition) return 0;
    if (role === 'pizzaiolo') {
      const ovenSlots = Math.max(1, Math.floor(Number(this.state.ovenSlots) || 1));
      return Math.min(definition.max, ovenSlots);
    }
    return definition.max;
  }

  canHireMore(role) {
    return Boolean(STAFF_ROLES[role]) && this.getAll(role).length < this.getMax(role);
  }

  get onStrike() { return this.state.salaryDebtCents > 0; }

  paySalaryDebt() {
    const debt = this.state.salaryDebtCents;
    if (!debt || !this.economy.canAfford(debt)) return false;
    this.economy.recordExpense('Salários atrasados', debt, 'salary', 'Equipe volta ao trabalho.');
    this.state.salaryDebtCents = 0;
    this.save();
    this.notify(`Salários atrasados pagos (${formatSalary(debt)}). A equipe voltou ao trabalho.`);
    return true;
  }

  hire(role) {
    const definition = STAFF_ROLES[role];
    if (!definition) return { ok: false, message: 'Cargo inválido.' };
    const salaryCents = definition.levels[0].salaryCents;
    if (this.onStrike) return { ok: false, message: `Pague os salários atrasados (${formatSalary(this.state.salaryDebtCents)}) antes de contratar.` };
    if (!this.economy.canAfford(salaryCents)) {
      return { ok: false, message: `Saldo insuficiente para assumir a diária de ${formatSalary(salaryCents)}.` };
    }
    if (!this.canHireMore(role)) return { ok: false, message: `Evolua a equipe de ${definition.name.toLowerCase()} para contratar mais (limite atual: ${this.getMax(role)}).` };
    const used = new Set(this.state.staff.map((person) => person.name));
    const name = NAMES[role].find((candidate) => !used.has(candidate)) || definition.name;
    const person = { id: `EMP-${role}-${Date.now().toString(36)}-${this.state.staff.length}`, role, name, hiredAt: Date.now(), active: true, level: 1, done: 0 };
    this.state.staff.push(person);
    this.save();
    this.notify(`${name} foi contratado(a) como ${definition.name}. Diária: ${formatSalary(salaryCents)}.`);
    return { ok: true, person };
  }

  // Vagas que o forno precisa ter para este pizzaiolo passar a trabalhar sozinho (0 = sem exigência).
  ovenNeeded(person) {
    if (person.role !== 'pizzaiolo' || person.level !== 2) return 0;
    const needed = this.getAll('pizzaiolo').filter((cook) => cook.level >= 3).length + 2;
    return (this.state.ovenSlots || 1) < needed ? Math.min(4, needed) : 0;
  }

  upgrade(id) {
    const person = this.state.staff.find((entry) => entry.id === id);
    if (!person) return { ok: false, message: 'Funcionário não encontrado.' };
    const next = STAFF_ROLES[person.role].levels[person.level];
    if (!next) return { ok: false, message: `${person.name} já está no nível máximo.` };
    if (person.done < next.work) return { ok: false, message: `${person.name} precisa de mais experiência: ${person.done}/${next.work} tarefas.` };
    const oven = this.ovenNeeded(person);
    if (oven) return { ok: false, message: `Amplie o forno (mais vagas) antes: ${person.name} precisa de espaço para assar sozinho.` };
    if (!this.economy.recordAssetPurchase(`Treinamento — ${person.name}`, next.upgradeCents, 'Treinamento de funcionário', 'training')) {
      return { ok: false, message: 'Saldo insuficiente para o treinamento.' };
    }
    person.level += 1;
    person.done = 0;
    this.save();
    return { ok: true, message: `${person.name} subiu para o nível ${person.level}!` };
  }

  addWork(person) { person.done += 1; this.save(); }

  dismiss(role) {
    const person = this.getAll(role).pop();
    if (!person) return { ok: false, message: 'Não há funcionário ativo neste cargo.' };
    // Demitir cobra a diária do dia, se ela ainda não foi paga.
    let message = `${person.name} foi desligado(a).`;
    if (!this.state.salaryBilledDays.includes(this.economy.state.dayNumber)) {
      const { salaryCents } = this.levelOf(person);
      if (this.economy.canAfford(salaryCents)) {
        this.economy.recordExpense('Diária de desligamento', salaryCents, 'salary', person.name);
        message += ` Diária paga: ${formatSalary(salaryCents)}.`;
      } else {
        this.state.salaryDebtCents += salaryCents;
        message += ` A diária de ${formatSalary(salaryCents)} ficou em atraso.`;
      }
    }
    this.state.staff = this.state.staff.filter((entry) => entry !== person);
    this.save();
    this.notify(message);
    return { ok: true, person, message };
  }

  getBonuses() {
    const attendant = this.onStrike ? null : this.getByRole('attendant');
    const pizzaiolo = this.onStrike ? null : this.getByRole('pizzaiolo');
    const assistant = this.getByRole('assistant');
    return {
      servicePatienceMultiplier: attendant ? .85 : 1,
      prepMultiplier: pizzaiolo ? .92 : 1,
      storageCapacityBonus: assistant ? 500 : 0,
      activeCount: [attendant, pizzaiolo, assistant].filter(Boolean).length,
    };
  }

  billForShift() {
    const day = this.economy.state.dayNumber;
    if (this.state.salaryBilledDays.includes(day)) return { ok: true, totalCents: 0, alreadyBilled: true };
    const active = this.state.staff.filter((person) => person.active);
    const totalCents = active.reduce((sum, person) => sum + this.levelOf(person).salaryCents, 0);
    const insufficient = totalCents > 0 && !this.economy.canAfford(totalCents);
    if (insufficient) {
      this.state.salaryDebtCents += totalCents;
    } else if (totalCents > 0) {
      this.economy.recordExpense('Folha de pagamento', totalCents, 'salary', `${active.map((person) => `${person.name} — ${STAFF_ROLES[person.role].name}`).join('; ')} · Expediente ${day}.`);
    }
    this.state.salaryBilledDays.push(day);
    this.state.salaryBilledDays = this.state.salaryBilledDays.slice(-100);
    this.save();
    if (insufficient) return { ok: false, insufficient: true, totalCents, message: `Sem saldo para a folha (${formatSalary(totalCents)}). A equipe para de trabalhar até receber.` };
    return { ok: true, totalCents, count: active.length };
  }

  getSnapshot() {
    return Object.values(STAFF_ROLES).map((role) => ({
      ...role,
      hired: this.getAll(role.id).length > 0,
      max: this.getMax(role.id),
      canHire: this.canHireMore(role.id),
      people: this.getAll(role.id).map((person) => ({ ...person, ...this.levelOf(person), next: role.levels[person.level] || null, needsOven: this.ovenNeeded(person) })),
    }));
  }
}

export { STAFF_ROLES };
