// Tela inicial: escala do layout, janelas de Créditos/Como jogar e a pizza 3D giratória.
import * as THREE from 'three';
import { buildPizza } from './pizzaModel.js';
import { disposeObjectResources } from './resourceUtils.js';

const screen = document.querySelector('#start-screen');
const fit = () => screen.style.setProperty('--s', Math.min(innerWidth / 1366, innerHeight / 768));
addEventListener('resize', fit);
fit();

const closeAll = () => screen.querySelectorAll('.start-info').forEach((m) => m.classList.add('hidden'));
screen.querySelectorAll('[data-open]').forEach((button) => button.addEventListener('click', () => {
  const modal = document.getElementById(button.dataset.open);
  modal.classList.remove('hidden');
  modal.querySelector('[data-close]').focus();
}));
screen.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeAll));
addEventListener('keydown', (event) => { if (event.key === 'Escape') closeAll(); });

function startPizza() {
  const canvas = document.querySelector('#start-pizza');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio * 2, 3));
  renderer.setSize(178, 178, false);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 20);
  camera.position.set(0, 0, 6.6);
  scene.add(new THREE.HemisphereLight(0xfff1d6, 0x5a2a12, 1.9));
  const sun = new THREE.DirectionalLight(0xffe2b8, 1.6);
  sun.position.set(-2, 3, 4);
  scene.add(sun);

  const tilt = new THREE.Group();
  tilt.rotation.x = -.38;
  const pizza = buildPizza();
  tilt.add(pizza);
  scene.add(tilt);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = (time) => {
    pizza.rotation.z = still ? 0 : -time * .0007;
    renderer.render(scene, camera);
  };
  // Só anima enquanto a tela inicial está visível. Depois que o jogador entra
  // no jogo, este pequeno renderer separado já não é necessário: liberamos as
  // geometrias, materiais, texturas e o contexto WebGL para não competir com
  // o renderer principal durante toda a partida.
  let released = false;
  let observer = null;
  const release = () => {
    if (released) return;
    released = true;
    renderer.setAnimationLoop(null);
    disposeObjectResources(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    observer?.disconnect();
  };
  const sync = () => {
    if (screen.classList.contains('hidden')) release();
    else if (!released) renderer.setAnimationLoop(frame);
  };
  observer = new MutationObserver(sync);
  observer.observe(screen, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('beforeunload', release, { once: true });
  sync();
}

try { startPizza(); } catch (error) { console.warn('Pizza da tela inicial indisponível:', error); }
