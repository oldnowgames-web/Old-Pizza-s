/**
 * Área de trabalho do computador da pizzaria: ícones, janela, menu iniciar e barra
 * de tarefas. O conteúdo de cada programa continua sendo desenhado por ui.js.
 */
const APPS = {
  overview: ['📊', 'Visão geral'],
  inventory: ['📦', 'Estoque'],
  suppliers: ['🚚', 'Fornecedores'],
  equipment: ['🛠️', 'Equipamentos'],
  staff: ['👥', 'Funcionários'],
  customization: ['🪴', 'Personalização'],
};

export function setupComputer(screen) {
  screen?.addEventListener('click', (event) => {
    if (screen.dataset.device !== 'pc') return;
    const action = event.target.closest('[data-pc]')?.dataset.pc;
    const program = event.target.closest('[data-management-tab]');
    const menu = screen.querySelector('.pc-startmenu');
    if (action === 'start') {
      menu.classList.toggle('hidden');
      return;
    }
    menu.classList.add('hidden');
    if (action === 'shutdown') screen.querySelector('#management-close-button').click();
    else if (action === 'minimize') screen.classList.remove('window-open');
    else if (action === 'close') closeProgram(screen);
    else if (program) {
      // Clicar na barra no programa que já está na frente minimiza, como no PC.
      const id = program.dataset.managementTab;
      const front = screen.classList.contains('window-open') && screen.dataset.program === id;
      if (program.classList.contains('pc-task') && front) screen.classList.remove('window-open');
      else openProgram(screen, id);
    }
  });
}

export function openProgram(screen, id) {
  const [icon, name] = APPS[id] || APPS.overview;
  screen.dataset.program = id;
  screen.classList.add('window-open');
  screen.querySelector('.finance-brand > span').textContent = icon;
  screen.querySelector('#management-title').textContent = name.toUpperCase();
  markRunning(screen, id);
  screen.querySelector('.management-content').scrollTop = 0;
}

function closeProgram(screen) {
  screen.classList.remove('window-open');
  markRunning(screen, null);
}

function markRunning(screen, id) {
  screen.querySelectorAll('.pc-task').forEach((button) => {
    button.classList.toggle('running', button.dataset.managementTab === id);
  });
}

/** Mostra só a área de trabalho, com o relógio e o dia do jogo na barra. */
export function showDesktop(screen, { day = '', time = '' } = {}) {
  closeProgram(screen);
  screen.querySelector('.pc-startmenu').classList.add('hidden');
  screen.querySelector('#pc-time').textContent = time;
  screen.querySelector('#pc-date').textContent = day.replace(/-FEIRA/i, '');
}
