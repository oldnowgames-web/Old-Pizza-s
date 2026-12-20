// Tela de opções do menu de pausa e aplicação da qualidade gráfica.
import * as THREE from 'three';
import { settings, saveSettings, DEFAULT_KEYS, keyLabel } from './settings.js';
import { gameAudio } from './audio.js';

const ACTIONS = { forward: 'Frente', back: 'Trás', left: 'Esquerda', right: 'Direita', run: 'Correr' };
const QUALITY = {
  low: { ratio: 1, shadows: false },
  medium: { ratio: 1.25, shadows: true },
  high: { ratio: 1.6, shadows: true },
};

export const maxPixelRatio = () => Math.min(window.devicePixelRatio, (QUALITY[settings.quality] || QUALITY.high).ratio);

export function applyQuality(renderer, scene, ratioOverride = null) {
  const q = QUALITY[settings.quality] || QUALITY.high;
  const selectedRatio = Math.min(window.devicePixelRatio, q.ratio);
  const pixelRatio = Number.isFinite(ratioOverride) ? Math.min(selectedRatio, ratioOverride) : selectedRatio;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  const changed = renderer.shadowMap.enabled !== q.shadows;
  renderer.shadowMap.enabled = q.shadows;
  if (changed) scene.traverse((node) => {
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    materials.forEach((material) => { if (material) material.needsUpdate = true; });
  });
}

export function setupOptions({ ui, player, renderer, scene, adaptiveResolution = null }) {
  const $ = (id) => document.querySelector(id);
  const view = $('#options-view');
  const card = ui.pauseCard;
  const sliders = [
    ['#opt-master', 'master', 100], ['#opt-music', 'music', 100], ['#opt-sfx', 'sfx', 100], ['#opt-sens', 'sensitivity', 100],
  ];
  const refresh = () => {
    for (const [selector, key, scale] of sliders) {
      const input = $(selector);
      input.value = Math.round(settings[key] * scale);
      input.nextElementSibling.textContent = key === 'sensitivity' ? `${settings[key].toFixed(1)}x` : `${input.value}%`;
    }
    $('#opt-quality').value = settings.quality;
    $('#key-grid').innerHTML = Object.entries(ACTIONS).map(([action, label]) => `<button data-key-action="${action}"><small>${label}</small>${keyLabel(settings.keys[action])}</button>`).join('');
  };
  const show = (open) => {
    view.classList.toggle('hidden', !open);
    card.classList.toggle('options-open', open);
    ui.pauseMainView.classList.toggle('hidden', open);
    if (open) refresh();
  };
  $('#options-button')?.addEventListener('click', () => show(true));
  $('#options-back')?.addEventListener('click', () => show(false));
  // Reabrir o menu sempre começa pela tela principal.
  const originalShow = ui.showPauseMenu.bind(ui);
  ui.showPauseMenu = () => { view.classList.add('hidden'); card.classList.remove('options-open'); originalShow(); };

  for (const [selector, key, scale] of sliders) {
    $(selector).addEventListener('input', (event) => {
      settings[key] = Number(event.target.value) / scale;
      if (key === 'sensitivity') player.controls.pointerSpeed = settings.sensitivity;
      gameAudio.unlock();
      gameAudio.applyVolumes();
      saveSettings();
      event.target.nextElementSibling.textContent = key === 'sensitivity' ? `${settings[key].toFixed(1)}x` : `${event.target.value}%`;
    });
    $(selector).addEventListener('change', () => gameAudio.play('click'));
  }
  $('#opt-quality').addEventListener('change', (event) => {
    settings.quality = event.target.value;
    saveSettings();
    applyQuality(renderer, scene);
    adaptiveResolution?.sync();
  });

  let waiting = null;
  $('#key-grid').addEventListener('click', (event) => {
    const button = event.target.closest('[data-key-action]');
    if (!button) return;
    waiting = button.dataset.keyAction;
    button.classList.add('waiting');
    button.lastChild.textContent = '...';
  });
  window.addEventListener('keydown', (event) => {
    if (!waiting) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.code !== 'Escape' && !['KeyE', 'Tab'].includes(event.code)) {
      // Se a tecla já era de outra ação, as duas trocam de lugar.
      const other = Object.keys(settings.keys).find((action) => settings.keys[action] === event.code);
      if (other) settings.keys[other] = settings.keys[waiting];
      settings.keys[waiting] = event.code;
      player.bindings = { ...settings.keys };
      saveSettings();
    }
    waiting = null;
    refresh();
  }, true);
  $('#options-reset').addEventListener('click', () => {
    Object.assign(settings, { master: .8, music: .35, sfx: .8, sensitivity: 1, quality: 'high', keys: { ...DEFAULT_KEYS } });
    player.bindings = { ...settings.keys };
    player.controls.pointerSpeed = 1;
    gameAudio.applyVolumes();
    applyQuality(renderer, scene);
    adaptiveResolution?.sync();
    saveSettings();
    refresh();
  });
}
