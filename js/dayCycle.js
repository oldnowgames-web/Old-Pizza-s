// Ciclo de iluminação da pizzaria. Os panoramas do céu são trocados com
// transições em sky.js; este módulo mantém fog, luzes da cidade e o sol diurno.
import * as THREE from 'three';
import { SUN, skyDirection } from './sky.js';

function disc(scene, paint, size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  paint(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    fog: false,
    depthWrite: false,
    opacity: 0,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(size);
  sprite.renderOrder = -997;
  sprite.frustumCulled = false;
  sprite.visible = false;
  scene.add(sprite);
  return sprite;
}

const paintSun = (ctx) => {
  const glow = ctx.createRadialGradient(64, 64, 18, 64, 64, 64);
  glow.addColorStop(0, '#fffbe0');
  glow.addColorStop(.3, '#ffd84a');
  glow.addColorStop(1, 'rgba(255,190,40,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
};

// [minuto, cor de referência do céu, cor da neblina, luz externa (0-1)]
// As cores seguem os cinco panoramas: amanhecer, dia, pôr do sol quente,
// crepúsculo rosa e noite azul. O céu em si não recebe tint para preservar
// as imagens originais e evitar processamentos adicionais.
const KEYS = [
  [480, 0xf0ddec, 0xbeb0c2, .78],
  [510, 0xe7e5f5, 0xc4bdce, .88],
  [540, 0xd8e9ff, 0xc8ddee, 1.02],
  [720, 0xc4e0ff, 0xc4dcee, 1.1],
  [950, 0xffe3c7, 0xd8b9a5, .98],
  [970, 0xffd7ae, 0xd2aa96, .94],
  [1000, 0xffc09e, 0xd89e91, .82],
  [1050, 0xe8aec0, 0xc39aaa, .68],
  [1080, 0xd5a5c5, 0xa987a8, .52],
  [1120, 0x8690b5, 0x586381, .32],
  [1150, 0x1c2950, 0x141c34, .18],
  [1440, 0x0e1630, 0x0b1122, .14],
];

function daytimeSunOpacity(minute) {
  // O sol das imagens já está incorporado ao amanhecer e ao pôr do sol.
  // O sprite extra aparece apenas no panorama diurno, com entrada/saída suave.
  if (minute < 540) return 0;
  if (minute < 560) return THREE.MathUtils.clamp((minute - 540) / 20, 0, 1);
  if (minute < 950) return 1;
  if (minute < 970) return 1 - THREE.MathUtils.clamp((minute - 950) / 20, 0, 1);
  return 0;
}

export function createDayCycle(scene) {
  const lights = [];
  const lamps = [];
  scene.traverse((n) => {
    if (n.isHemisphereLight || n.isDirectionalLight) lights.push({ n, base: n.intensity, shadow: n.castShadow });
    if (n.isSpotLight && n.userData.nightBoost) lamps.push({ n, base: n.intensity });
  });
  const skyline = scene.getObjectByName('Skyline distante');

  const sun = disc(scene, paintSun, 34);
  const placeSun = (elevation, origin) => {
    sun.position.copy(skyDirection(SUN.u, elevation)).multiplyScalar(165);
    if (origin) sun.position.add(origin);
  };

  const sky = new THREE.Color();
  const fog = new THREE.Color();
  const other = new THREE.Color();
  let lastMinute = -1;
  let sunElevation = -2;
  let sunOpacity = 0;

  return (minute, cameraPosition) => {
    // O relógio avança em minutos inteiros; cores e intensidades não precisam
    // ser recalculadas a cada quadro.
    const currentMinute = Math.floor(Number.isFinite(minute) ? minute : 480);
    if (currentMinute !== lastMinute) {
      let i = KEYS.findIndex((k) => k[0] >= currentMinute);
      if (i < 1) i = i === 0 ? 1 : KEYS.length - 1;
      const a = KEYS[i - 1];
      const b = KEYS[i];
      const t = THREE.MathUtils.clamp((currentMinute - a[0]) / (b[0] - a[0]), 0, 1);
      const mix = (k) => a[k] + (b[k] - a[k]) * t;
      sky.setHex(a[1]).lerp(other.setHex(b[1]), t);
      fog.setHex(a[2]).lerp(other.setHex(b[2]), t);
      skyline?.material?.color?.copy(sky);
      scene.fog?.color.copy(fog);
      if (scene.background?.isColor) scene.background.copy(fog);

      const light = mix(3);
      // A cozinha mantém boa parte da luz para continuar jogável à noite.
      for (const l of lights) l.n.intensity = l.base * (l.shadow ? .65 + .35 * light : .3 + .7 * light);
      // Refletores de fachada: discretos de dia, mais fortes à noite.
      for (const l of lamps) l.n.intensity = l.base * THREE.MathUtils.clamp(1.7 - light * 1.1, .45, 1.6);

      const noon = Math.sin(Math.PI * THREE.MathUtils.clamp((currentMinute - 360) / 780, 0, 1));
      sunElevation = noon * 48 - 2;
      sunOpacity = daytimeSunOpacity(currentMinute);
      sun.material.opacity = sunOpacity;
      sun.visible = sunOpacity > 0.001;
      lastMinute = currentMinute;
    }

    // A panorâmica já contém o sol do amanhecer/entardecer e a lua/estrelas
    // noturnas. O sprite só complementa o céu azul diurno.
    if (sun.visible) placeSun(sunElevation, cameraPosition);
  };
}
