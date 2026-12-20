// Opções do jogador (volume, mouse, teclas e qualidade gráfica), salvas no navegador.
const KEY = 'oldPizzas.settings.v1';
export const DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', run: 'ShiftLeft' };
const DEFAULTS = { master: .8, music: .35, sfx: .8, sensitivity: 1, quality: 'high', keys: { ...DEFAULT_KEYS } };

export const settings = load();

function load() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}');
    const num = (value, fallback, min, max) => (Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback);
    const keys = { ...DEFAULT_KEYS };
    for (const action of Object.keys(keys)) if (typeof raw.keys?.[action] === 'string') keys[action] = raw.keys[action];
    return {
      master: num(raw.master, DEFAULTS.master, 0, 1), music: num(raw.music, DEFAULTS.music, 0, 1), sfx: num(raw.sfx, DEFAULTS.sfx, 0, 1),
      sensitivity: num(raw.sensitivity, 1, .3, 2.5),
      quality: ['low', 'medium', 'high'].includes(raw.quality) ? raw.quality : 'high',
      keys,
    };
  } catch { return { ...DEFAULTS, keys: { ...DEFAULT_KEYS } }; }
}

export function saveSettings() {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(settings)); } catch { /* sem armazenamento */ }
}

export function keyLabel(code) {
  return String(code || '').replace(/^Key/, '').replace(/^Digit/, '').replace('ShiftLeft', 'SHIFT').replace('ShiftRight', 'SHIFT D.')
    .replace('Arrow', '').replace('Space', 'ESPAÇO').toUpperCase();
}
