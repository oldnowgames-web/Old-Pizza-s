// Gerencia o progresso salvo no navegador (localStorage): detectar, resumir e apagar.
const SAVE_KEYS = [
  'pizzaMaster3D.economy.v1',
  'pizzaMaster3D.gameClock.v1',
  'pizzaMaster3D.management.v1',
  'pizzaMaster3D.reputation.v1',
  'pizzaMaster3D.tutorial.v2',
];
const NEW_GAME_FLAG = 'pizzaMaster3D.newGameReady';

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

export function hasSavedGame() {
  try { return localStorage.getItem('pizzaMaster3D.economy.v1') !== null; } catch { return false; }
}

export function getSaveSummary() {
  if (!hasSavedGame()) return null;
  const economy = readJson('pizzaMaster3D.economy.v1') || {};
  const reputation = readJson('pizzaMaster3D.reputation.v1') || {};
  const cents = Number.isFinite(Number(economy.balanceCents)) ? Number(economy.balanceCents) : 50000;
  return {
    day: Math.max(1, Math.round(Number(economy.dayNumber) || 1)),
    balance: (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
    score: Math.round(Number(reputation.score) || 62),
    tutorialDone: (() => { try { return localStorage.getItem('pizzaMaster3D.tutorial.v2') === 'completed'; } catch { return false; } })(),
  };
}

export function clearSavedGame() {
  for (const key of SAVE_KEYS) {
    try { localStorage.removeItem(key); } catch { /* ignora */ }
  }
  try { sessionStorage.setItem(NEW_GAME_FLAG, '1'); } catch { /* ignora */ }
}

// Lido uma única vez: indica que a página acabou de ser recarregada para um novo jogo.
export function consumeNewGameFlag() {
  try {
    const set = sessionStorage.getItem(NEW_GAME_FLAG) === '1';
    sessionStorage.removeItem(NEW_GAME_FLAG);
    return set;
  } catch { return false; }
}
