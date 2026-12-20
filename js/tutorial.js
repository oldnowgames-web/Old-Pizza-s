import { FEATURES } from './features.js';
const TOPPING_LABELS = {
  pepperoni: 'Pepperoni',
  calabresa: 'Calabresa',
  mushroom: 'Cogumelos',
  olive: 'Azeitonas',
  pepper: 'Pimentão',
  bacon: 'Bacon',
};

const GROUPS = {
  basics: 'BÁSICO',
  prep: 'PREPARO',
  order: 'PEDIDO',
  bake: 'FORNO',
  deliver: 'ENTREGA',
  admin: 'GESTÃO',
};

// Cada passo: o que explicar (description, curto), o que fazer (task), teclas em destaque (keys),
// onde olhar (target = marcador 3D, highlight = elemento do HUD).
const ALL_STEPS = [
  {
    id: 'move', group: 'basics', icon: '🚶', title: 'Conheça a cozinha',
    description: 'Você comanda a pizzaria. Dê uma volta para ver onde ficam a massa, os potes e o forno.',
    task: 'Ande pela cozinha com W, A, S e D.',
    keys: ['W', 'A', 'S', 'D'],
    hint: 'Mouse para olhar ao redor. Segure Shift para correr.',
  },
  {
    id: 'clock', group: 'basics', icon: '🕒', title: 'Veja o dia e o horário',
    description: 'O HUD (no alto, à esquerda) mostra o dia, o dia da semana e a hora. O relógio só começa a correr quando a pizzaria abrir, depois do tutorial.',
    task: 'Olhe o horário no HUD, pause com ESC e clique em CONTINUAR.',
    keys: ['ESC'],
    highlight: '.hud-brand',
    hint: 'O expediente vai das 08:00 às 23:59. O relógio também para quando o jogo está pausado.',
  },
  {
    id: 'pickupRoller', group: 'prep', icon: '🪵', title: 'Pegue o rolo de massa',
    description: 'A massa está na bancada de preparo. Para abri-la, primeiro pegue o rolo de madeira ao lado.',
    task: 'Mire no rolo e pressione E (ou clique) para pegá-lo.',
    keys: ['E'],
    hint: 'Quando o objeto ganha destaque, ele está ao alcance.',
  },
  {
    id: 'roll', group: 'prep', icon: '↕️', title: 'Abra a massa',
    description: 'A massa precisa ficar fina e uniforme. O rolo só trabalha enquanto você o movimenta sobre ela.',
    task: 'Segure o clique esquerdo e faça vai e volta sobre a massa até 100%.',
    keys: ['CLIQUE'],
    highlight: '#pizza-progress-panel',
    hint: 'Faça passadas longas, alternando a direção. Ficar parado não adianta.',
  },
  {
    id: 'sauce', group: 'prep', icon: '🍅', title: 'Espalhe o molho',
    description: 'Cubra a massa com molho de tomate. O ingrediente sai do estoque conforme você pinta a superfície.',
    task: 'Pegue a tigela de molho e arraste sobre a pizza até 100%.',
    keys: ['CLIQUE'],
    highlight: '#pizza-progress-panel',
    hint: 'Arraste em faixas e cubra as bordas sem passar da massa.',
  },
  {
    id: 'cheese', group: 'prep', icon: '🧀', title: 'Adicione a muçarela',
    description: 'A muçarela vem depois do molho e também precisa cobrir toda a área útil.',
    task: 'Pegue a tigela de muçarela e cubra a pizza até 100%.',
    keys: ['CLIQUE'],
    highlight: '#pizza-progress-panel',
    hint: 'Passadas paralelas funcionam melhor. O painel mostra a porcentagem.',
  },
  {
    id: 'order', group: 'order', icon: '🧾', title: 'Receba seu primeiro pedido',
    description: 'A loja continua fechada ao público, mas um cliente de treino vai entrar pela porta e ir até o balcão. Ele espera quanto for preciso.',
    task: 'Aguarde o cliente chegar ao balcão e leia o pedido no painel.',
    highlight: '#order-panel',
    hint: 'Anote o nome da pizza e as coberturas pedidas. Você vai usá-las já no próximo passo.',
  },
  {
    id: 'toppings', group: 'order', icon: '🍕', title: 'Siga a receita do cliente',
    description: 'Cada pedido tem coberturas próprias. Use só o que foi pedido: extras ou faltas reduzem a nota.',
    task: 'Use as coberturas do pedido e preencha toda a pizza.',
    keys: ['CLIQUE'],
    highlight: '#order-panel',
    hint: 'É preciso usar todas as coberturas da lista e cobrir 100% da superfície.',
  },
  {
    id: 'bake', group: 'bake', icon: '🔥', title: 'Asse no ponto certo',
    description: 'A pá leva a pizza ao forno. O cozimento começa quando a porta fecha; tire a pizza assim que o painel indicar PRONTA.',
    task: 'Pegue a pá, encaixe a pizza com E, coloque no forno e retire quando estiver PRONTA.',
    keys: ['E'],
    highlight: '#oven-panel',
    hint: 'Mire no forno e pressione E para abrir. Não deixe queimar.',
  },
  {
    id: 'box', group: 'deliver', icon: '📦', title: 'Corte e embale',
    description: 'A pizza é sempre dividida em oito fatias. Depois, todas vão para a caixa, que deve ser fechada.',
    task: 'Faça quatro cortes, coloque as oito fatias na caixa e feche-a.',
    keys: ['CLIQUE', 'E'],
    hint: 'Pegue o cortador e clique quatro vezes na pizza. Pegue cada fatia e pressione E olhando para a caixa.',
  },
  {
    id: 'deliver', group: 'deliver', icon: '🤝', title: 'Entregue ao cliente',
    description: 'A caixa fechada fica ligada ao pedido ativo. Leve-a ao balcão para o cliente certo receber.',
    task: 'Pegue a caixa fechada, leve ao balcão de atendimento e pressione E.',
    keys: ['E'],
    hint: 'Você recebe o pagamento e vê a avaliação do cliente.',
  },
  {
    id: 'trash', group: 'deliver', icon: '🗑️', title: 'Conheça a lixeira',
    description: 'Fez a pizza errada ou queimou? Segure a pizza (na pá ou na massa) e pressione E na lixeira para descartá-la. O pedido continua na fila para você refazer.',
    task: 'Vá até a lixeira, perto da geladeira, e chegue perto dela.',
    hint: 'Você perde os ingredientes gastos, então capriche para não precisar dela.',
  },
  {
    id: 'finance', group: 'admin', icon: '💰', title: 'Confira o resultado financeiro',
    description: 'Vendas e gorjetas aumentam o caixa; ingredientes e despesas reduzem o lucro. Faturamento não é lucro.',
    task: 'Pressione ESC e abra o Painel Financeiro.',
    keys: ['ESC'],
    highlight: '.hud-financial',
    hint: 'Veja saldo, faturamento, gorjetas, custos e o resultado do pedido que acabou de entregar.',
  },
  {
    id: 'management', group: 'admin', icon: '🖥️', title: 'Abra a administração',
    description: 'O computador da pizzaria reúne estoque, compras, equipamentos, equipe e visual da loja.',
    task: 'Use o computador da parede (E) ou volte ao menu e abra Administração.',
    keys: ['E'],
    hint: 'Pelo menu: feche o Painel Financeiro e escolha Administração da Pizzaria.',
  },
  {
    id: 'inventory', group: 'admin', icon: '📋', title: 'Consulte o estoque',
    description: 'O estoque mostra quanto resta de cada ingrediente, o nível mínimo, a capacidade e a qualidade. Quando algo estiver acabando, um aviso laranja/vermelho aparece no alto da tela, sem abrir o computador.',
    task: 'No computador, abra a seção Estoque.',
    hint: 'Ingredientes esgotados não podem ser usados na pizza.',
  },
  {
    id: 'suppliers', group: 'admin', icon: '🚚', title: 'Conheça os fornecedores',
    description: 'Econômica: mais barata e mais lenta. Express: mais rápida. Premium: melhor qualidade, preço maior.',
    task: 'No computador, abra Fornecedores e compare preços, qualidade e prazo.',
    hint: 'O saldo é debitado na compra; os produtos só entram no estoque quando você recebe a entrega.',
  },
  {
    id: 'purchase', group: 'admin', icon: '🛒', title: 'Faça uma compra de estoque',
    description: 'Hora de uma compra real. O pagamento sai do saldo, mas a mercadoria não chega na hora.',
    task: 'Escolha um fornecedor, selecione um ingrediente com espaço livre e confirme.',
    hint: 'Confira quantidade, qualidade, prazo e total antes de confirmar.',
  },
  {
    id: 'delivery', group: 'admin', icon: '📬', title: 'Receba a mercadoria',
    description: 'A entrega Express leva cerca de 30 segundos e uma mensagem avisa "Sua entrega chegou!". O fornecedor deixa caixas com a foto de cada ingrediente na frente da pizzaria, ao lado da porta. O estoque só aumenta quando você confirma o recebimento.',
    task: 'Feche os painéis, saia pela porta e, quando as caixas chegarem, pressione E nelas.',
    keys: ['E'],
    hint: 'Um aviso aparece quando a mercadoria chega. A seta no tutorial leva você até as caixas, do lado de fora.',
  },
  {
    id: 'equipment', group: 'admin', icon: '🛠️', title: 'Melhore os equipamentos',
    description: 'Forno, geladeira e bancada podem ser melhorados. O uso causa desgaste e a manutenção restaura a condição.',
    task: 'Volte ao computador (E), abra Equipamentos e veja níveis e condições.',
    keys: ['E'],
    hint: 'Melhorias e reparos custam dinheiro. Leia os benefícios antes de investir.',
  },
  {
    id: 'staff', group: 'admin', icon: '👥', title: 'Gerencie sua equipe',
    description: 'O atendente anota pedidos e entrega pizzas prontas. O pizzaiolo adianta a sua massa (níveis 1 e 2) e cozinha sozinho (níveis 3 e 4). O auxiliar recebe entregas, guarda o estoque e avisa quando algo está acabando. Sozinho, você atende um pedido por vez.',
    task: 'No computador, abra Funcionários e consulte funções, níveis, melhorias e diárias.',
    hint: 'As diárias são pagas sozinhas às 23:59. Contrate só quando o caixa aguentar. O forno maior fica ali e exige metas de vendas e reputação.',
  },
  {
    id: 'customization', group: 'admin', icon: '🪴', title: 'Personalize a pizzaria',
    description: 'Decorações compradas aparecem no cenário 3D e ficam salvas.',
    task: 'No computador, abra Personalização e veja as decorações disponíveis.',
    hint: 'Depois deste passo a pizzaria abre. No almoço e no jantar há pico, e pedidos ⭐ pagam mais se você mesmo fizer.',
  },
];

// Sem a loja de decorações o passo de personalização sai do tutorial.
const STEPS = ALL_STEPS.filter((step) => step.id !== 'customization' || FEATURES.decorationShop);
if (!FEATURES.decorationShop) {
  STEPS[STEPS.length - 1].hint += ' Depois deste passo a pizzaria abre. No almoço e no jantar há pico, e pedidos ⭐ pagam mais se você mesmo fizer.';
}

const ORDER_STEP_INDEX = STEPS.findIndex((step) => step.id === 'order');

export class TutorialGuide {
  // hooks.setStoreMode(mode): 'closed' | 'training' | 'open'. Só é chamado quando o tutorial
  // controla a abertura da loja (primeira partida); ao refazer o tutorial a loja não fecha.
  constructor(ui, hooks = {}) {
    this.ui = ui;
    this.hooks = hooks;
    this.gateStore = false;
    this.stage = 'idle';
    this.active = false;
    this.completed = false;
    this.index = 0;
    this.startDistance = 0;
    this.startPurchaseIds = new Set();
    this.pauseObserved = false;
    this.lastRenderedKey = '';
  }

  setStoreMode(mode) {
    if (!this.gateStore) return;
    this.hooks.setStoreMode?.(mode);
  }

  start(context, { gateStore = false } = {}) {
    this.gateStore = Boolean(gateStore);
    this.active = true;
    this.completed = false;
    this.index = 0;
    this.setStoreMode('closed');
    this.startDistance = Number(context?.player?.distanceTravelled) || 0;
    this.pauseObserved = false;
    const purchases = context?.management?.state?.purchaseHistory || [];
    this.startPurchaseIds = new Set(purchases.map((item) => item.id));
    this.lastRenderedKey = '';
    this.render(context);
  }

  finish({ skipped = false } = {}) {
    this.active = false;
    this.completed = true;
    this.ui.markTutorialCompleted();
    this.ui.hideTutorialGuide();
    this.setStoreMode('open');
    this.gateStore = false;
    this.ui.showToast(skipped
      ? 'Tutorial encerrado. A pizzaria está aberta! Você pode refazê-lo pelo menu de pausa.'
      : 'Tutorial concluído. A pizzaria está aberta!');
  }

  getHighlight() {
    return this.active ? (STEPS[this.index]?.highlight || null) : null;
  }

  // Nome do objeto que o marcador 3D deve apontar agora (resolvido em main.js).
  getTarget(context) {
    if (!this.active) return null;
    const id = STEPS[this.index]?.id;
    const heldType = context?.interactions?.held?.userData?.pickup?.type || null;
    const pizza = context?.pizza;
    switch (id) {
      case 'move': return 'prepBench';
      case 'pickupRoller': return 'rollingPin';
      case 'roll': return 'dough';
      case 'sauce': return heldType === 'sauceBowl' ? 'dough' : 'sauceBowl';
      case 'cheese': return heldType === 'cheeseBowl' ? 'dough' : 'cheeseBowl';
      case 'order': return 'counter';
      case 'toppings': {
        const requested = context?.orders?.currentOrder?.recipe?.toppings || [];
        const used = new Set(pizza?.toppingSpots?.map((spot) => spot.type) || []);
        const missing = requested.find((ingredient) => !used.has(ingredient));
        if (!missing) return 'dough';
        if (heldType === 'toppingBowl') return 'dough';
        return `topping:${missing}`;
      }
      case 'bake': return heldType === 'pizzaPeel' ? 'oven' : 'pizzaPeel';
      case 'box': {
        if ((pizza?.cutLines?.length || 0) < 4) return heldType === 'pizzaCutter' ? 'finishing' : 'pizzaCutter';
        return 'pizzaBox';
      }
      case 'deliver': return 'counter';
      case 'trash': return 'trash';
      case 'management': return 'terminal';
      case 'delivery': return 'receiving';
      // Passos de administração: se o painel não estiver aberto, a seta leva ao computador.
      case 'inventory': case 'suppliers': case 'purchase': case 'equipment': case 'staff': case 'customization':
        return 'terminal';
      default: return null;
    }
  }

  update(context) {
    if (!this.active) return;
    let advanced = false;
    while (this.index < STEPS.length && this.isStepComplete(STEPS[this.index].id, context)) {
      this.index += 1;
      advanced = true;
    }
    if (advanced && this.index < STEPS.length) {
      this.lastRenderedKey = '';
      this.justAdvanced = true;
      if (this.index >= ORDER_STEP_INDEX) this.setStoreMode('training');
    }
    if (this.index >= STEPS.length) {
      this.active = false;
      this.completed = true;
      this.ui.markTutorialCompleted();
      this.setStoreMode('open');
      this.gateStore = false;
      this.ui.renderTutorialGuide({
        counter: 'CONCLUÍDO', progress: 100, icon: '🏆', kicker: 'TUTORIAL FINALIZADO',
        group: 'PRONTO', stepNumber: STEPS.length, stepTotal: STEPS.length,
        title: 'Você está pronto!',
        description: 'Você preparou e entregou uma pizza e conheceu toda a administração. A pizzaria está aberta e o relógio começa a correr.',
        task: 'Clique em CONCLUIR e boa sorte no expediente!',
        keys: [],
        hint: 'ESC pausa o jogo e dá acesso aos painéis a qualquer momento.',
        complete: true, flash: true,
      });
      return;
    }
    if (advanced || !this.lastRenderedKey) this.render(context);
    else if (this.index === 7) this.render(context);
  }

  isStepComplete(id, context) {
    const { player, interactions, pizza, orders, ui, management } = context;
    switch (id) {
      case 'move': return (Number(player?.distanceTravelled) || 0) - this.startDistance >= 1.35;
      case 'clock':
        if (ui?.pause && !ui.pause.classList.contains('hidden')) this.pauseObserved = true;
        return this.pauseObserved && Boolean(player?.isLocked);
      case 'order': return Boolean(orders?.currentOrder?.started);
      case 'pickupRoller': return interactions?.held?.userData?.pickup?.type === 'rollingPin' || (pizza?.rollProgress || 0) > 0;
      case 'roll': return (pizza?.rollProgress || 0) >= .999;
      case 'sauce': return (pizza?.sauceProgress || 0) >= .999;
      case 'cheese': return (pizza?.cheeseProgress || 0) >= .999;
      case 'toppings': {
        const requested = orders?.currentOrder?.recipe?.toppings || [];
        const used = new Set(pizza?.toppingSpots?.map((spot) => spot.type) || []);
        return Boolean(requested.length)
          && (pizza?.toppingProgress || 0) >= .999
          && requested.every((ingredient) => used.has(ingredient));
      }
      case 'bake': return ['ready', 'burnt'].includes(pizza?.bakeState) && !pizza?.isInOven;
      case 'box': return Boolean(pizza?.boxClosed && pizza?.cutLines?.length >= 4 && pizza?.packedSliceIndices?.size === 8);
      case 'deliver': return Boolean(pizza?.deliveryComplete);
      case 'trash': { const bin = context.world?.trashBin; return Boolean(bin && player?.camera.position.distanceTo(bin.position) < 2.6); }
      case 'finance': return Boolean(ui?.financeScreen && !ui.financeScreen.classList.contains('hidden'));
      case 'management': return Boolean(ui?.managementScreen && !ui.managementScreen.classList.contains('hidden'));
      case 'inventory': return this.managementTabIs(ui, 'inventory');
      case 'suppliers': return this.managementTabIs(ui, 'suppliers');
      case 'purchase': return (management?.state?.purchaseHistory || []).some((item) => !this.startPurchaseIds.has(item.id));
      case 'delivery': return (management?.state?.deliveries || []).some((item) => !this.startPurchaseIds.has(item.id) && item.status === 'RECEIVED');
      case 'equipment': return this.managementTabIs(ui, 'equipment');
      case 'staff': return this.managementTabIs(ui, 'staff');
      case 'customization': return this.managementTabIs(ui, 'customization');
      default: return false;
    }
  }

  managementTabIs(ui, tab) {
    return Boolean(ui?.managementScreen && !ui.managementScreen.classList.contains('hidden') && ui.managementTab === tab);
  }

  render(context) {
    const step = STEPS[this.index];
    if (!step) return;
    let description = step.description;
    let hint = step.hint;
    if (step.id === 'bake' && context?.pizza?.bakeState === 'burnt') {
      description = 'A pizza passou do ponto, mas você já aprendeu o funcionamento do forno. Retire-a com a pá e siga para a finalização; o cozimento queimado reduzirá a avaliação.';
      hint = 'Para as próximas pizzas, retire assim que o painel indicar PRONTA.';
    }
    if (step.id === 'toppings') {
      const order = context?.orders?.currentOrder;
      const names = (order?.recipe?.toppings || []).map((id) => TOPPING_LABELS[id] || id);
      if (names.length) {
        const used = new Set(context?.pizza?.toppingSpots?.map((spot) => spot.type) || []);
        const missing = names.filter((name, index) => !used.has(order.recipe.toppings[index]));
        description = `O pedido atual é ${order.recipe.name}. Coberturas solicitadas: ${names.join(', ')}.`;
        hint = missing.length ? `Ainda faltam: ${missing.join(', ')}. Use os potes correspondentes na bancada.` : step.hint;
      } else {
        description = 'Aguardando o primeiro cliente chegar ao balcão. Assim que o pedido aparecer, confira a receita e use as coberturas solicitadas.';
      }
    }
    const key = `${this.index}|${description}|${hint}`;
    if (key === this.lastRenderedKey) return;
    this.lastRenderedKey = key;
    const flash = Boolean(this.justAdvanced);
    this.justAdvanced = false;
    this.ui.renderTutorialGuide({
      counter: `${String(this.index + 1).padStart(2, '0')} / ${String(STEPS.length).padStart(2, '0')}`,
      progress: (this.index / STEPS.length) * 100,
      icon: step.icon,
      kicker: `ETAPA ${this.index + 1} DE ${STEPS.length}`,
      group: GROUPS[step.group] || '',
      stepNumber: this.index + 1,
      stepTotal: STEPS.length,
      title: step.title,
      description,
      task: step.task,
      keys: step.keys || [],
      hint,
      complete: false,
      flash,
    });
  }
}

export const TUTORIAL_STEP_COUNT = STEPS.length;
