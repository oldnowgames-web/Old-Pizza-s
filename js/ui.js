import { FEATURES } from './features.js';
import { gameAudio } from './audio.js';
import { setupComputer, openProgram, showDesktop } from './computer.js';
import { ingredientThumbnails } from './thumbnails.js';
export class GameUI {
  constructor() {
    this.loading = document.querySelector('#loading-screen');
    this.loadingProgress = document.querySelector('#loading-progress');
    this.start = document.querySelector('#start-screen');
    this.tutorialCoach = document.querySelector('#tutorial-coach');
    this.tutorialCounter = document.querySelector('#tutorial-coach-counter');
    this.tutorialProgress = document.querySelector('#tutorial-coach-progress-fill');
    this.tutorialIcon = document.querySelector('#tutorial-coach-icon');
    this.tutorialKicker = document.querySelector('#tutorial-coach-kicker');
    this.tutorialTitle = document.querySelector('#tutorial-coach-title');
    this.tutorialDescription = document.querySelector('#tutorial-coach-description');
    this.tutorialTask = document.querySelector('#tutorial-coach-task');
    this.tutorialHint = document.querySelector('#tutorial-coach-hint');
    this.tutorialExitButton = document.querySelector('#tutorial-coach-exit-button');
    this.tutorialGroup = document.querySelector('#tutorial-coach-group');
    this.tutorialKeys = document.querySelector('#tutorial-coach-keys');
    this.tutorialStep = document.querySelector('#tutorial-coach-step');
    this.tutorialMarker = document.querySelector('#tutorial-marker');
    this.tutorialMarkerLabel = document.querySelector('#tutorial-marker-label');
    this.hudStatus = document.querySelector('#hud-status');
    this.hudStatusText = document.querySelector('#hud-status-text');
    this.tutorialHighlighted = null;
    this.tutorialFlashTimeout = null;
    this.skipArmTimeout = null;
    this.pause = document.querySelector('#pause-screen');
    this.pauseCard = document.querySelector('.pause-card');
    this.hud = document.querySelector('#hud');
    this.crosshair = document.querySelector('#crosshair');
    this.prompt = document.querySelector('#interaction-prompt');
    this.title = document.querySelector('#interaction-title');
    this.keyHint = document.querySelector('.key-hint');
    this.subtitle = document.querySelector('#interaction-subtitle');
    this.toast = document.querySelector('#toast');
    this.pauseMainView = document.querySelector('#pause-main-view');
    this.controlsMenuView = document.querySelector('#controls-menu-view');
    this.pizzaPanel = document.querySelector('#pizza-progress-panel');
    this.ovenPanel = document.querySelector('#oven-panel');
    this.finishingPanel = document.querySelector('#finishing-panel');
    this.orderPanel = document.querySelector('#order-panel');
    this.orderResult = document.querySelector('#order-result');
    this.financeScreen = document.querySelector('#finance-screen');
    this.managementScreen = document.querySelector('#management-screen');
    this.managementContent = document.querySelector('#management-content');
    this.managementNotice = document.querySelector('#management-notice');
    this.managementTab = 'overview';
    this.managementSupplier = 'express';
    setupComputer(this.managementScreen);
    this.financeNotice = document.querySelector('#finance-notice');
    this.hudBalance = document.querySelector('#hud-balance');
    this.hudReputation = document.querySelector('#hud-reputation');
    this.hudDay = document.querySelector('#hud-day');
    this.hudTime = document.querySelector('#hud-time');
    this.hudPeriod = document.querySelector('#hud-period');
    this.financeValues = {
      balance: document.querySelector('#finance-balance'),
      sales: document.querySelector('#finance-sales'),
      tips: document.querySelector('#finance-tips'),
      ingredients: document.querySelector('#finance-ingredients'),
      expenses: document.querySelector('#finance-expenses'),
      profit: document.querySelector('#finance-profit'),
      lifetimeProfit: document.querySelector('#finance-lifetime-profit'),
      reputation: document.querySelector('#finance-reputation'),
      rating: document.querySelector('#finance-rating'),
      orders: document.querySelector('#finance-orders'),
      topRecipe: document.querySelector('#finance-top-recipe'),
      day: document.querySelector('#finance-day-label'),
      salesList: document.querySelector('#finance-sales-list'),
      expenseList: document.querySelector('#finance-expense-list'),
      reportsList: document.querySelector('#finance-reports-list'),
      reputationHistory: document.querySelector('#finance-reputation-history'),
    };
    this.orderPanelVisible = false;
    this.orderResultVisible = false;
    this.orderValues = {
      number: document.querySelector('#order-number'),
      status: document.querySelector('#order-status'),
      title: document.querySelector('#order-title'),
      price: document.querySelector('#order-price'),
      quantity: document.querySelector('#order-quantity'),
      ingredients: document.querySelector('#order-ingredients'),
      timer: document.querySelector('#order-timer'),
      patience: document.querySelector('#order-patience-bar'),
      patienceLabel: document.querySelector('#order-patience-label'),
      queue: document.querySelector('#order-queue-count'),
    };
    this.resultValues = {
      stars: document.querySelector('#result-stars'),
      mood: document.querySelector('#result-mood'),
      stats: document.querySelector('#result-stats'),
      notes: document.querySelector('#result-notes'),
    };
    this.orderResultTimeout = null;
    this.finishingPanelVisible = false;
    this.finishValues = {
      status: document.querySelector('#finish-status'),
      slices: document.querySelector('#finish-slices'),
      cuts: document.querySelector('#finish-cuts'),
      cutsBar: document.querySelector('#finish-cuts-bar'),
      packed: document.querySelector('#finish-packed'),
      packedBar: document.querySelector('#finish-packed-bar'),
      help: document.querySelector('#finish-help'),
    };
    this.ovenPanelVisible = false;
    this.progressValues = {
      rolled: document.querySelector('#progress-rolled'),
      sauce: document.querySelector('#progress-sauce'),
      cheese: document.querySelector('#progress-cheese'),
      toppings: document.querySelector('#progress-toppings'),
    };
    this.progressBars = {
      rolled: document.querySelector('#bar-rolled'),
      sauce: document.querySelector('#bar-sauce'),
      cheese: document.querySelector('#bar-cheese'),
      toppings: document.querySelector('#bar-toppings'),
    };
    this.ovenValues = {
      state: document.querySelector('#oven-state'),
      target: document.querySelector('#oven-temp-target'),
      current: document.querySelector('#oven-temp-current'),
      timer: document.querySelector('#oven-timer'),
      door: document.querySelector('#oven-door-status'),
      bar: document.querySelector('#oven-progress-bar'),
    };
    this.error = document.querySelector('#error-screen');
    this.errorMessage = document.querySelector('#error-message');
    this.toastTimeout = null;
  }

  setCrosshairActive(active) {
    const next = Boolean(active);
    if (this._crosshairActive === next) return;
    this._crosshairActive = next;
    this.crosshair?.classList.toggle('active', next);
  }

  setLoading(value) { this.loadingProgress.style.width = `${value}%`; }
  // summary: resumo do save (ou null); freshGame: página recarregada após "Novo jogo".
  showStart({ summary = null, freshGame = false } = {}) {
    this.loading.classList.add('hidden');
    this.start.classList.remove('hidden');
    const menu = document.querySelector('#start-menu-view');
    const ready = document.querySelector('#start-ready-view');
    menu?.classList.toggle('hidden', freshGame);
    ready?.classList.toggle('hidden', !freshGame);
    const button = document.querySelector('#continue-button');
    const text = document.querySelector('#continue-summary');
    if (button) button.disabled = !summary;
    if (text) {
      text.textContent = summary
        ? `Dia ${summary.day} · ${summary.balance} · ★ ${summary.score}/100${summary.tutorialDone ? '' : ' · tutorial pendente'}`
        : 'Nenhum jogo salvo';
    }
  }
  openNewGameWarning(summary) {
    const list = document.querySelector('#new-game-summary');
    if (list) {
      list.replaceChildren(...(summary ? [`📅 Dia ${summary.day}`, `💰 Saldo ${summary.balance}`, `⭐ Reputação ${summary.score}/100`] : []).map((text) => {
        const item = document.createElement('li');
        item.textContent = text;
        return item;
      }));
    }
    document.querySelector('#new-game-modal')?.classList.remove('hidden');
    document.querySelector('#new-game-cancel')?.focus();
  }
  closeNewGameWarning() { document.querySelector('#new-game-modal')?.classList.add('hidden'); }
  hasCompletedTutorial() {
    try { return localStorage.getItem('pizzaMaster3D.tutorial.v2') === 'completed'; }
    catch { return false; }
  }
  markTutorialCompleted() {
    try { localStorage.setItem('pizzaMaster3D.tutorial.v2', 'completed'); }
    catch (error) { console.warn('Não foi possível salvar a conclusão do tutorial.', error); }
  }
  renderTutorialGuide(data) {
    if (!data || !this.tutorialCoach) return;
    this.tutorialCoach.classList.remove('hidden');
    if (this.tutorialCounter) this.tutorialCounter.textContent = data.counter || '';
    if (this.tutorialProgress) this.tutorialProgress.style.width = `${Math.max(0, Math.min(100, Number(data.progress) || 0))}%`;
    if (this.tutorialIcon) this.tutorialIcon.textContent = data.icon || '🍕';
    if (this.tutorialKicker) this.tutorialKicker.textContent = data.kicker || 'TUTORIAL PRÁTICO';
    if (this.tutorialGroup) this.tutorialGroup.textContent = data.group || '';
    if (this.tutorialTitle) this.tutorialTitle.textContent = data.title || '';
    if (this.tutorialDescription) this.tutorialDescription.textContent = data.description || '';
    if (this.tutorialTask) this.tutorialTask.textContent = data.task || '';
    if (this.tutorialHint) {
      const text = this.tutorialHint.querySelector('span');
      if (text) text.textContent = data.hint || '';
      this.tutorialHint.classList.toggle('hidden', !data.hint);
    }
    if (this.tutorialKeys) {
      this.tutorialKeys.replaceChildren(...(data.keys || []).map((key) => {
        const cap = document.createElement('kbd');
        cap.textContent = key;
        return cap;
      }));
    }
    if (this.tutorialExitButton) {
      this.disarmTutorialSkip();
      this.tutorialExitButton.textContent = data.complete ? 'CONCLUIR' : 'PULAR TUTORIAL';
      this.tutorialExitButton.dataset.complete = data.complete ? 'true' : 'false';
    }
    this.tutorialCoach.classList.toggle('tutorial-complete', Boolean(data.complete));
    // Reinicia a animação de entrada a cada novo passo e mostra o selo de etapa concluída.
    if (this.tutorialStep) {
      this.tutorialStep.classList.remove('is-entering');
      void this.tutorialStep.offsetWidth;
      this.tutorialStep.classList.add('is-entering');
    }
    if (data.flash) {
      this.tutorialCoach.classList.add('is-flashing');
      clearTimeout(this.tutorialFlashTimeout);
      this.tutorialFlashTimeout = setTimeout(() => this.tutorialCoach?.classList.remove('is-flashing'), 1400);
    }
  }
  hideTutorialGuide() {
    this.tutorialCoach?.classList.add('hidden');
    this.setTutorialHighlight(null);
    this.setTutorialMarker(null);
  }
  // Confirmação em dois cliques para o botão de pular, evitando pulos acidentais.
  armTutorialSkip() {
    const button = this.tutorialExitButton;
    if (!button) return;
    button.classList.add('is-armed');
    button.textContent = 'CLIQUE DE NOVO PARA PULAR';
    clearTimeout(this.skipArmTimeout);
    this.skipArmTimeout = setTimeout(() => this.disarmTutorialSkip(), 4000);
  }
  disarmTutorialSkip() {
    clearTimeout(this.skipArmTimeout);
    const button = this.tutorialExitButton;
    if (!button) return;
    button.classList.remove('is-armed');
    if (button.dataset.complete !== 'true') button.textContent = 'PULAR TUTORIAL';
  }
  isTutorialSkipArmed() {
    return Boolean(this.tutorialExitButton?.classList.contains('is-armed'));
  }
  setTutorialHighlight(selector) {
    if (this.tutorialHighlighted?.selector === selector) return;
    this.tutorialHighlighted?.element?.classList.remove('tutorial-highlight');
    this.tutorialHighlighted = null;
    if (!selector) return;
    const element = document.querySelector(selector);
    if (!element) return;
    element.classList.add('tutorial-highlight');
    this.tutorialHighlighted = { selector, element };
  }
  // position: { x, y, behind, label } em pixels da tela, ou null para esconder.
  setTutorialMarker(position) {
    const marker = this.tutorialMarker;
    if (!marker) return;
    if (!position) { marker.classList.add('hidden'); return; }
    marker.classList.remove('hidden');
    marker.style.transform = `translate(${position.x}px, ${position.y}px)`;
    marker.classList.toggle('is-edge', Boolean(position.edge));
    marker.style.setProperty('--marker-angle', `${position.angle || 0}rad`);
    if (this.tutorialMarkerLabel && this.tutorialMarkerLabel.textContent !== position.label) {
      this.tutorialMarkerLabel.textContent = position.label || '';
    }
  }
  isAdminPanelOpen() {
    const open = (el) => Boolean(el && !el.classList.contains('hidden'));
    return open(this.financeScreen) || open(this.managementScreen);
  }
  // Com os painéis financeiro/administrativo abertos, o guia vira uma faixa compacta no topo
  // para não cobrir botões como CONFIRMAR COMPRA.
  setTutorialDocked(docked) {
    this.tutorialCoach?.classList.toggle('is-docked', Boolean(docked));
  }
  isOvenPanelVisible() {
    const panel = document.querySelector('#oven-panel');
    return Boolean(panel && !panel.classList.contains('hidden'));
  }
  setTutorialShifted(shifted) {
    this.tutorialCoach?.classList.toggle('is-shifted', Boolean(shifted));
  }
  setStoreStatus(mode) {
    if (!this.hudStatus) return;
    const labels = { open: 'PIZZARIA ABERTA', closed: 'PIZZARIA FECHADA', training: 'FECHADA · TREINAMENTO' };
    this.hudStatus.classList.toggle('is-open', mode === 'open');
    this.hudStatus.classList.toggle('is-closed', mode !== 'open');
    if (this.hudStatusText) this.hudStatusText.textContent = labels[mode] || labels.open;
  }
  enterGame() {
    this.start.classList.add('hidden');
    this.pause.classList.add('hidden');
    this.financeScreen?.classList.add('hidden');
    this.managementScreen?.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.crosshair.classList.remove('hidden');
    this.pizzaPanel?.classList.remove('hidden');
    this.ovenPanel?.classList.toggle('hidden', !this.ovenPanelVisible);
    this.finishingPanel?.classList.toggle('hidden', !this.finishingPanelVisible);
    this.orderPanel?.classList.toggle('hidden', !this.orderPanelVisible);
    this.orderResult?.classList.toggle('hidden', !this.orderResultVisible);
  }
  pauseGame() {
    this.showPauseMenu();
    this.pause.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.crosshair.classList.add('hidden');
    this.pizzaPanel?.classList.add('hidden');
    this.ovenPanel?.classList.add('hidden');
    this.finishingPanel?.classList.add('hidden');
    this.orderPanel?.classList.add('hidden');
    this.orderResult?.classList.add('hidden');
    this.financeScreen?.classList.add('hidden');
    this.managementScreen?.classList.add('hidden');
    this.hideInteraction();
  }
  showPauseMenu() {
    this.pauseCard?.classList.remove('controls-open');
    this.pauseMainView?.classList.remove('hidden');
    this.controlsMenuView?.classList.add('hidden');
  }
  showControlsMenu() {
    this.pauseCard?.classList.add('controls-open');
    this.pauseMainView?.classList.add('hidden');
    this.controlsMenuView?.classList.remove('hidden');
  }
  resumeGame() {
    this.pause.classList.add('hidden');
    this.financeScreen?.classList.add('hidden');
    this.managementScreen?.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.crosshair.classList.remove('hidden');
    this.pizzaPanel?.classList.remove('hidden');
    this.ovenPanel?.classList.toggle('hidden', !this.ovenPanelVisible);
    this.finishingPanel?.classList.toggle('hidden', !this.finishingPanelVisible);
    this.orderPanel?.classList.toggle('hidden', !this.orderPanelVisible);
    this.orderResult?.classList.toggle('hidden', !this.orderResultVisible);
  }
  updateOrderPanel(data) {
    this.orderPanelVisible = Boolean(data);
    this.orderPanel?.classList.toggle('hidden', !this.orderPanelVisible || !this.pause?.classList.contains('hidden'));
    if (!data) { this._renderedOrderId = null; return; }
    const v = this.orderValues;
    if (!v.number) return;
    v.number.textContent = `PEDIDO #${data.number}`;
    v.status.textContent = data.status || 'AGUARDANDO PREPARO';
    v.title.textContent = data.title || 'Pizza';
    if (v.price) v.price.textContent = formatMoney(data.priceCents || 0);
    v.quantity.textContent = `${data.ingredients.length} itens`;
    if (this._renderedOrderId !== data.id) {
      v.ingredients.replaceChildren();
      for (const ingredient of data.ingredients) {
      const row = document.createElement('div');
      row.className = 'order-ingredient';
      const icon = document.createElement('span');
      icon.className = 'order-ingredient-icon';
      icon.textContent = ingredient.icon || '•';
      const name = document.createElement('span');
      name.className = 'order-ingredient-name';
      name.textContent = ingredient.name;
      const quantity = document.createElement('b');
      quantity.textContent = `×${ingredient.quantity || 1}`;
      row.append(icon, name, quantity);
        v.ingredients.append(row);
      }
      this._renderedOrderId = data.id;
    }
    v.timer.textContent = formatTime(data.elapsed);
    const ratio = data.patienceMax > 0 ? Math.max(0, Math.min(1, data.patience / data.patienceMax)) : 0;
    v.patience.style.width = `${ratio * 100}%`;
    v.patience.classList.toggle('warning', ratio <= .55 && ratio > .25);
    v.patience.classList.toggle('danger', ratio <= .25);
    v.patienceLabel.textContent = ratio > .55 ? 'CLIENTE PACIENTE' : ratio > .25 ? 'COMEÇANDO A IMPACIENTAR' : 'CLIENTE MUITO IMPACIENTE';
    v.queue.textContent = data.queueCount ? `FILA: ${data.queueCount}` : 'EM ATENDIMENTO';
  }
  showOrderResult(result) {
    if (!result || !this.orderResult) return;
    clearTimeout(this.orderResultTimeout);
    this.orderResultVisible = true;
    this.orderResult.classList.remove('hidden');
    this.resultValues.stars.textContent = `${'★'.repeat(result.stars)}${'☆'.repeat(5 - result.stars)}`;
    this.resultValues.mood.textContent = result.mood || 'Pedido concluído.';
    this.resultValues.stats.replaceChildren();
    for (const stat of result.stats || []) {
      const row = document.createElement('div');
      row.className = 'result-stat';
      const label = document.createElement('span');
      label.textContent = stat.label;
      const value = document.createElement('strong');
      value.textContent = stat.value;
      row.append(label, value);
      this.resultValues.stats.append(row);
    }
    const notes = [];
    if (result.missing?.length) notes.push(`Faltou: ${result.missing.join(', ')}`);
    if (result.extras?.length) notes.push(`Extras: ${result.extras.join(', ')}`);
    if (result.financial) {
      notes.push(`Recebido ${formatMoney(result.financial.saleCents)} · Gorjeta ${formatMoney(result.financial.tipCents)} · Ingredientes ${formatMoney(result.financial.ingredientCostCents)}`);
    }
    if (result.reputation) notes.push(`Reputação: ${Math.round(result.reputation.score)}/100`);
    this.resultValues.notes.textContent = notes.join(' · ');
    this.orderResultTimeout = setTimeout(() => {
      this.orderResultVisible = false;
      this.orderResult.classList.add('hidden');
    }, 5200);
  }

  updateEconomyHUD(data) {
    if (!data) return;
    const economy = data.economy || data;
    const reputation = data.reputation || economy.reputation || null;
    if (this.hudBalance) this.hudBalance.textContent = formatMoney(economy.balanceCents || 0);
    if (this.hudReputation && reputation) {
      const stars = reputation.starsText || '☆☆☆☆☆';
      this.hudReputation.textContent = `${stars} ${Math.round(reputation.score || 0)}/100`;
    }
    if (this.hudDay && !this._gameClockSnapshot) this.hudDay.textContent = `DIA ${String(economy.dayNumber || 1).padStart(2, '0')}`;
  }

  updateGameClock(snapshot) {
    if (!snapshot) return;
    const dayText = `DIA ${String(snapshot.dayNumber || 1).padStart(2, '0')} · ${snapshot.weekday || ''}`;
    if (this.hudDay && this.hudDay.textContent !== dayText) this.hudDay.textContent = dayText;
    if (this.hudTime && this.hudTime.textContent !== snapshot.timeText) this.hudTime.textContent = snapshot.timeText;
    if (this.hudPeriod && this.hudPeriod.textContent !== snapshot.period) this.hudPeriod.textContent = snapshot.period;
    this._gameClockSnapshot = snapshot;
  }

  openFinancePanel(data) {
    this.renderFinancePanel(data);
    this.pause?.classList.add('hidden');
    this.financeScreen?.classList.remove('hidden');
  }

  closeFinancePanel() {
    this.financeScreen?.classList.add('hidden');
    this.pause?.classList.remove('hidden');
    this.showPauseMenu();
  }

  openManagementPanel(data, tab = 'overview') {
    this.pause?.classList.add('hidden');
    this.financeScreen?.classList.add('hidden');
    this.managementScreen?.classList.remove('hidden');
    this.applyDevice(this.nextDevice || 'pc');
    this.nextDevice = null;
    this.ingredientArt ||= ingredientThumbnails();
    this.renderManagementPanel(data, tab);
    if (this.managementScreen?.dataset.device === 'pc') {
      // O computador abre na área de trabalho, como um PC de verdade.
      showDesktop(this.managementScreen, { day: this.hudDay?.textContent, time: this.hudTime?.textContent });
      if (tab !== 'overview') openProgram(this.managementScreen, this.managementTab);
    }
  }

  // Cada ponto de acesso (computador, estoque, geladeira) tem visual e abas próprios.
  applyDevice(device) {
    const screen = this.managementScreen;
    if (!screen) return;
    const [icon, kicker, title, tabs] = {
      pc: ['🖥️', 'COMPUTADOR DA PIZZARIA', 'ADMINISTRAÇÃO DA PIZZARIA', null],
      stock: ['📦', 'DEPÓSITO', 'PRATELEIRAS DE ESTOQUE', ['inventory', 'suppliers']],
      fridge: ['❄️', 'ARMAZENAMENTO REFRIGERADO', 'GELADEIRA E FREEZER', ['inventory', 'suppliers']],
    }[device];
    screen.dataset.device = device;
    screen.querySelector('.finance-brand > span').textContent = icon;
    screen.querySelector('.finance-brand small').textContent = kicker;
    screen.querySelector('#management-title').textContent = title;
    screen.querySelectorAll('[data-management-tab]').forEach((button) => {
      const off = button.dataset.managementTab === 'customization' && !FEATURES.decorationShop;
      button.classList.toggle('hidden', off || (Boolean(tabs) && !tabs.includes(button.dataset.managementTab)));
    });
  }

  closeManagementPanel() {
    this.managementScreen?.classList.add('hidden');
    this.pause?.classList.remove('hidden');
    this.showPauseMenu();
  }

  setManagementNotice(message) {
    if (this.managementNotice) this.managementNotice.textContent = message || '';
  }

  renderManagementPanel(data, tab = this.managementTab) {
    if (!data || !this.managementContent) return;
    const allowed = ['overview', 'inventory', 'suppliers', 'equipment', 'staff'];
    if (FEATURES.decorationShop) allowed.push('customization');
    this.managementTab = allowed.includes(tab) ? tab : 'overview';
    document.querySelectorAll('[data-management-tab]').forEach((button) => {
      button.classList.toggle('active', button.dataset.managementTab === this.managementTab);
    });
    const economy = data.economy || {};
    const shift = economy.currentShift || {};
    const inventory = data.inventory || [];
    const lowStock = data.lowStock || [];
    const deliveries = data.deliveries || [];
    const money = formatMoney;
    const safe = escapeHtml;

    // Retrato do modelo 3D usado no jogo; o emoji fica só se o navegador não renderizar.
    const art = (item) => (this.ingredientArt?.[item.id]
      ? `<img class="ingredient-art" src="${this.ingredientArt[item.id]}" alt="">`
      : safe(item.icon));
    if (this.managementTab === 'overview') {
      const ready = deliveries.filter((delivery) => delivery.status === 'READY').length;
      const transit = deliveries.filter((delivery) => delivery.status === 'IN_TRANSIT').length;
      const staffCount = (data.staff || []).reduce((sum, role) => sum + role.people.length, 0);
      const conditionAverage = (data.equipment || []).length
        ? Math.round(data.equipment.reduce((sum, item) => sum + item.condition, 0) / data.equipment.length)
        : 100;
      const alerts = [];
      if (lowStock.length) alerts.push(`<div class="management-alert warning"><b>⚠ Estoque baixo</b><span>${lowStock.map((item) => safe(item.name)).join(', ')}</span></div>`);
      if (ready) alerts.push(`<div class="management-alert ready"><b>📦 ${ready} entrega(s) aguardando</b><span>Vá até as caixas na frente da pizzaria e pressione E para guardar as mercadorias.</span></div>`);
      if (!alerts.length) alerts.push('<div class="management-alert good"><b>✓ Operação estável</b><span>Nenhum alerta importante no momento.</span></div>');
      const deliveryRows = deliveries.slice(0, 5).map((delivery) => {
        const status = delivery.status === 'READY' ? 'PRONTA PARA RECEBER' : delivery.status === 'RECEIVED' ? 'RECEBIDA' : 'EM TRANSPORTE';
        const detail = delivery.items.map((line) => `${safe(line.ingredientName)} · ${line.quantityGrams} g`).join(' / ');
        const time = delivery.status === 'IN_TRANSIT' ? `${Math.ceil(delivery.remainingSeconds || 0)} s` : status;
        return `<div class="management-list-row"><div><b>${safe(delivery.supplierName || 'Fornecedor')}</b><small>${detail}</small></div><strong>${safe(time)}</strong></div>`;
      }).join('') || '<p class="management-empty">Nenhuma compra realizada ainda.</p>';
      this.managementContent.innerHTML = `
        <section class="management-stat-grid">
          <article class="management-stat highlight"><small>SALDO DA PIZZARIA</small><strong>${money(data.balanceCents || 0)}</strong></article>
          <article class="management-stat"><small>REPUTAÇÃO</small><strong>${Math.round(data.reputation || 0)}/100</strong></article>
          <article class="management-stat"><small>INGREDIENTES NO ESTOQUE</small><strong>${(data.stockTotalGrams || 0).toLocaleString('pt-BR')} g</strong></article>
          <article class="management-stat"><small>FUNCIONÁRIOS ATIVOS</small><strong>${staffCount} / 6</strong></article>
          <article class="management-stat"><small>ENTREGAS EM ANDAMENTO</small><strong>${transit}</strong></article>
          <article class="management-stat"><small>CONDIÇÃO DOS EQUIPAMENTOS</small><strong>${conditionAverage}%</strong></article>
        </section>
        <div class="management-columns">
          <section class="management-section"><header><div><small>ATENÇÃO À OPERAÇÃO</small><h3>ALERTAS</h3></div><span>🔔</span></header><div class="management-alert-list">${alerts.join('')}</div></section>
          <section class="management-section"><header><div><small>FORNECIMENTO</small><h3>COMPRAS E ENTREGAS</h3></div><span>🚚</span></header><div class="management-list">${deliveryRows}</div></section>
        </div>
        <div class="management-note-strip"><span>VENDAS NO EXPEDIENTE</span><b>${money(shift.salesCents || 0)}</b><span>·</span><span>LUCRO ATUAL</span><b class="${(shift.profitCents || 0) < 0 ? 'negative' : 'positive'}">${money(shift.profitCents || 0)}</b></div>`;
    } else if (this.managementTab === 'inventory') {
      const rows = inventory.map((item) => {
        const pct = Math.max(0, Math.min(100, item.ratio * 100));
        const state = item.empty ? 'ESGOTADO' : item.lowStock ? 'ESTOQUE BAIXO' : 'DISPONÍVEL';
        const statusClass = item.empty ? 'danger' : item.lowStock ? 'warning' : 'good';
        return `<article class="inventory-row"><div class="inventory-row-top"><div class="inventory-name"><span>${art(item)}</span><div><b>${safe(item.name)}</b><small>${safe(item.qualityLabel)} · ${money(item.averageCostCentsPer100g || 0)} / 100 g</small></div></div><span class="inventory-status ${statusClass}">${state}</span></div><div class="inventory-quantity"><strong>${Math.round(item.quantityGrams).toLocaleString('pt-BR')} g</strong><span>Mínimo ${Math.round(item.minimumGrams)} g · Capacidade ${Math.round(item.capacityGrams).toLocaleString('pt-BR')} g</span></div><div class="inventory-track"><i style="width:${pct}%"></i></div><small class="inventory-reserved">Reservado em entregas: ${Math.round(item.reservedGrams || 0)} g · Espaço livre: ${Math.round(item.availableCapacityGrams || 0)} g</small></article>`;
      }).join('');
      this.managementContent.innerHTML = `<div class="management-section-intro"><div><small>ARMAZENAMENTO DA COZINHA</small><h3>ESTOQUE DE INGREDIENTES</h3></div><p>Os ingredientes são descontados conforme molho, muçarela e coberturas são realmente aplicados na pizza.</p></div><div class="inventory-grid">${rows}</div>`;
    } else if (this.managementTab === 'suppliers') {
      const suppliers = data.suppliers || [];
      const selected = suppliers.find((supplier) => supplier.id === this.managementSupplier) || suppliers[0];
      if (selected) this.managementSupplier = selected.id;
      const supplierButtons = suppliers.map((supplier) => `<button class="supplier-choice ${selected?.id === supplier.id ? 'active' : ''}" data-action="select-supplier" data-supplier="${safe(supplier.id)}"><b>${safe(supplier.name)}</b><small>${safe(supplier.quality)} · mínimo ${supplier.minimumPacks} pacote(s)</small></button>`).join('');
      const products = selected?.products || [];
      const productRows = products.map((item) => `<div class="supplier-product"><div class="supplier-product-name"><span>${art(item)}</span><div><b>${safe(item.name)}</b><small>${item.packGrams} g por pacote · ${money(item.priceCents)} / pacote</small></div></div><div class="supplier-product-buy"><label class="supplier-pack-label">Pacotes<input type="number" min="0" max="20" step="1" value="0" aria-label="Pacotes de ${safe(item.name)}" data-pack-count="${safe(item.id)}"></label><b data-buy-total="${safe(item.id)}">Subtotal: ${money(0)}</b></div><small class="supplier-capacity">Espaço disponível: ${Math.floor(item.availableCapacityGrams)} g · Qualidade recebida: ${safe(selected.quality)}</small></div>`).join('');
      const deliveryRows = deliveries.map((delivery) => {
        const status = delivery.status === 'READY' ? 'PRONTA PARA RECEBER' : delivery.status === 'RECEIVED' ? 'RECEBIDA' : `EM TRANSPORTE · ${Math.ceil(delivery.remainingSeconds || 0)} s`;
        const itemText = delivery.items.map((item) => `${safe(item.ingredientName)} · ${item.quantityGrams} g`).join(' / ');
        return `<div class="management-list-row"><div><b>${safe(delivery.supplierName)}</b><small>${itemText}</small></div><strong>${safe(status)}</strong></div>`;
      }).join('') || '<p class="management-empty">As compras e seus prazos aparecerão aqui.</p>';
      this.managementContent.innerHTML = `<div class="management-section-intro"><div><small>REPOSIÇÃO DE MERCADORIAS</small><h3>ESCOLHA UM FORNECEDOR</h3></div><p>O pagamento ocorre ao confirmar a compra. O estoque só aumenta depois que a entrega chega e é recebida na pizzaria.</p></div><div class="supplier-choice-grid">${supplierButtons}</div><div class="supplier-detail"><div class="supplier-detail-heading"><div><small>FORNECEDOR SELECIONADO</small><h3>${safe(selected?.name || 'Fornecedor')}</h3><p>${safe(selected?.description || '')}</p></div><div class="supplier-detail-meta"><span>Entrega: <b>${selected?.deliverySeconds || 0} s</b></span><span>Qualidade: <b>${safe(selected?.quality || 'Padrão')}</b></span><span>Compra mínima: <b>${selected?.minimumPacks || 1} pacote(s)</b></span></div></div><div class="supplier-products-grid">${productRows}</div><div class="supplier-order-summary"><div><small>RESUMO DO PEDIDO</small><strong data-order-total>Total: ${money(0)}</strong><span data-order-message>Selecione as quantidades dos ingredientes. Mínimo ${selected?.minimumPacks || 1} pacote(s) por item escolhido.</span></div><button class="small-admin-button" data-action="purchase-order" data-supplier="${safe(selected?.id || '')}" disabled>CONFIRMAR COMPRA</button></div></div><section class="management-section delivery-history-section"><header><div><small>ACOMPANHAMENTO</small><h3>ENTREGAS E PEDIDOS DE COMPRA</h3></div><span>📦</span></header><div class="management-list">${deliveryRows}</div></section>`;
    } else if (this.managementTab === 'equipment') {
      const rows = (data.equipment || []).map((item) => {
        const condition = Math.max(0, Math.min(100, item.condition));
        const status = condition < 35 ? 'Precisa de atenção' : condition < 65 ? 'Desgaste moderado' : 'Em boas condições';
        return `<article class="equipment-card"><div class="equipment-card-heading"><span>${safe(item.icon)}</span><div><small>${safe(item.name)}</small><h3>${safe(item.current.name)}</h3></div><b>NÍVEL ${item.level}</b></div><p>${safe(item.current.description)}</p><div class="equipment-condition"><div><span>Condição</span><b>${Math.round(condition)}% · ${status}</b></div><div class="inventory-track"><i style="width:${condition}%"></i></div></div><div class="equipment-actions">${item.next ? `<button class="small-admin-button" data-action="upgrade" data-equipment="${safe(item.id)}">MELHORAR · ${money(item.next.priceCents)}</button>` : '<span class="equipment-maxed">NÍVEL MÁXIMO</span>'}<button class="small-admin-button secondary" data-action="repair" data-equipment="${safe(item.id)}" ${item.repairCents ? '' : 'disabled'}>MANUTENÇÃO · ${money(item.repairCents)}</button></div></article>`;
      }).join('');
      this.managementContent.innerHTML = `<div class="management-section-intro"><div><small>INVESTIMENTOS OPERACIONAIS</small><h3>EQUIPAMENTOS E MANUTENÇÃO</h3></div><p>Melhorias alteram a eficiência do preparo, a capacidade de armazenamento e a aparência dos equipamentos. O uso provoca desgaste gradual.</p></div><div class="equipment-grid">${rows}</div>`;
    } else if (this.managementTab === 'staff') {
      const rows = (data.staff || []).map((role) => {
        const people = role.people.map((person) => `<div class="staff-person"><div class="staff-card-meta"><b>${safe(person.name)} · nível ${person.level}/${role.levels.length}</b><b>${money(person.salaryCents)}/dia</b></div><div class="staff-card-meta"><span>${role.id === 'pizzaiolo' ? ['Massa e molho na hora', 'Massa, molho e queijo na hora', `Sozinho: ${person.seconds} s`, `Sozinho: ${person.seconds} s`][person.level - 1] : `age em ${person.seconds} s`}</span><span>${person.next ? `experiência ${Math.min(person.done, person.next.work)}/${person.next.work}` : 'nível máximo'}</span></div>${person.next ? `<button class="small-admin-button full-width" data-action="staff-upgrade" data-id="${safe(person.id)}" ${person.done < person.next.work || person.needsOven ? 'disabled' : ''}>${person.needsOven ? 'AMPLIE O FORNO ABAIXO' : `MELHORAR · ${money(person.next.upgradeCents)}`}</button>` : ''}</div>`).join('');
        return `<article class="staff-card"><div class="staff-card-heading"><span>${safe(role.icon)}</span><div><small>${role.people.length}/${role.max} CONTRATADOS</small><h3>${safe(role.name)}</h3></div></div><p>${safe(role.description)}</p>${people}${role.canHire ? `<button class="small-admin-button full-width" data-action="hire" data-role="${safe(role.id)}">CONTRATAR · ${money(role.levels[0].salaryCents)}/dia</button>` : ''}${role.hired ? `<button class="small-admin-button secondary full-width" data-action="dismiss" data-role="${safe(role.id)}">DEMITIR ÚLTIMO</button>` : ''}</article>`;
      }).join('');
      const slots = data.ovenSlots || 1;
      const goal = data.ovenGoal;
      this.managementContent.innerHTML = `<div class="management-section-intro"><div><small>EQUIPE DA PIZZARIA</small><h3>FUNCIONÁRIOS</h3></div>${data.salaryDebtCents ? `<div class="management-alert warning"><b>⚠ Equipe parada</b><span>Salários atrasados: ${money(data.salaryDebtCents)}. O pagamento é automático quando houver saldo.</span></div>` : ''}<p>As diárias são cobradas automaticamente no fim do dia. Demitir também cobra a diária. Só é possível ter um funcionário por cargo.</p></div><div class="staff-grid">${rows}</div>`;
    } else {
      const decorations = (data.decorations || []).map((item) => `<article class="decoration-card"><span>${safe(item.icon)}</span><div><b>${safe(item.name)}</b><small>${safe(item.description)}</small></div><button class="small-admin-button ${item.purchased ? 'secondary' : ''}" data-action="decoration" data-decoration="${safe(item.id)}" ${item.purchased ? 'disabled' : ''}>${item.purchased ? 'INSTALADO' : `COMPRAR · ${money(item.priceCents)}`}</button></article>`).join('');
      const expansions = (data.expansions || []).map((item) => `<article class="expansion-card"><div><b>${safe(item.name)}</b><small>${safe(item.description)}</small></div><strong>${money(item.priceCents)}</strong><span>PLANEJADA PARA PRÓXIMAS ATUALIZAÇÕES</span></article>`).join('');
      this.managementContent.innerHTML = `<div class="management-section-intro"><div><small>IDENTIDADE DO ESTABELECIMENTO</small><h3>PERSONALIZAÇÃO VISUAL</h3></div><p>As decorações adquiridas são instaladas no ambiente 3D e permanecem salvas entre sessões.</p></div><div class="decoration-grid">${decorations}</div><section class="management-section expansion-section"><header><div><small>PLANEJAMENTO</small><h3>EXPANSÕES FUTURAS</h3></div><span>🏗️</span></header><div class="expansion-grid">${expansions}</div></section>`;
    }
  }

  renderFinancePanel(data) {
    if (!data) return;
    const economy = data.economy || data;
    const reputation = data.reputation || economy.reputation || {};
    const shift = economy.currentShift || {};
    const lifetime = economy.lifetime || {};
    const v = this.financeValues;
    const netProfit = Number(shift.profitCents) || 0;
    const lifetimeProfit = Number(lifetime.profitCents) || 0;
    const totalExpenses = (Number(shift.ingredientCostsCents) || 0) + (Number(shift.operatingExpensesCents) || 0);
    const averageStars = Number(reputation.averageStars || economy.averageStars) || 0;
    if (v.balance) v.balance.textContent = formatMoney(economy.balanceCents || 0);
    if (v.sales) v.sales.textContent = formatMoney(shift.salesCents || 0);
    if (v.tips) v.tips.textContent = formatMoney(shift.tipsCents || 0);
    if (v.ingredients) v.ingredients.textContent = formatMoney(shift.ingredientCostsCents || 0);
    if (v.expenses) v.expenses.textContent = formatMoney(shift.operatingExpensesCents || 0);
    if (v.profit) {
      v.profit.textContent = formatMoney(netProfit);
      v.profit.classList.toggle('negative', netProfit < 0);
    }
    if (v.lifetimeProfit) {
      v.lifetimeProfit.textContent = formatMoney(lifetimeProfit);
      v.lifetimeProfit.classList.toggle('negative', lifetimeProfit < 0);
    }
    if (v.reputation) v.reputation.textContent = `${Math.round(reputation.score || 0)}/100`;
    if (v.rating) v.rating.textContent = averageStars ? `${averageStars.toFixed(1)} / 5 ★` : 'Ainda sem avaliações';
    if (v.orders) v.orders.textContent = String(shift.completedOrders || 0);
    if (v.topRecipe) v.topRecipe.textContent = economy.topRecipe ? `${economy.topRecipe.name} (${economy.topRecipe.count})` : 'Ainda sem vendas';
    if (v.day) v.day.textContent = `EXPEDIENTE ${String(economy.dayNumber || 1).padStart(2, '0')}`;

    if (v.salesList) {
      v.salesList.replaceChildren();
      const rows = economy.salesHistory || [];
      if (!rows.length) appendEmpty(v.salesList, 'Nenhum pedido concluído neste momento.');
      for (const sale of rows.slice(0, 12)) {
        const row = document.createElement('div');
        row.className = 'finance-list-row';
        const heading = document.createElement('div');
        heading.className = 'finance-row-main';
        const name = document.createElement('strong');
        name.textContent = `#${sale.orderNumber || '—'} · ${sale.recipe || 'Pizza'}`;
        const meta = document.createElement('small');
        meta.textContent = `${'★'.repeat(Math.max(1, Math.min(5, Number(sale.stars) || 1)))}${'☆'.repeat(5 - Math.max(1, Math.min(5, Number(sale.stars) || 1)))} · ${formatClock(sale.timestamp)}`;
        heading.append(name, meta);
        const amount = document.createElement('b');
        amount.textContent = formatMoney(sale.totalReceivedCents || sale.saleCents || 0);
        row.append(heading, amount);
        if (sale.tipCents > 0) {
          const tip = document.createElement('small');
          tip.className = 'finance-row-detail';
          tip.textContent = `Gorjeta: ${formatMoney(sale.tipCents)}`;
          row.append(tip);
        }
        v.salesList.append(row);
      }
    }

    if (v.expenseList) {
      v.expenseList.replaceChildren();
      const expenses = (economy.transactions || []).filter((entry) => ['ingredient', 'energy', 'maintenance'].includes(entry.type));
      if (!expenses.length) appendEmpty(v.expenseList, 'As despesas aparecerão conforme os pedidos e o fechamento.');
      for (const expense of expenses.slice(0, 14)) {
        const row = document.createElement('div');
        row.className = 'finance-list-row';
        const heading = document.createElement('div');
        heading.className = 'finance-row-main';
        const name = document.createElement('strong');
        name.textContent = expense.label || 'Despesa';
        const meta = document.createElement('small');
        meta.textContent = `${expense.details || ''} · Dia ${expense.dayNumber || 1}`;
        heading.append(name, meta);
        const amount = document.createElement('b');
        amount.className = 'negative';
        amount.textContent = `−${formatMoney(Math.abs(expense.amountCents || 0))}`;
        row.append(heading, amount);
        v.expenseList.append(row);
      }
    }

    if (v.reportsList) {
      v.reportsList.replaceChildren();
      const reports = economy.reports || [];
      if (!reports.length) appendEmpty(v.reportsList, 'Nenhum expediente fechado ainda.');
      for (const report of reports.slice(0, 6)) {
        const row = document.createElement('div');
        row.className = 'finance-list-row';
        const heading = document.createElement('div');
        heading.className = 'finance-row-main';
        const name = document.createElement('strong');
        name.textContent = `Expediente ${String(report.dayNumber).padStart(2, '0')}`;
        const meta = document.createElement('small');
        meta.textContent = `${report.orders || 0} pedidos · Vendas ${formatMoney(report.salesCents || 0)} · Gorjetas ${formatMoney(report.tipsCents || 0)} · Ingredientes ${formatMoney(report.ingredientCostsCents || 0)} · Despesas ${formatMoney(report.operatingExpensesCents || 0)} · ${formatClock(report.timestamp)}`;
        heading.append(name, meta);
        const amount = document.createElement('b');
        amount.className = report.netProfitCents < 0 ? 'negative' : 'positive';
        amount.textContent = formatMoney(report.netProfitCents || 0);
        row.append(heading, amount);
        v.reportsList.append(row);
      }
    }

    if (v.reputationHistory) {
      v.reputationHistory.replaceChildren();
      const history = reputation.history || [];
      if (!history.length) appendEmpty(v.reputationHistory, 'As avaliações formarão o histórico da reputação.');
      for (const point of history.slice(-10).reverse()) {
        const row = document.createElement('div');
        row.className = 'reputation-history-row';
        const label = document.createElement('span');
        label.textContent = point.label || 'Avaliação';
        const track = document.createElement('div');
        track.className = 'reputation-track';
        const fill = document.createElement('i');
        fill.style.width = `${Math.max(0, Math.min(100, Number(point.score) || 0))}%`;
        track.append(fill);
        const score = document.createElement('b');
        score.textContent = `${Math.round(point.score || 0)}`;
        row.append(label, track, score);
        v.reputationHistory.append(row);
      }
    }
    if (this.financeNotice && !this.financeNotice.textContent) {
      this.financeNotice.textContent = totalExpenses ? 'Valores calculados a partir das entregas e do expediente atual.' : 'As vendas e os custos serão registrados durante o atendimento.';
    }
  }

  setFinanceNotice(message) {
    if (this.financeNotice) this.financeNotice.textContent = message || '';
  }

  showInteraction(data) {
    this.keyHint.textContent = 'E';
    this.title.textContent = data.title;
    this.subtitle.textContent = data.subtitle;
    this.prompt.classList.remove('hidden');
  }
  showPickupInteraction(data) {
    this.keyHint.textContent = 'CLIQUE';
    this.title.textContent = data.name;
    this.subtitle.textContent = `${data.description} · Clique esquerdo ou E para pegar`;
    this.prompt.classList.remove('hidden');
  }
  showHeldItem(data, station = null, hasPizza = false) {
    const type = data?.type;
    let hint = null;
    if (type === 'rollingPin') hint = ['VAI E VOLTA', 'Segure o clique e mova o mouse para cima e para baixo sobre a massa'];
    else if (type === 'sauceBowl') hint = ['CLIQUE + ARRASTE', 'Faça passadas até cobrir 100% da pizza com molho'];
    else if (type === 'cheeseBowl') hint = ['CLIQUE + ARRASTE', 'Faça passadas até cobrir 100% da pizza com muçarela'];
    else if (type === 'toppingBowl') hint = ['CLIQUE + ARRASTE', `Preencha toda a pizza com ${data.ingredientName || 'a cobertura'}`];
    else if (type === 'pizzaCutter') hint = ['8 FATIAS', 'Clique quatro vezes na pizza para fazer os quatro cortes automaticamente'];
    else if (type === 'pizzaSlice') hint = ['E', station?.kind === 'pizzaBox' ? 'Coloque esta fatia na caixa' : 'Leve esta fatia até a caixa aberta'];
    else if (type === 'deliveryBox') hint = ['E', station?.kind === 'serviceCounter' ? 'Entregar pedido no balcão' : 'Leve a caixa fechada até o balcão de atendimento'];
    else if (type === 'pizzaPeel') {
      if (station?.kind === 'oven') hint = ['E', hasPizza ? 'Colocar ou retirar a pizza do forno' : 'Interagir com a porta do forno'];
      else if (station?.kind === 'finishingStation' && hasPizza) hint = ['E', 'Colocar a pizza assada na bancada de finalização'];
      else if (hasPizza) hint = ['E', 'Leve a pá até a bancada de finalização depois de assar'];
      else hint = ['E', 'Aproxime-se da bancada e pressione E para encaixar a pizza automaticamente'];
    }
    this.keyHint.textContent = hint ? hint[0] : 'CLIQUE';
    this.title.textContent = hint ? `${data.name}` : `Segurando: ${data.name}`;
    const moveHint = type === 'pizzaSlice' || type === 'deliveryBox'
      ? 'E interagir no local indicado'
      : type === 'pizzaCutter'
        ? 'Quatro cliques na pizza para dividir em 8 fatias'
        : 'Setas mover ao redor · Scroll aproximar/afastar';
    this.subtitle.textContent = hint ? `${hint[1]} · ${moveHint}` : `E soltar · ${moveHint} · R girar`;
    this.prompt.classList.remove('hidden');
  }
  updatePizzaProgress(progress) {
    if (!progress) return;
    for (const key of Object.keys(this.progressValues)) {
      const value = Math.round(Math.min(1, Math.max(0, progress[key] || 0)) * 100);
      if (this.progressValues[key]) this.progressValues[key].textContent = `${value}%`;
      if (this.progressBars[key]) this.progressBars[key].style.width = `${value}%`;
    }
  }
  showFinalizationPanel(visible) {
    this.finishingPanelVisible = Boolean(visible);
    this.finishingPanel?.classList.toggle('hidden', !this.finishingPanelVisible);
  }
  updateFinalizationStatus(data) {
    if (!data || !this.finishValues.status) return;
    this.showFinalizationPanel(Boolean(data.visible));
    this.finishValues.status.textContent = data.status || 'FINALIZAÇÃO';
    this.finishValues.slices.textContent = '8';
    this.finishValues.cuts.textContent = `${data.cutsDone || 0} / ${data.cutsRequired || 0}`;
    this.finishValues.cutsBar.style.width = `${data.cutsRequired ? (data.cutsDone / data.cutsRequired) * 100 : 0}%`;
    this.finishValues.packed.textContent = `${data.packed || 0} / ${data.packedRequired || 0}`;
    this.finishValues.packedBar.style.width = `${data.packedRequired ? (data.packed / data.packedRequired) * 100 : 0}%`;
    this.finishValues.help.textContent = data.help || '';
  }

  updateOvenStatus(data) {
    if (!data || !this.ovenValues.state) return;
    const labels = {
      raw: 'AGUARDANDO PIZZA',
      baking: 'ASSANDO',
      ready: 'PIZZA PRONTA',
      burnt: 'PIZZA QUEIMADA',
    };
    this.ovenValues.state.textContent = labels[data.state] || 'FORNO AQUECIDO';
    this.ovenValues.target.textContent = `${data.targetTemp}°C`;
    this.ovenValues.current.textContent = `${data.currentTemp}°C`;
    this.ovenValues.timer.textContent = data.inOven ? formatTime(data.remaining) : '--:--';
    this.ovenValues.door.textContent = data.doorOpen ? 'PORTA ABERTA' : 'PORTA FECHADA';
    this.ovenValues.bar.style.width = `${Math.round(data.progress * 100)}%`;
    this.ovenValues.bar.classList.toggle('burnt', data.state === 'burnt');
  }
  showOvenPanel(visible) {
    this.ovenPanelVisible = Boolean(visible);
    if (this.pause?.classList.contains('hidden') && this.hud && !this.hud.classList.contains('hidden')) {
      this.ovenPanel?.classList.toggle('hidden', !this.ovenPanelVisible);
    }
  }
  hideInteraction() { this.prompt.classList.add('hidden'); }
  showToast(message) {
    const text = String(message || '');
    const sound = /acabou|Sem .* suficiente|não|nao/i.test(text) ? 'error'
      : /entrega chegou/i.test(text) ? 'chime'
      : /Pizza no forno/i.test(text) ? 'oven'
      : /pagas|recebeu|gorjeta|Pedido entregue/i.test(text) ? 'cash' : null;
    if (sound) gameAudio.play(sound, .4);

    this.toast.textContent = message;
    this.toast.classList.remove('hidden');
    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => this.toast.classList.add('hidden'), 2800);
  }
  showError(message) {
    this.loading.classList.add('hidden');
    this.errorMessage.textContent = message;
    this.error.classList.remove('hidden');
  }
}

function escapeHtml(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (char) => map[char]);
}

function appendEmpty(container, text) {
  const item = document.createElement('p');
  item.className = 'finance-empty';
  item.textContent = text;
  container.append(item);
}

function formatMoney(cents) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(cents) || 0) / 100);
}

function formatClock(timestamp) {
  const date = new Date(Number(timestamp) || Date.now());
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}
