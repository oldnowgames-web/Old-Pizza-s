import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { makeRng } from './sky.js';

/**
 * Lojas da rua com vida: vitrine 3D com produtos e atendente, luz interna que
 * acende à noite, letreiro em relevo com ícone, porta com maçaneta e placa
 * ABERTO/FECHADO, toldo inclinado com babado e detalhes de calçada.
 *
 * Tudo de uma loja é mesclado em poucas malhas (cores por vértice) e o grupo
 * inteiro só aparece quando o jogador está perto.
 *
 * Sistema de coordenadas de cada loja ("local"): x para a direita de quem olha
 * a vitrine, y para cima, z para fora da parede (em direção à rua).
 */

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const PLAZA_END_Z = 53.6; // depois disso o piso é o concreto, mais baixo
const _frustum = new THREE.Frustum();
const _viewProj = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const SHOP_NPC_CULL_INTERVAL = 0.12;
const groundY = (worldZ) => (worldZ <= PLAZA_END_Z ? 0.04 : -0.11);

// Posições da vitrine e da porta dentro da textura 768x384 da fachada.
const TEX = { w: 768, h: 384, winX0: 40, winX1: 490, winY0: 150, winY1: 350, doorX0: 540, doorX1: 728, signY: 45 };

// Horário de fechamento (minutos do dia do jogo) e rótulo na porta.
const HOURS = {
  'CAFÉ AROMA': [1380, '8h–23h'], 'FARMÁCIA': [1380, '8h–23h'], 'PADARIA': [1230, '8h–20h30'],
  'LIVRARIA': [1200, '9h–20h'], 'FLORICULTURA': [1140, '9h–19h'], 'BARBEARIA': [1200, '9h–20h'],
  'SORVETERIA': [1380, '10h–23h'], 'MERCADINHO': [1320, '8h–22h'], 'ÓTICA VISTA': [1140, '9h–19h'],
};

// ---------------------------------------------------------------------------
// Construtor de malhas mescladas (cores por vértice)
// ---------------------------------------------------------------------------
const UP = new THREE.Vector3(0, 1, 0);
class Mesher {
  constructor(bake = true) {
    this.geos = [];
    this.bake = bake;
    this.base = new THREE.Matrix4();
    this.spots = []; // pessoas: viram os mesmos modelos 3D dos pedestres (attachPeople)
  }

  /** Executa fn com tudo deslocado/girado/escalado (para montar personagens e móveis). */
  frame(x, y, z, ry, s, fn) {
    const previous = this.base.clone();
    this.base.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(s, s, s)));
    fn();
    this.base.copy(previous);
  }

  put(geometry, color, matrix) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(this.base, matrix));
    const normal = g.attributes.normal;
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i++) {
      let s = 1;
      if (this.bake) {
        const ny = normal.getY(i);
        const nz = normal.getZ(i);
        s = Math.min(1.1, Math.max(0.45, 0.6 + 0.25 * Math.max(0, ny) + 0.3 * Math.max(0, nz) - 0.1 * Math.max(0, -ny)));
      }
      colors[i * 3] = rgb.r * s;
      colors[i * 3 + 1] = rgb.g * s;
      colors[i * 3 + 2] = rgb.b * s;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.geos.push(g);
  }

  matrix(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  }

  box(color, w, h, d, x, y, z, ry = 0, rz = 0, rx = 0) {
    this.put(new THREE.BoxGeometry(w, h, d), color, this.matrix(x, y, z, rx, ry, rz));
  }

  cyl(color, rt, rb, h, x, y, z, o = {}) {
    const { seg = 10, rx = 0, ry = 0, rz = 0, sx = 1, sz = 1 } = o;
    this.put(new THREE.CylinderGeometry(rt, rb, h, seg), color, this.matrix(x, y, z, rx, ry, rz, sx, 1, sz));
  }

  sph(color, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 8) {
    this.put(new THREE.SphereGeometry(r, seg, Math.max(4, seg - 2)), color, this.matrix(x, y, z, 0, 0, 0, sx, sy, sz));
  }

  tor(color, R, t, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1) {
    this.put(new THREE.TorusGeometry(R, t, 6, 14), color, this.matrix(x, y, z, rx, ry, rz, sx, sy, 1));
  }

  cone(color, r, h, x, y, z, rx = 0, rz = 0, seg = 10) {
    this.put(new THREE.ConeGeometry(r, h, seg), color, this.matrix(x, y, z, rx, 0, rz));
  }

  geo(geometry, color, x = 0, y = 0, z = 0, s = 1) {
    this.put(geometry, color, this.matrix(x, y, z, 0, 0, 0, s, s, s));
  }

  /** Triângulo visível dos dois lados. */
  tri(color, a, b, c) {
    for (const order of [[a, b, c], [a, c, b]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(order.flat(), 3));
      g.computeVertexNormals();
      this.put(g, color, new THREE.Matrix4());
    }
  }

  mesh(material) {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    this.geos.forEach((g) => g.dispose());
    this.geos = [];
    const mesh = new THREE.Mesh(merged, material);
    mesh.frustumCulled = true;
    return mesh;
  }
}

// ---------------------------------------------------------------------------
// Texturas pequenas, compartilhadas
// ---------------------------------------------------------------------------
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(c, { repeat = null, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

function glossTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  for (const [x, w, a] of [[40, 54, 0.5], [118, 18, 0.34], [150, 10, 0.22]]) {
    const grad = g.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, `rgba(235,246,255,${a})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.save();
    g.translate(128, 128);
    g.rotate(0.42);
    g.translate(-128, -128);
    g.fillStyle = grad;
    g.fillRect(x, -80, w, 420);
    g.restore();
  }
  return tex(c);
}

function glowTexture(kind) {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  if (kind === 'ground') {
    // Mancha de luz no chão: forte junto à parede, esvanece para a rua.
    const v = g.createLinearGradient(0, 0, 0, 128);
    v.addColorStop(0, 'rgba(255,255,255,.95)');
    v.addColorStop(0.45, 'rgba(255,255,255,.35)');
    v.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = v;
    g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = 'destination-in';
    const h = g.createLinearGradient(0, 0, 128, 0);
    h.addColorStop(0, 'rgba(0,0,0,0)');
    h.addColorStop(0.2, 'rgba(0,0,0,1)');
    h.addColorStop(0.8, 'rgba(0,0,0,1)');
    h.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = h;
    g.fillRect(0, 0, 128, 128);
  } else {
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,.9)');
    r.addColorStop(0.5, 'rgba(255,255,255,.3)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  }
  return tex(c);
}

function awningTextures(colors) {
  const stripe = canvas(64, 64);
  const s = stripe.getContext('2d');
  s.fillStyle = colors[0];
  s.fillRect(0, 0, 32, 64);
  s.fillStyle = colors[1];
  s.fillRect(32, 0, 32, 64);
  // Babado com bico arredondado em cada listra.
  const fringe = canvas(128, 96);
  const f = fringe.getContext('2d');
  f.clearRect(0, 0, 128, 96);
  for (let i = 0; i < 2; i++) {
    f.fillStyle = colors[i];
    f.fillRect(i * 64, 0, 64, 60);
    f.beginPath();
    f.arc(i * 64 + 32, 60, 32, 0, Math.PI);
    f.fill();
  }
  return { stripe: tex(stripe), fringe: tex(fringe) };
}

function doorSignTexture(open) {
  const c = canvas(160, 100);
  const g = c.getContext('2d');
  g.strokeStyle = '#d9d2c4';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(60, 2); g.lineTo(80, 22); g.lineTo(100, 2);
  g.stroke();
  g.fillStyle = open ? '#1f6e3f' : '#8d2323';
  g.beginPath();
  g.roundRect(8, 24, 144, 70, 10);
  g.fill();
  g.strokeStyle = '#f4ead2';
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(14, 30, 132, 58, 7);
  g.stroke();
  g.fillStyle = '#fff6e2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${open ? 36 : 32}px Arial`;
  g.fillText(open ? 'ABERTO' : 'FECHADO', 80, 60);
  return tex(c);
}

function plateTexture(hours) {
  const c = canvas(128, 100);
  const g = c.getContext('2d');
  g.fillStyle = '#e9e2d0';
  g.fillRect(0, 0, 128, 100);
  g.strokeStyle = '#8a7d63';
  g.lineWidth = 4;
  g.strokeRect(3, 3, 122, 94);
  g.fillStyle = '#3a342a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 19px Arial';
  g.fillText('HORÁRIO', 64, 24);
  g.font = 'bold 21px Arial';
  g.fillText('SEG–SÁB', 64, 52);
  g.font = 'bold 22px Arial';
  g.fillText(hours, 64, 78);
  return tex(c);
}

function chalkTexture(lines, bg = '#22302a') {
  const c = canvas(128, 176);
  const g = c.getContext('2d');
  g.fillStyle = '#6b4a2c';
  g.fillRect(0, 0, 128, 176);
  g.fillStyle = bg;
  g.fillRect(7, 7, 114, 162);
  g.fillStyle = '#f2efe2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach(([text, size, y, color]) => {
    g.font = `bold ${size}px Georgia, serif`;
    g.fillStyle = color || '#f2efe2';
    g.fillText(text, 64, y);
  });
  return tex(c);
}

function poleTexture() {
  const c = canvas(64, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#f4f0e6';
  g.fillRect(0, 0, 64, 128);
  for (let i = -1; i < 5; i++) {
    g.fillStyle = i % 2 ? '#b32323' : '#2146a8';
    g.beginPath();
    const y = i * 32;
    g.moveTo(0, y); g.lineTo(64, y + 32); g.lineTo(64, y + 48); g.lineTo(0, y + 16);
    g.fill();
  }
  return tex(c, { repeat: [1, 1] });
}

// ---------------------------------------------------------------------------
// Pessoas estilizadas (vultos coloridos)
// ---------------------------------------------------------------------------
function person(M, x, z, o = {}) {
  const { ry = 0, h = 1.62, seated = false, cape = 0, modelKey = null } = o;
  // Personagens internos usam o nível rebaixado do piso da vitrine.
  // Chamadas externas podem continuar informando y explicitamente.
  const floorY = Number.isFinite(M.floorY) ? M.floorY : 0;
  const y = Number.isFinite(o.y) ? o.y : floorY;
  // A pessoa é um modelo 3D (o mesmo dos pedestres), colocado por attachPeople().
  // modelKey permite escolher uma animação compatível com a função da pessoa,
  // em vez de sortear um personagem que talvez não tenha pose sentada.
  const at = new THREE.Vector3(x, y, z).applyMatrix4(M.base);
  M.spots.push({ x: at.x, y: at.y, z: at.z, ry, h, seated, cape, modelKey });
}

// ---------------------------------------------------------------------------
// Peças de mobiliário reutilizadas
// ---------------------------------------------------------------------------
const spread = (a, b, n, fn) => { for (let i = 0; i < n; i++) fn(n === 1 ? (a + b) / 2 : a + ((b - a) * i) / (n - 1), i); };
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];

function panel(c, color) {
  c.M.box(color, c.x1 - c.x0, c.yt - c.yf, 0.02, c.cx, (c.yt + c.yf) / 2, 0.04);
}

/** Estante de parede; devolve a altura das tábuas. */
function shelves(c, rows, wood = 0x7a5230, depth = 0.17) {
  const { M, x0, x1, yf, yt } = c;
  const bh = yt - yf;
  const ys = [];
  for (let i = 0; i < rows; i++) ys.push(yf + bh * (0.3 + (0.58 * i) / Math.max(1, rows - 1)));
  if (rows === 1) ys[0] = yf + bh * 0.55;
  ys.forEach((y) => M.box(wood, x1 - x0 - 0.04, 0.025, depth, c.cx, y, 0.04 + depth / 2));
  for (const ux of [x0 + 0.04, c.cx, x1 - 0.04]) M.box(wood, 0.025, ys[ys.length - 1] - yf + 0.05, depth, ux, yf + (ys[ys.length - 1] - yf) / 2, 0.04 + depth / 2);
  return ys;
}

function counter(c, xa, xb, { h = 0.8, body = 0x6b4a2e, top = 0xd8c3a0, zb = 0.4, zf = 0.66 } = {}) {
  const { M, yf } = c;
  const w = xb - xa;
  M.box(body, w, h, zf - zb, (xa + xb) / 2, yf + h / 2, (zb + zf) / 2);
  M.box(top, w + 0.04, 0.04, zf - zb + 0.05, (xa + xb) / 2, yf + h + 0.02, (zb + zf) / 2 + 0.01);
  return yf + h + 0.04;
}

function register(M, x, y, z) {
  M.box(0x2d2f33, 0.24, 0.1, 0.2, x, y + 0.05, z);
  M.box(0x1c1e22, 0.2, 0.15, 0.03, x, y + 0.17, z - 0.05, 0, 0, -0.35);
  M.box(0x9ee0c0, 0.15, 0.08, 0.01, x, y + 0.18, z - 0.035, 0, 0, -0.35);
}

function bottle(M, color, x, y, z, h = 0.2, r = 0.03, cap = 0xe8e6dc) {
  M.cyl(color, r, r, h * 0.62, x, y + h * 0.31, z, { seg: 8 });
  M.cyl(color, r * 0.4, r, h * 0.16, x, y + h * 0.7, z, { seg: 8 });
  M.cyl(color, r * 0.36, r * 0.36, h * 0.22, x, y + h * 0.89, z, { seg: 6 });
  M.cyl(cap, r * 0.4, r * 0.4, h * 0.05, x, y + h, z, { seg: 6 });
}

function mug(M, color, x, y, z, r = 0.04) {
  M.cyl(color, r, r * 0.85, r * 1.5, x, y + r * 0.75, z, { seg: 10 });
  M.tor(color, r * 0.55, r * 0.14, x + r * 1.05, y + r * 0.75, z, 0, 0, 0);
}

function fruitCrate(M, x, y, z, kind, rnd) {
  const colors = { apple: [0xc8281f, 0xd94a2b], orange: [0xf08a1c, 0xf29a2e], lemon: [0x9bbf2a, 0xb4cf3a], grape: [0x6a2c7a, 0x7d3a8d] }[kind];
  M.box(0xa57a47, 0.3, 0.11, 0.24, x, y + 0.055, z);
  for (let i = 0; i < 9; i++) M.sph(pick(rnd, colors), 0.05, x - 0.1 + (i % 3) * 0.1, y + 0.14, z - 0.07 + Math.floor(i / 3) * 0.07, 1, 1, 1, 6);
}

function plant(M, x, y, z, rnd, s = 1, pot = 0xb5623b) {
  M.cyl(pot, 0.12 * s, 0.09 * s, 0.2 * s, x, y + 0.1 * s, z, { seg: 8 });
  M.cyl(0x3b2a1c, 0.115 * s, 0.115 * s, 0.02, x, y + 0.2 * s, z, { seg: 8 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    M.sph(pick(rnd, [0x3f7a35, 0x4c8c3d, 0x2f6a2f]), 0.12 * s, x + Math.cos(a) * 0.09 * s, y + (0.36 + (i % 3) * 0.09) * s, z + Math.sin(a) * 0.09 * s, 1, 1.25, 1, 6);
  }
  M.sph(0x4c8c3d, 0.14 * s, x, y + 0.55 * s, z, 1, 1.2, 1, 6);
}

function pendants(c, xs, glow = 0xffd58a) {
  const { M, yt } = c;
  for (const x of xs) {
    M.cyl(0x222222, 0.006, 0.006, 0.3, x, yt - 0.15, 0.45, { seg: 4 });
    M.cone(0x2a2a2a, 0.09, 0.09, x, yt - 0.34, 0.45, 0, 0, 10);
    M.sph(glow, 0.04, x, yt - 0.4, 0.45, 1, 1, 1, 6);
  }
}

// ---------------------------------------------------------------------------
// Interiores por tipo de loja. c = contexto da vitrine (limites em coordenadas locais)
// ---------------------------------------------------------------------------
const INTERIOR = {
  'CAFÉ AROMA'(c) {
    const { M, P, x0, x1, yf, cx, rnd } = c;
    panel(c, 0xd9b98a);
    M.box(0x5a3a28, x1 - x0, 0.34, 0.02, cx, yf + 0.17, 0.045);
    const ys = shelves(c, 2, 0x3b2418);
    spread(x0 + 0.12, x1 - 0.12, 8, (x, i) => {
      if (i % 2) mug(M, pick(rnd, [0xf2efe6, 0xc2452f, 0x3f6e9c, 0xe3b04a]), x, ys[1] + 0.012, 0.15);
      else { M.cyl(0xe9e1cf, 0.05, 0.05, 0.14, x, ys[1] + 0.09, 0.14, { seg: 8 }); M.cyl(0x3a2a20, 0.052, 0.052, 0.03, x, ys[1] + 0.175, 0.14, { seg: 8 }); }
      M.box(pick(rnd, [0x7b4a2a, 0x2f2a26, 0xb5703a]), 0.1, 0.16, 0.06, x, ys[0] + 0.1, 0.14, 0.12);
      M.box(0xf2e3c0, 0.07, 0.06, 0.005, x, ys[0] + 0.11, 0.175, 0.12);
    });
    const ct = counter(c, cx - 0.2, x1 - 0.04, { body: 0x4a2f1f, top: 0xe5d2ae });
    // Máquina de espresso e vitrine de doces
    M.box(0xb9bcc0, 0.38, 0.3, 0.26, x1 - 0.32, ct + 0.15, 0.5);
    M.box(0x2d2d30, 0.38, 0.06, 0.27, x1 - 0.32, ct + 0.33, 0.5);
    for (const dx of [-0.09, 0.09]) { M.cyl(0x8a8d92, 0.03, 0.03, 0.06, x1 - 0.32 + dx, ct + 0.2, 0.64, { seg: 8 }); mug(M, 0xf2efe6, x1 - 0.32 + dx, ct + 0.0, 0.66, 0.03); }
    M.cyl(0xf4efe4, 0.14, 0.14, 0.02, cx + 0.08, ct + 0.01, 0.52, { seg: 14 });
    M.cyl(0xe9d7ae, 0.11, 0.11, 0.09, cx + 0.08, ct + 0.065, 0.52, { seg: 14 });
    M.sph(0xcf7f8a, 0.03, cx + 0.08, ct + 0.13, 0.52, 1, 1, 1, 6);
    spread(cx - 0.05, cx + 0.2, 3, (x, i) => M.sph(0xd89a4a, 0.045, x, ct + 0.04, 0.6, 1.5, 0.7, 0.8, 6));
    register(M, cx + 0.38, ct, 0.5);
    person(P, x1 - 0.55, 0.3, { shirt: 0x2f5d3a, apron: 0x6d4a2e, h: 1.55, hair: 0x4a2a18 });
    // Mesinha alta com banqueta
    M.cyl(0x2a2a2a, 0.01, 0.01, 0.68, x0 + 0.25, yf + 0.34, 0.5, { seg: 6 });
    M.cyl(0xe9d7b4, 0.18, 0.18, 0.03, x0 + 0.25, yf + 0.7, 0.5, { seg: 14 });
    M.cyl(0x2a2a2a, 0.12, 0.12, 0.02, x0 + 0.25, yf + 0.01, 0.5, { seg: 10 });
    mug(M, 0xc2452f, x0 + 0.28, yf + 0.715, 0.5, 0.035);
    pendants(c, [x0 + 0.25, cx + 0.1, x1 - 0.3]);
    M.box(0x1f2622, 0.34, 0.42, 0.015, x0 + 0.3, yf + 1.0, 0.045);
    for (let i = 0; i < 4; i++) M.box(0xf2efe2, 0.2 - i * 0.025, 0.012, 0.005, x0 + 0.3, yf + 1.12 - i * 0.07, 0.055);
  },

  'FARMÁCIA'(c) {
    const { M, P, x0, x1, yf, yt, cx, rnd } = c;
    panel(c, 0xe6efe8);
    const ys = shelves(c, 3, 0xf4f4ef);
    const packs = [0x2f8a62, 0x3a6fb0, 0xf4f4ef, 0xe0a030, 0x2f8a62, 0xd04a4a];
    ys.forEach((y, row) => spread(x0 + 0.1, x1 - 0.1, 11, (x, i) => {
      if ((i + row) % 3 === 0) bottle(M, pick(rnd, [0xd98a2a, 0x2f6aa0, 0xf4f0e0]), x, y + 0.012, 0.14, 0.16, 0.025);
      else M.box(pick(rnd, packs), 0.07, 0.1 + rnd() * 0.05, 0.06, x, y + 0.07, 0.14);
    }));
    // Cruz verde na parede
    M.box(0x32c27a, 0.1, 0.34, 0.02, cx - 0.35, yt - 0.28, 0.05);
    M.box(0x32c27a, 0.34, 0.1, 0.02, cx - 0.35, yt - 0.28, 0.05);
    const ct = counter(c, cx - 0.05, x1 - 0.04, { body: 0xf1f1ec, top: 0x7ed0b0 });
    register(M, x1 - 0.2, ct, 0.5);
    for (let i = 0; i < 4; i++) M.box(pick(rnd, packs), 0.08, 0.1, 0.06, cx + 0.12 + i * 0.1, ct + 0.05, 0.56);
    person(P, cx + 0.35, 0.3, { shirt: 0xf4f4f0, pants: 0x3a4a5a, h: 1.58, hair: 0x6b3a22 });
    // Balança de farmácia
    M.box(0xd9dcdf, 0.28, 0.08, 0.28, x0 + 0.22, yf + 0.04, 0.5);
    M.cyl(0xd9dcdf, 0.03, 0.03, 0.9, x0 + 0.22, yf + 0.5, 0.58, { seg: 6 });
    M.box(0x1d2a24, 0.16, 0.12, 0.04, x0 + 0.22, yf + 0.95, 0.54);
    M.box(0xf4f4f0, 0.5, 0.012, 0.18, cx - 0.35, yt - 0.03, 0.3, 0);
  },

  'PADARIA'(c) {
    const { M, P, x0, x1, yf, cx, rnd } = c;
    panel(c, 0xf1dcae);
    const ys = shelves(c, 3, 0x8a5a2e, 0.19);
    const breads = [0xc98a3e, 0xb4722e, 0xd9a24e, 0x9a5a26];
    ys.forEach((y, row) => spread(x0 + 0.1, x1 - 0.1, 7, (x, i) => {
      M.box(0xb0814a, 0.16, 0.06, 0.15, x, y + 0.04, 0.15);
      if ((i + row) % 2) for (let k = 0; k < 3; k++) M.cyl(pick(rnd, breads), 0.022, 0.022, 0.26, x - 0.04 + k * 0.04, y + 0.12, 0.15, { rz: 0.35 + k * 0.05, seg: 6 });
      else spread(x - 0.045, x + 0.045, 2, (bx) => M.sph(pick(rnd, breads), 0.06, bx, y + 0.1, 0.15, 1, 0.65, 0.8, 7));
    }));
    const ct = counter(c, cx - 0.35, x1 - 0.04, { body: 0xf4efe2, top: 0x8a5a2e });
    // Vitrine: pães e bolo
    M.box(0xdfe6ea, 0.5, 0.16, 0.22, cx + 0.05, ct + 0.08, 0.54);
    spread(cx - 0.14, cx + 0.24, 5, (x) => M.sph(pick(rnd, breads), 0.05, x, ct + 0.19, 0.54, 1.3, 0.7, 0.9, 6));
    M.cyl(0xf4eee0, 0.13, 0.13, 0.015, x1 - 0.3, ct + 0.1, 0.54, { seg: 14 });
    M.cyl(0xe8c2cf, 0.1, 0.1, 0.1, x1 - 0.3, ct + 0.16, 0.54, { seg: 14 });
    M.sph(0xc82f3a, 0.03, x1 - 0.3, ct + 0.24, 0.54, 1, 1, 1, 6);
    register(M, x1 - 0.1, ct, 0.46);
    person(P, cx + 0.1, 0.3, { shirt: 0xf4f4ef, apron: 0xd9c8a0, hat: 0xf8f8f4, h: 1.6, hair: 0x2a1c14 });
    // Cesto de baguetes no chão
    M.cyl(0xa0733c, 0.16, 0.13, 0.32, x0 + 0.3, yf + 0.16, 0.5, { seg: 12 });
    for (let k = 0; k < 6; k++) M.cyl(0xc98a3e, 0.025, 0.025, 0.55, x0 + 0.23 + (k % 3) * 0.06, yf + 0.5, 0.45 + Math.floor(k / 3) * 0.07, { rz: (k - 2.5) * 0.06, seg: 6 });
  },

  'LIVRARIA'(c) {
    const { M, P, x0, x1, yf, yt, cx, rnd } = c;
    panel(c, 0x4a3426);
    const ys = shelves(c, 4, 0x2b1d14, 0.2);
    const spines = [0xa83a32, 0x2f5f8a, 0x3f7a4a, 0xd9a83a, 0x6a3f7a, 0xe8e2d0, 0x1f3a5a, 0xb8683a];
    ys.forEach((y) => {
      let x = x0 + 0.06;
      while (x < x1 - 0.1) {
        const w = 0.03 + rnd() * 0.035;
        const h = 0.16 + rnd() * 0.1;
        M.box(pick(rnd, spines), w, h, 0.14, x + w / 2, y + 0.0125 + h / 2, 0.15, 0, rnd() < 0.08 ? 0.22 : 0);
        x += w + 0.004;
      }
    });
    // Mesa com livros e abajur
    M.box(0x8a5a30, 0.5, 0.05, 0.26, x0 + 0.34, yf + 0.7, 0.54);
    for (const lx of [-0.2, 0.2]) M.box(0x8a5a30, 0.04, 0.7, 0.04, x0 + 0.34 + lx, yf + 0.35, 0.54);
    for (let i = 0; i < 4; i++) M.box(pick(rnd, spines), 0.2 - i * 0.015, 0.035, 0.15, x0 + 0.26, yf + 0.745 + i * 0.037, 0.54, i * 0.2);
    M.cyl(0x2a2a2a, 0.012, 0.012, 0.22, x0 + 0.5, yf + 0.84, 0.56, { seg: 6 });
    M.cone(0xf5cf6a, 0.07, 0.09, x0 + 0.5, yf + 0.98, 0.56, 0, 0, 10);
    const ct = counter(c, cx + 0.15, x1 - 0.04, { body: 0x3a281c, top: 0xb08a58 });
    register(M, x1 - 0.2, ct, 0.5);
    for (let i = 0; i < 3; i++) M.box(pick(rnd, spines), 0.17, 0.03, 0.12, cx + 0.4, ct + 0.015 + i * 0.03, 0.54, i * 0.3);
    person(P, cx + 0.45, 0.31, { shirt: 0x7a3a3a, pants: 0x2a2a34, h: 1.6, hair: 0x1f1510 });
    person(P, x0 + 0.34, 0.22, { shirt: 0x3f6e9c, pants: 0x3a3a42, h: 1.62, hair: 0x6b4a2a, ry: 0.15 });
  },

  'FLORICULTURA'(c) {
    const { M, P, x0, x1, yf, yt, cx, rnd } = c;
    panel(c, 0xdfe9cf);
    const ys = shelves(c, 2, 0xf1eee2, 0.16);
    spread(x0 + 0.12, x1 - 0.12, 7, (x, i) => {
      plant(M, x, ys[1] + 0.012, 0.13, rnd, 0.52, pick(rnd, [0xc4673c, 0xe8e2d0, 0x7a8a9a]));
      M.cyl(0xe8e2d0, 0.05, 0.04, 0.09, x, ys[0] + 0.06, 0.13, { seg: 8 });
      M.sph(pick(rnd, [0xe86a8a, 0xf4cf4a, 0xffffff, 0xb36ad8]), 0.07, x, ys[0] + 0.15, 0.13, 1, 0.9, 1, 7);
    });
    const colors = [0xe3405a, 0xf4cf3a, 0xf2f2ee, 0xc66ad8, 0xf2884a, 0xff8fb0];
    // Degraus com baldes de flores
    M.box(0xb58a58, 0.9, 0.12, 0.34, x1 - 0.5, yf + 0.06, 0.55);
    M.box(0xb58a58, 0.9, 0.12, 0.3, x1 - 0.5, yf + 0.18, 0.4);
    [[0.55, 0.12], [0.4, 0.24]].forEach(([z, y], row) => spread(x1 - 0.85, x1 - 0.15, 4, (x, i) => {
      M.cyl(0xb7bcc0, 0.075, 0.062, 0.14, x, yf + y + 0.07, z, { seg: 10 });
      const col = colors[(i * 2 + row) % colors.length];
      for (let k = 0; k < 6; k++) {
        const fx = x + (rnd() - 0.5) * 0.1;
        const fz = z + (rnd() - 0.5) * 0.08;
        const top = yf + y + 0.3 + rnd() * 0.14;
        M.cyl(0x3a7a35, 0.006, 0.006, top - (yf + y + 0.14), fx, (top + yf + y + 0.14) / 2, fz, { seg: 4 });
        M.sph(col, 0.04, fx, top, fz, 1, 0.8, 1, 6);
      }
    }));
    // Balcão pequeno com florista
    const ct = counter(c, x0 + 0.05, x0 + 0.55, { h: 0.78, body: 0xf1eee2, top: 0x7a5a3a });
    register(M, x0 + 0.4, ct, 0.5);
    for (let k = 0; k < 5; k++) M.sph(colors[k], 0.045, x0 + 0.17 + k * 0.03, ct + 0.1, 0.55, 1, 1, 1, 6);
    M.cyl(0xe8e2d0, 0.06, 0.05, 0.12, x0 + 0.2, ct + 0.06, 0.56, { seg: 8 });
    person(P, x0 + 0.3, 0.3, { shirt: 0xf4f4ee, apron: 0x3f7a4a, h: 1.58, hair: 0x7a4a22 });
    plant(M, cx - 0.1, yf, 0.55, rnd, 1.3, 0x7a5a3a);
  },

  'BARBEARIA'(c) {
    const { M, P, x0, x1, yf, cx, rnd } = c;
    panel(c, 0x263d43);

    // Uma estação principal, organizada e alinhada: espelho, luzes laterais e bancada.
    const chairX = cx - 0.28;
    const chairZ = 0.42;
    const mirrorY = yf + 1.03;
    M.box(0x3a2418, 0.94, 1.04, 0.035, chairX, mirrorY, 0.045);
    M.box(0xa9cfdc, 0.84, 0.94, 0.012, chairX, mirrorY, 0.069);
    // Reflexo diagonal discreto, sem atravessar o rosto do cliente.
    M.box(0xd7ecf4, 0.075, 0.78, 0.004, chairX - 0.25, mirrorY, 0.078, 0, 0, 0.18);
    // Filetes de luz quente nas laterais do espelho.
    M.box(0xd5b77d, 0.025, 0.88, 0.018, chairX - 0.48, mirrorY, 0.065);
    M.box(0xd5b77d, 0.025, 0.88, 0.018, chairX + 0.48, mirrorY, 0.065);

    // Bancada de madeira com produtos organizados.
    M.box(0x3a2418, 1.62, 0.045, 0.16, cx + 0.02, yf + 0.50, 0.12);
    M.box(0x765038, 1.56, 0.018, 0.145, cx + 0.02, yf + 0.53, 0.12);
    spread(cx - 0.68, cx + 0.66, 7, (x, i) => {
      const colors = [0x2f5f8a, 0xb83a32, 0xe8e2d0, 0x3f7a4a];
      bottle(M, colors[i % colors.length], x, yf + 0.545, 0.12, i % 2 ? 0.15 : 0.18, 0.023);
    });

    // Cadeira única de barbeiro: base metálica, assento acolchoado, encosto,
    // braços e apoio para os pés. A cadeira fica exatamente sob o espelho.
    M.cyl(0x777e84, 0.16, 0.17, 0.045, chairX, yf + 0.025, chairZ, { seg: 12 });
    M.cyl(0x9fa3a8, 0.052, 0.052, 0.31, chairX, yf + 0.20, chairZ, { seg: 8 });
    M.cyl(0x555b60, 0.095, 0.11, 0.055, chairX, yf + 0.36, chairZ, { seg: 10 });
    M.box(0x64232b, 0.48, 0.12, 0.43, chairX, yf + 0.44, chairZ);
    M.box(0x702a32, 0.45, 0.54, 0.12, chairX, yf + 0.76, chairZ - 0.20, 0, 0, 0.10);
    M.box(0x4b1d24, 0.25, 0.16, 0.10, chairX, yf + 1.08, chairZ - 0.22);
    // Apoios laterais com suportes metálicos.
    for (const side of [-1, 1]) {
      M.box(0x33383c, 0.045, 0.20, 0.045, chairX + side * 0.26, yf + 0.52, chairZ + 0.015);
      M.box(0x252a2e, 0.075, 0.065, 0.31, chairX + side * 0.26, yf + 0.63, chairZ + 0.015);
    }
    // Apoio frontal para os pés.
    M.box(0x858b90, 0.39, 0.045, 0.17, chairX, yf + 0.22, 0.68);
    M.box(0x747a80, 0.045, 0.20, 0.045, chairX, yf + 0.30, 0.59);

    // A cadeira permanece vazia para evitar o personagem/capa sobrepostos
    // ao encosto na vista através da vitrine. O barbeiro continua na estação.
    person(P, cx + 0.70, 0.13, {
      modelKey: 'man-casual', h: 1.68, ry: -1.05,
    });

    // Carrinho baixo de ferramentas no lado oposto à cadeira.
    const cartX = x1 - 0.22;
    M.box(0x3a3029, 0.30, 0.40, 0.25, cartX, yf + 0.23, 0.42);
    M.box(0x8a8d92, 0.32, 0.035, 0.27, cartX, yf + 0.45, 0.42);
    M.box(0x8a8d92, 0.32, 0.025, 0.27, cartX, yf + 0.20, 0.42);
    M.box(0xf4f0e6, 0.13, 0.045, 0.10, cartX - 0.04, yf + 0.49, 0.42);
  },

  'SORVETERIA'(c) {
    const { M, P, x0, x1, yf, yt, cx, rnd } = c;
    panel(c, 0xf6d6df);
    M.box(0xbfe5df, x1 - x0, 0.3, 0.02, cx, yf + 0.15, 0.045);
    // Cardápio colorido
    M.box(0x2e6a78, 0.7, 0.5, 0.02, cx - 0.3, yf + 1.05, 0.05);
    const flavors = [0xf2a8c4, 0xbfe5d0, 0xf6e08a, 0x8a5a3a, 0xc9a8e8, 0xf6f0e0, 0xf2884a];
    for (let i = 0; i < 6; i++) { M.box(flavors[i], 0.1, 0.1, 0.008, cx - 0.55 + (i % 3) * 0.25, yf + 1.2 - Math.floor(i / 3) * 0.2, 0.062); M.box(0xf2efe6, 0.1, 0.012, 0.008, cx - 0.55 + (i % 3) * 0.25, yf + 1.12 - Math.floor(i / 3) * 0.2, 0.062); }
    // Freezer com potes e bolas
    const h = 0.78;
    M.box(0xf6a8c4, 1.35, h, 0.32, cx + 0.1, yf + h / 2, 0.52);
    M.box(0xeaf4f6, 1.37, 0.04, 0.34, cx + 0.1, yf + h + 0.02, 0.52);
    spread(cx - 0.45, cx + 0.65, 6, (x, i) => {
      const col = flavors[i % flavors.length];
      M.cyl(0xf2f2ee, 0.085, 0.075, 0.09, x, yf + h + 0.09, 0.52, { seg: 10 });
      M.sph(col, 0.085, x, yf + h + 0.15, 0.52, 1, 0.8, 1, 8);
      M.sph(col, 0.06, x + 0.02, yf + h + 0.2, 0.5, 1, 0.9, 1, 6);
    });
    // Casquinhas
    M.box(0xd9b878, 0.12, 0.16, 0.12, x1 - 0.14, yf + 0.6, 0.18);
    spread(x1 - 0.2, x1 - 0.08, 3, (x) => M.cone(0xd9a85a, 0.028, 0.12, x, yf + 0.7, 0.18, Math.PI));
    person(P, cx - 0.05, 0.3, { shirt: 0xf6a8c4, apron: 0xf4f4f0, hat: 0xf4f4f0, h: 1.56, hair: 0x4a2a18 });
    // Banquinho
    M.cyl(0xf2884a, 0.13, 0.13, 0.04, x0 + 0.2, yf + 0.45, 0.5, { seg: 12 });
    M.cyl(0x8a8d92, 0.02, 0.02, 0.44, x0 + 0.2, yf + 0.22, 0.5, { seg: 6 });
  },

  'MERCADINHO'(c) {
    const { M, P, x0, x1, yf, yt, cx, rnd } = c;
    panel(c, 0xf1eed2);
    const ys = shelves(c, 3, 0x8a8f86, 0.2);
    const cans = [0xc2382f, 0x2f6aa0, 0xe0a030, 0x3f8a4a, 0xe8e2d0];
    ys.forEach((y, row) => spread(x0 + 0.1, x1 - 0.1, 10, (x, i) => {
      if ((i + row) % 3 === 0) M.box(pick(rnd, cans), 0.09, 0.15, 0.07, x, y + 0.09, 0.15);
      else if ((i + row) % 3 === 1) M.cyl(pick(rnd, cans), 0.035, 0.035, 0.11, x, y + 0.07, 0.15, { seg: 8 });
      else bottle(M, pick(rnd, [0x3f8a4a, 0xd9a83a, 0xc2382f]), x, y + 0.012, 0.15, 0.2, 0.03);
    }));
    // Geladeira de bebidas
    M.box(0xdde8ee, 0.5, 1.2, 0.3, x0 + 0.27, yf + 0.6, 0.3);
    M.box(0x9fc6d8, 0.4, 1.05, 0.01, x0 + 0.27, yf + 0.62, 0.455);
    [0.25, 0.55, 0.85].forEach((y) => spread(x0 + 0.13, x0 + 0.41, 4, (x, i) => bottle(M, pick(rnd, [0xc2382f, 0x3f8a4a, 0x2f6aa0, 0xe0a030]), x, yf + y, 0.42, 0.18, 0.022)));
    fruitCrate(M, cx - 0.1, yf, 0.55, 'apple', rnd);
    fruitCrate(M, cx + 0.25, yf, 0.55, 'orange', rnd);
    M.box(0xb58a58, 0.3, 0.2, 0.24, cx + 0.25, yf + 0.0, 0.55);
    const ct = counter(c, cx + 0.5, x1 - 0.04, { body: 0x4a6a3a, top: 0xe6e0c8 });
    register(M, x1 - 0.2, ct, 0.5);
    person(P, cx + 0.78, 0.3, { shirt: 0x3f8a4a, apron: 0xf1eed2, h: 1.62, hair: 0x2a1c14 });
  },

  'ÓTICA VISTA'(c) {
    const { M, P, x0, x1, yf, yt, cx, rnd } = c;
    panel(c, 0xe3e0ee);
    M.box(0xf4f2f8, x1 - x0 - 0.04, 0.04, 0.02, cx, yf + 0.9, 0.04);
    // Expositor de armações
    M.box(0xc9c3e0, x1 - x0 - 0.06, 1.0, 0.04, cx, yf + 1.0, 0.05);
    const frames = [0x1f1f24, 0x8a3a3a, 0x2f5f8a, 0xc9a24a, 0x6a3f7a, 0x2a6a4a, 0xe8e2d0];
    [0.75, 1.05, 1.35].forEach((y) => spread(x0 + 0.14, x1 - 0.14, 7, (x, i) => {
      const col = frames[(i + Math.round(y * 5)) % frames.length];
      for (const gx of [-0.06, 0.06]) M.tor(col, 0.04, 0.007, x + gx, yf + y, 0.07, 0, 0, 0, 1.15, 0.85);
      M.box(col, 0.035, 0.01, 0.01, x, yf + y + 0.01, 0.07);
      M.box(0xe8e2ee, 0.2, 0.012, 0.005, x, yf + y - 0.075, 0.058);
    }));
    // Cartaz de teste visual
    M.box(0xf8f8f4, 0.26, 0.34, 0.01, x0 + 0.2, yf + 1.2, 0.07);
    [0.06, 0.04, 0.03, 0.02].forEach((s, i) => M.box(0x1a1a1a, s * 2.2, s, 0.004, x0 + 0.2, yf + 1.32 - i * 0.075, 0.078));
    const ct = counter(c, cx - 0.1, x1 - 0.04, { body: 0xf4f2f8, top: 0x4a4a64 });
    register(M, x1 - 0.2, ct, 0.5);
    M.box(0x4a4a64, 0.14, 0.2, 0.1, cx + 0.08, ct + 0.1, 0.54);
    M.box(0x9fc6d8, 0.12, 0.16, 0.01, cx + 0.08, ct + 0.12, 0.6, 0, 0, -0.1);
    person(P, cx + 0.35, 0.3, { shirt: 0xf4f4f0, pants: 0x4a4a64, h: 1.6, hair: 0x2a1c14 });
    M.cyl(0x2a2a2a, 0.12, 0.12, 0.02, x0 + 0.3, yf + 0.01, 0.52, { seg: 10 });
    M.cyl(0x2a2a2a, 0.012, 0.012, 1.1, x0 + 0.3, yf + 0.55, 0.52, { seg: 6 });
    M.box(0xa9cfdc, 0.22, 0.3, 0.012, x0 + 0.3, yf + 1.18, 0.52);
  },
};

// ---------------------------------------------------------------------------
// Ícones dos letreiros (peças de uma cor só, para brilhar como neon)
// ---------------------------------------------------------------------------
const ICONS = {
  'CAFÉ AROMA'(N) { N.cyl(1, 0.09, 0.07, 0.15, 0, 0, 0, { seg: 12 }); N.tor(1, 0.06, 0.012, 0.1, 0, 0, 0, 0, 0, 1, 1.1); N.box(1, 0.26, 0.02, 0.05, 0, -0.1, 0); N.box(1, 0.012, 0.1, 0.02, -0.03, 0.15, 0, 0, 0.3); N.box(1, 0.012, 0.1, 0.02, 0.03, 0.15, 0, 0, -0.3); },
  'FARMÁCIA'(N) { N.box(1, 0.11, 0.34, 0.05, 0, 0, 0); N.box(1, 0.34, 0.11, 0.05, 0, 0, 0); },
  'PADARIA'(N) { N.sph(1, 0.17, 0, 0, 0, 1, 0.55, 0.4, 10); for (const x of [-0.07, 0, 0.07]) N.box(0x000000, 0.012, 0.09, 0.02, x, 0.02, 0.07, 0, 0.5); },
  'LIVRARIA'(N) { N.box(1, 0.17, 0.24, 0.03, -0.09, 0, 0, 0.35); N.box(1, 0.17, 0.24, 0.03, 0.09, 0, 0, -0.35); },
  'FLORICULTURA'(N) { for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; N.sph(1, 0.06, Math.cos(a) * 0.09, 0.08 + Math.sin(a) * 0.09, 0, 1, 1, 0.6, 7); } N.sph(1, 0.045, 0, 0.08, 0.02, 1, 1, 1, 7); N.cyl(1, 0.012, 0.012, 0.22, 0, -0.1, 0, { seg: 5 }); N.sph(1, 0.05, 0.06, -0.1, 0, 1.6, 0.5, 0.5, 6); },
  'BARBEARIA'(N) { N.box(1, 0.03, 0.32, 0.03, -0.04, 0.06, 0, 0, 0.35); N.box(1, 0.03, 0.32, 0.03, 0.04, 0.06, 0, 0, -0.35); N.tor(1, 0.05, 0.014, -0.1, -0.12, 0, 0, 0, 0, 1, 1.3); N.tor(1, 0.05, 0.014, 0.1, -0.12, 0, 0, 0, 0, 1, 1.3); },
  'SORVETERIA'(N) { N.cone(1, 0.075, 0.22, 0, -0.06, 0, Math.PI); N.sph(1, 0.085, 0, 0.1, 0, 1, 1, 0.7, 9); N.sph(1, 0.06, 0, 0.2, 0, 1, 1, 0.7, 8); },
  'MERCADINHO'(N) { N.cyl(1, 0.055, 0.055, 0.2, 0, -0.03, 0, { seg: 9 }); N.cyl(1, 0.026, 0.05, 0.08, 0, 0.11, 0, { seg: 9 }); N.cyl(1, 0.026, 0.026, 0.1, 0, 0.19, 0, { seg: 8 }); N.cyl(1, 0.034, 0.034, 0.03, 0, 0.255, 0, { seg: 8 }); },
  'ÓTICA VISTA'(N) { N.tor(1, 0.085, 0.015, -0.1, 0, 0, 0, 0, 0, 1.1, 0.9); N.tor(1, 0.085, 0.015, 0.1, 0, 0, 0, 0, 0, 1.1, 0.9); N.box(1, 0.06, 0.02, 0.02, 0, 0.02, 0); N.box(1, 0.06, 0.02, 0.02, -0.21, 0.04, -0.03); N.box(1, 0.06, 0.02, 0.02, 0.21, 0.04, -0.03); },
};

// Calçada: o que cada loja põe em frente à porta.
const SIDEWALK = {
  'CAFÉ AROMA': { tables: true, board: [['CAFÉ', 24, 46, '#f6d9a0'], ['hoje', 16, 76, '#bfe0f0'], ['R$ 5,00', 22, 104, '#f6d9a0'], ['expresso', 14, 132, '#f2efe2']] },
  'PADARIA': { board: [['PÃO', 28, 40, '#f6d9a0'], ['QUENTINHO', 15, 72, '#f2efe2'], ['saindo agora', 14, 104, '#bfe0f0'], ['R$ 0,70', 22, 138, '#f6d9a0']] },
  'SORVETERIA': { tables: true, board: [['SORVETE', 22, 40, '#f6c0d6'], ['2 bolas', 20, 76, '#f2efe2'], ['R$ 9', 30, 116, '#f6d9a0']], boardBg: '#2e5a68' },
  'MERCADINHO': { board: [['OFERTA', 24, 44, '#f6e07a'], ['do dia', 16, 74, '#f2efe2'], ['frutas', 18, 108, '#bfe8a0'], ['R$ 4,99/kg', 15, 140, '#f6e07a']] },
  'FLORICULTURA': { board: [['FLORES', 22, 44, '#f6b0d0'], ['frescas', 16, 76, '#f2efe2'], ['buquê R$ 29', 14, 112, '#f6e07a']] },
};

// ---------------------------------------------------------------------------
// Montagem
// ---------------------------------------------------------------------------
export function buildShopDetails(scene, world, slots) {
  if (!slots.length) return { update() {}, setMinute() {}, attachPeople() {} };
  const rnd = makeRng(55012);
  const shops = [];
  const gloss = glossTexture();
  const groundGlow = glowTexture('ground');
  const radialGlow = glowTexture('radial');
  const pole = poleTexture();

  // Materiais compartilhados
  const interiorMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfe6f4, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.3, depthWrite: false });
  const glossMat = new THREE.MeshBasicMaterial({ map: gloss, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2522, roughness: 0.5, metalness: 0.5 });
  const signMats = { open: new THREE.MeshBasicMaterial({ map: doorSignTexture(true), transparent: true, toneMapped: false, side: THREE.DoubleSide }), closed: new THREE.MeshBasicMaterial({ map: doorSignTexture(false), transparent: true, toneMapped: false, side: THREE.DoubleSide }) };
  const poleMat = new THREE.MeshStandardMaterial({ map: pole, roughness: 0.4, metalness: 0.1, emissive: 0xffffff, emissiveMap: pole, emissiveIntensity: 0.0 });
  const matMat = new THREE.MeshStandardMaterial({ color: 0x4b3a2a, roughness: 1 });
  const barberCapeMat = new THREE.MeshStandardMaterial({ color: 0xe4e2dc, roughness: 0.96, side: THREE.DoubleSide });
  const barberCapeGeometry = (() => {
    // Pano trapezoidal de tecido nas costas: substitui o cone pontudo que
    // atravessava o corpo do cliente e parecia um grande triângulo.
    const positions = [
      -0.14, 1.22, -0.075, 0, 1.22, -0.105, 0.14, 1.22, -0.075,
      -0.21, 0.96, -0.085, 0, 0.96, -0.125, 0.21, 0.96, -0.085,
      -0.27, 0.64, -0.09, 0, 0.64, -0.135, 0.27, 0.64, -0.09,
    ];
    const indices = [];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        const a = row * 3 + col;
        const b = a + 1;
        const c = a + 3;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  })();
  const hoursTex = new Map();
  const chalkTex = new Map();

  const fontPromise = new FontLoader()
    .loadAsync(new URL('../assets/fonts/poppins-bold-signs.typeface.json', import.meta.url).href)
    .catch((error) => { console.warn('Fonte dos letreiros não carregou; letreiros planos mantidos.', error); return null; });

  for (const slot of slots) {
    const { def, bx, frontZ, W, H, plane } = slot;
    const f = slot.dir > 0 ? 1 : -1; // +1: fachada voltada para +z (lado do pátio); -1: voltada para -z
    const name = def.name;
    const group = new THREE.Group();
    group.name = `Loja: ${name}`;
    group.position.set(bx, 0, frontZ);
    group.rotation.y = f > 0 ? 0 : Math.PI;
    // Detalhes finos (interior, vidros, calçada) só desenhados de perto.
    const detail = new THREE.Group();
    group.add(detail);
    const toWorld = (x, z) => [bx + f * x, frontZ + f * z];
    const gy = (z) => slot.groundY ?? groundY(frontZ + f * z);
    const shop = { name, group, W, H, def, rnd: makeRng(900 + shops.length * 31) };
    shop.closeMin = (HOURS[name] || [1320])[0];

    // Medidas da vitrine e da porta a partir da textura pintada
    const xOf = (px) => (px / TEX.w - 0.5) * W;
    const yOf = (py) => (1 - py / TEX.h) * H;
    const vx0 = xOf(TEX.winX0) + 0.04;
    const vx1 = xOf(TEX.winX1) - 0.04;
    const vy0 = yOf(TEX.winY1) + 0.03;
    const vy1 = yOf(TEX.winY0) - 0.03;
    const doorL = xOf(TEX.doorX0);
    const doorR = xOf(TEX.doorX1);
    const doorC = (doorL + doorR) / 2;
    const D = 0.7; // profundidade da vitrine saliente
    // O piso interno acompanha a cota da calçada, com um pequeno ressalto.
    // Móveis, expositores e personagens descem juntos através de c.yf.
    const interiorFloorY = Math.max(0.02, gy(0) - 0.02);
    const c = { M: new Mesher(true), P: new Mesher(true), x0: vx0 + 0.03, x1: vx1 - 0.03, yf: interiorFloorY, yt: vy1 - 0.14, cx: (vx0 + vx1) / 2, bw: vx1 - vx0, rnd: shop.rnd, W, H };
    const { M, P } = c;
    // Os props e personagens compartilham a mesma cota de piso, agora rebaixada.
    P.floorY = c.yf;

    // --- Vitrine saliente: base, lateral, teto, quadro de vidro ---
    const dark = new THREE.Color(def.awning[0]).multiplyScalar(0.45).getHex();
    M.box(dark, vx1 - vx0, 0.1, D, c.cx, c.yf - 0.05, D / 2);
    M.box(0x6a5c4e, vx1 - vx0, 0.06, D, c.cx, c.yf, D / 2);
    for (const sx of [vx0, vx1]) M.box(0x3a302a, 0.03, vy1 - c.yf, D, sx, (c.yf + vy1) / 2, D / 2);
    M.box(0x3a302a, vx1 - vx0, 0.12, D, c.cx, vy1 - 0.06, D / 2);
    M.box(0xfff1c8, vx1 - vx0 - 0.1, 0.012, 0.1, c.cx, vy1 - 0.126, D * 0.55); // faixa de luz do teto
    INTERIOR[name]?.(c);

    // Estrutura de metal da vitrine (na frente do vidro)
    const F = new Mesher(false);
    const fw = vx1 - vx0;
    F.box(0x2a2522, fw + 0.06, 0.06, 0.06, c.cx, c.yf, D);
    F.box(0x2a2522, fw + 0.06, 0.07, 0.06, c.cx, vy1 - 0.05, D);
    for (const px of [vx0, c.cx, vx1]) F.box(0x2a2522, 0.045, vy1 - c.yf, 0.05, px, (c.yf + vy1) / 2, D);
    // Porta: batentes, travessa, maçanetas e rodapé de metal
    for (const px of [doorL - 0.03, doorR + 0.03]) F.box(0x2a2522, 0.07, vy1 + 0.04, 0.13, px, (vy1 + 0.04) / 2, 0.09);
    F.box(0x2a2522, doorR - doorL + 0.13, 0.08, 0.13, doorC, vy1 + 0.01, 0.09);
    F.box(0x2a2522, 0.05, vy1, 0.09, doorC, vy1 / 2, 0.08);
    for (const hx of [-0.07, 0.07]) {
      F.cyl(0xc9ccd0, 0.014, 0.014, 0.42, doorC + hx, 1.0, 0.15, { seg: 8 });
      F.box(0xc9ccd0, 0.02, 0.02, 0.06, doorC + hx, 0.84, 0.12);
      F.box(0xc9ccd0, 0.02, 0.02, 0.06, doorC + hx, 1.2, 0.12);
    }
    for (const side of [-1, 1]) F.box(0x8a8d92, (doorR - doorL) / 2 - 0.08, 0.2, 0.02, doorC + side * ((doorR - doorL) / 4 + 0.01), 0.14, 0.075);
    const frameMesh = F.mesh(frameMat);
    if (frameMesh) detail.add(frameMesh);

    // Vidro e reflexo (vitrine e porta)
    const pane = (x0, x1, y0, y1, z) => {
      const w = x1 - x0;
      const h = y1 - y0;
      const g = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
      g.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
      detail.add(g);
      const r = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glossMat);
      r.position.set((x0 + x1) / 2, (y0 + y1) / 2, z + 0.004);
      detail.add(r);
    };
    pane(vx0, vx1, c.yf + 0.03, vy1 - 0.08, D + 0.01);
    pane(doorL, doorR, c.yf + 0.03, vy1 - 0.04, 0.095);

    shop.imat = interiorMat.clone();
    const interiorMesh = M.mesh(shop.imat);
    if (interiorMesh) detail.add(interiorMesh);
    shop.people = new THREE.Group(); // visível só com a loja aberta
    const capeMesh = P.mesh(shop.imat);
    if (capeMesh) shop.people.add(capeMesh);
    detail.add(shop.people);
    shop.peopleSpots = P.spots;

    // --- Toldo inclinado com babado ---
    const yA = H * 0.79;
    const awn = awningTextures(def.awning);
    const aw = Math.min(W - 0.2, W);
    const drop = 0.3;
    const reach = 0.95;
    const slope = Math.hypot(reach - 0.05, drop);
    const slopeGeo = new THREE.PlaneGeometry(aw, slope);
    slopeGeo.rotateX(-Math.PI / 2);
    const slopeMat = new THREE.MeshStandardMaterial({ map: awn.stripe.clone(), roughness: 0.85, side: THREE.DoubleSide });
    slopeMat.map.repeat.set(aw / 0.5, 1);
    slopeMat.map.wrapS = slopeMat.map.wrapT = THREE.RepeatWrapping;
    slopeMat.map.needsUpdate = true;
    const slopeMesh = new THREE.Mesh(slopeGeo, slopeMat);
    slopeMesh.position.set(0, yA - drop / 2, 0.05 + (reach - 0.05) / 2);
    slopeMesh.rotation.x = Math.atan2(drop, reach - 0.05);
    group.add(slopeMesh);
    const fringeMat = new THREE.MeshStandardMaterial({ map: awn.fringe.clone(), roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.5 });
    fringeMat.map.wrapS = fringeMat.map.wrapT = THREE.RepeatWrapping;
    fringeMat.map.repeat.set(aw / 0.5, 1);
    fringeMat.map.needsUpdate = true;
    const valance = new THREE.Group();
    valance.position.set(0, yA - drop, reach);
    const valanceMesh = new THREE.Mesh(new THREE.PlaneGeometry(aw, 0.24), fringeMat);
    valanceMesh.position.y = -0.12;
    valance.add(valanceMesh);
    group.add(valance);
    shop.valance = valance;
    shop.phase = rnd() * 6;
    const side = new Mesher(false);
    for (const sx of [-aw / 2, aw / 2]) side.tri(new THREE.Color(def.awning[0]).multiplyScalar(0.8).getHex(), [sx, yA, 0.05], [sx, yA - drop, reach], [sx, yA - drop - 0.24, reach]);
    const sideMesh = side.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    if (sideMesh) group.add(sideMesh);

    // --- Letreiro: ícones agora, letras quando a fonte chegar ---
    const signY = yOf(TEX.signY);
    const neonColor = new THREE.Color(def.text);
    shop.letterMat = new THREE.MeshStandardMaterial({ color: neonColor, emissive: neonColor, emissiveIntensity: 0.15, roughness: 0.45, metalness: 0.2 });
    const N = new Mesher(false);
    for (const side of [-1, 1]) {
      N.frame(side * W * 0.405, signY, 0.07, 0, 1, () => ICONS[name]?.(new Proxy(N, {
        get: (target, prop) => (typeof target[prop] === 'function' && ['box', 'cyl', 'sph', 'tor', 'cone'].includes(prop)
          ? (color, ...args) => target[prop](color === 1 ? neonColor.getHex() : color, ...args)
          : target[prop]),
      })));
    }
    if (name === 'FARMÁCIA') {
      // Cruz perpendicular à parede, visível de longe pela rua
      N.box(1, 0.1, 0.56, 0.18, -W / 2 + 0.05, yOf(30) + 0.1, 0.6);
      N.box(1, 0.1, 0.18, 0.56, -W / 2 + 0.05, yOf(30) + 0.1, 0.6);
      N.box(0x222222, 0.04, 0.04, 0.5, -W / 2 + 0.05, yOf(30) + 0.4, 0.3);
    }
    shop.iconMesh = N.mesh(shop.letterMat);
    if (shop.iconMesh) group.add(shop.iconMesh);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.95, 1.1), new THREE.MeshBasicMaterial({ map: radialGlow, color: neonColor, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    halo.position.set(0, signY, 0.08);
    group.add(halo);
    shop.halo = halo;
    shop.signY = signY;

    // --- Porta: placa ABERTO/FECHADO e horário ---
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), signMats.open);
    sign.position.set(doorC + 0.42, 1.55, 0.1);
    detail.add(sign);
    shop.sign = sign;
    const hours = (HOURS[name] || [0, '8h–22h'])[1];
    if (!hoursTex.has(hours)) hoursTex.set(hours, plateTexture(hours));
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.17), new THREE.MeshBasicMaterial({ map: hoursTex.get(hours), toneMapped: false }));
    plate.position.set(doorC - 0.45, 1.5, 0.1);
    detail.add(plate);

    // Capacho
    const mat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.025, 0.55), matMat);
    mat.position.set(doorC, gy(0.4) + 0.012, 0.42);
    detail.add(mat);

    // --- Calçada, fachada e gente parada (malha de props com iluminação normal) ---
    const R = new Mesher(false);
    const colliders = [];
    const solid = (x, z, w, d, h) => colliders.push([...toWorld(x, z), w, d, h]);
    const sw = SIDEWALK[name] || {};
    // Vasos ao lado da porta
    plant(R, xOf(TEX.winX1) + 0.17, gy(0.3), 0.3, shop.rnd, 1);
    solid(xOf(TEX.winX1) + 0.17, 0.3, 0.34, 0.34, 0.9);
    if (name !== 'BARBEARIA') {
      plant(R, W / 2 - 0.2, gy(0.32), 0.32, shop.rnd, 0.95, 0xe8e2d0);
      solid(W / 2 - 0.2, 0.32, 0.34, 0.34, 0.9);
    }
    // Lixeira
    R.cyl(0x3a5a46, 0.15, 0.13, 0.7, -W / 2 + 0.28, gy(0.3) + 0.35, 0.3, { seg: 10 });
    R.cyl(0x2a4034, 0.16, 0.16, 0.04, -W / 2 + 0.28, gy(0.3) + 0.72, 0.3, { seg: 10 });
    solid(-W / 2 + 0.28, 0.3, 0.34, 0.34, 0.75);
    // Mesas e cadeiras de calçada
    if (sw.tables) {
      for (const tx of [vx0 + 0.5, vx0 + 1.55]) {
        const tz = D + 0.5;
        R.cyl(0x2a2a2a, 0.012, 0.012, 0.7, tx, gy(tz) + 0.35, tz, { seg: 6 });
        R.cyl(0x2a2a2a, 0.12, 0.12, 0.02, tx, gy(tz) + 0.01, tz, { seg: 10 });
        R.cyl(parseInt(def.awning[0].slice(1), 16), 0.27, 0.27, 0.035, tx, gy(tz) + 0.71, tz, { seg: 14 });
        for (const cxs of [-1, 1]) {
          const chx = tx + cxs * 0.38;
          R.box(0x3a2a20, 0.34, 0.035, 0.34, chx, gy(tz) + 0.44, tz);
          R.box(0x3a2a20, 0.34, 0.3, 0.03, chx, gy(tz) + 0.62, tz + 0.16);
          for (const [lx, lz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) R.box(0x2a1a14, 0.025, 0.43, 0.025, chx + lx, gy(tz) + 0.215, tz + lz);
        }
        mug(R, 0xf2efe6, tx + 0.08, gy(tz) + 0.73, tz - 0.04, 0.035);
        solid(tx, tz, 1.1, 0.6, 0.8);
      }
    }
    // Poste de barbeiro na parede
    if (name === 'BARBEARIA') {
      shop.pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.5, 14), poleMat);
      shop.pole.position.set(W / 2 - 0.22, 1.5, 0.15);
      detail.add(shop.pole);
      R.cyl(0xd8d8d4, 0.085, 0.085, 0.04, W / 2 - 0.22, 1.77, 0.15, { seg: 10 });
      R.cyl(0xd8d8d4, 0.085, 0.085, 0.04, W / 2 - 0.22, 1.23, 0.15, { seg: 10 });
      R.sph(0xd8d8d4, 0.075, W / 2 - 0.22, 1.82, 0.15, 1, 1, 1, 8);
      R.box(0x2a2a2a, 0.03, 0.03, 0.1, W / 2 - 0.22, 1.5, 0.07);
    }
    // Cavalete (lousa) na calçada
    if (sw.board) {
      const lines = sw.board;
      const key = name;
      if (!chalkTex.has(key)) chalkTex.set(key, chalkTexture(lines, sw.boardBg));
      const boardMat = new THREE.MeshStandardMaterial({ map: chalkTex.get(key), roughness: 0.9, side: THREE.DoubleSide });
      const bxp = doorL - 0.62;
      const bz = D + 0.45;
      for (const dz of [-1, 1]) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), boardMat);
        b.position.set(bxp, gy(bz) + 0.4, bz + dz * 0.1);
        b.rotation.x = dz * -0.22;
        if (dz < 0) b.rotation.y = Math.PI; // o lado de fora (dz > 0) fica de frente para a rua
        detail.add(b);
      }
      R.box(0x6b4a2c, 0.52, 0.03, 0.3, bxp, gy(bz) + 0.015, bz, 0);
      solid(bxp, bz, 0.55, 0.4, 0.8);
    }
    // Ar-condicionado e tubulação na fachada, acima do letreiro
    const acY = Math.max(H + 1.3, 4.3);
    const acX = (shop.rnd() < 0.5 ? -1 : 1) * W * 0.28;
    R.box(0xdcdedf, 0.78, 0.46, 0.34, acX, acY, 0.24);
    R.box(0x9a9ea2, 0.7, 0.34, 0.02, acX, acY, 0.42);
    for (let i = 0; i < 5; i++) R.box(0x8a8e92, 0.62, 0.012, 0.01, acX, acY - 0.12 + i * 0.06, 0.435);
    R.box(0x6a6e72, 0.5, 0.04, 0.3, acX, acY - 0.27, 0.22);
    R.cyl(0xdadbd6, 0.04, 0.04, H + 3.4, -W / 2 + 0.02, (H + 3.4) / 2, 0.22, { seg: 8 });
    // Plaquinhas de segurança e caixa de energia
    R.box(0x3a4a5a, 0.2, 0.3, 0.1, -W / 2 + 0.34, 1.0, 0.07);
    R.box(0xd9a83a, 0.2, 0.04, 0.12, -W / 2 + 0.34, 1.13, 0.07);
    // Gente parada na calçada
    const gather = { 'PADARIA': [[doorC - 0.2, 1.0]], 'SORVETERIA': [[doorC - 0.1, 1.05], [doorC + 0.35, 1.1]], 'CAFÉ AROMA': [[vx1 + 0.2, 1.1], [vx1 + 0.55, 1.15]], 'MERCADINHO': [[doorC + 0.1, 1.0]] }[name];
    gather?.forEach(([px, pz], i) => {
      person(R, px, pz, {
        ry: name === 'CAFÉ AROMA' ? (i ? Math.PI / 2 + 0.4 : -Math.PI / 2 - 0.4) : 0.15 * (i ? -1 : 1),
        shirt: pick(shop.rnd, [0x4a6fa5, 0xc2634a, 0x6a8a52, 0x8a5a9a, 0xd9a83a]), pants: pick(shop.rnd, [0x2b2f3a, 0x3a4a5a, 0x5a4a3a]),
        skin: pick(shop.rnd, [0xd9a77e, 0xb87a56, 0x8a5a3c, 0xe8c4a0]), hair: pick(shop.rnd, [0x2a1c14, 0x5a3a22, 0x1a1a1a, 0xa87a3a]), h: 1.6 + shop.rnd() * 0.15, y: gy(pz),
      });
      solid(px, pz, 0.45, 0.45, 1.8);
    });
    shop.props = R.mesh(propMat);
    if (shop.props) detail.add(shop.props);
    shop.outsideSpots = R.spots;
    shop.outsidePeople = new THREE.Group();
    detail.add(shop.outsidePeople);
    colliders.forEach(([x, z, w, d, h]) => world.addCollider(x, z, w, d, 'Calçada da loja', 0, h, false));

    // Colisão da vitrine saliente
    {
      const [wx, wz] = toWorld(c.cx, D / 2);
      world.addCollider(wx, wz, vx1 - vx0, D, 'Vitrine da loja', 0, vy1, false);
    }

    // --- Luz que escapa para a calçada ---
    const spillTint = { 'SORVETERIA': 0xffd0e0, 'FARMÁCIA': 0xdfffe8, 'BARBEARIA': 0xffe6c0, 'ÓTICA VISTA': 0xe6e0ff }[name] || 0xffc98a;
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.92, 2.6), new THREE.MeshBasicMaterial({ map: groundGlow, color: spillTint, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(c.cx * 0.55 + 0.0, gy(1.9) + 0.015, D + 1.2);
    group.add(spill);
    shop.spill = spill;

    // Centro (mundo) para o corte por distância
    shop.center = new THREE.Vector3(bx, 1.5, frontZ + f);
    shop.detail = detail;
    shop.fallbackPlane = plane;
    scene.add(group);
    shops.push(shop);
  }

  // Letras em relevo quando a fonte estiver pronta
  fontPromise.then((font) => {
    if (!font) {
      shops.forEach((s) => { if (s.fallbackPlane?.userData.namedMaterial) s.fallbackPlane.material = s.fallbackPlane.userData.namedMaterial; });
      return;
    }
    const capH = (() => { const g = new TextGeometry('H', { font, size: 1, depth: 0.1, curveSegments: 3 }); g.computeBoundingBox(); const h = g.boundingBox.max.y - g.boundingBox.min.y; g.dispose(); return h; })();
    for (const s of shops) {
      const geo = new TextGeometry(s.name, { font, size: 1, depth: 0.2, curveSegments: 4, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 1 });
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const scale = Math.min(0.36 / capH, (s.W * 0.6) / (bb.max.x - bb.min.x));
      geo.translate(-(bb.min.x + bb.max.x) / 2, -capH / 2, 0);
      geo.scale(scale, scale, scale * 0.45);
      geo.deleteAttribute('uv');
      const mesh = new THREE.Mesh(geo, s.letterMat);
      mesh.position.set(0, s.signY, 0.045);
      s.group.add(mesh);
      s.letters = mesh;
    }
  });

  // --- Atualização ---
  const state = { minute: 480, night: 0, accumulator: 1, frustumAccumulator: 1, lastKey: '' };
  const apply = () => {
    const night = smooth(1040, 1230, state.minute);
    state.night = night;
    for (const s of shops) {
      const open = state.minute < s.closeMin;
      s.open = open;
      s.sign.material = open ? signMats.open : signMats.closed;
      s.letterMat.emissiveIntensity = open ? 0.12 + night * 1.15 : 0.08 + night * 0.12;
      s.halo.material.opacity = open ? night * 0.4 : 0;
      s.spill.material.opacity = open ? night * 0.55 : night * 0.05;
      if (s.people) s.people.visible = open;
      s.peopleMats?.forEach((m) => { const v = 0.12 + night * 0.3; if (m.userData.glow) m.userData.glow.value = v; else m.emissiveIntensity = v; });
      if (s.pole) poleMat.emissiveIntensity = night * 0.35;
    }
    // Fechada, a loja fica só com uma luz de segurança.
    for (const s of shops) s.imat.color.setScalar(s.open ? 0.74 + night * 0.26 : 0.3);
    glossMat.opacity = 0.42 - night * 0.3;
    glassMat.opacity = 0.1 + night * 0.04;
  };
  apply();

  const mixers = [];
  const clipOf = (asset, rx) => asset.animations.find((clip) => rx.test(clip.name));
  const bodyOf = (list, rx) => list.find((clip) => rx.test(clip.name));

  /** Coloca nos pontos das lojas os mesmos personagens animados usados nos pedestres. */
  function attachPeople(assets) {
    const usable = (assets || []).filter((asset) => asset?.scene && asset.animations?.length && asset.modelHeight);
    if (!usable.length) return;
    let n = 0;
    const byKey = new Map(usable.map((asset) => [asset.modelKey, asset]));
    const sittingAssets = usable.filter((asset) => bodyOf(asset.animations, /sit/i));
    for (const shop of shops) {
      const place = (spots, parent, inside) => spots.forEach((spot, k) => {
        const requested = spot.modelKey ? byKey.get(spot.modelKey) : null;
        const requestedSit = requested && bodyOf(requested.animations, /sit/i);
        const fallback = spot.seated
          ? (sittingAssets[(n + k) % Math.max(1, sittingAssets.length)] || usable[(n * 3 + shops.indexOf(shop)) % usable.length])
          : usable[(n * 3 + shops.indexOf(shop)) % usable.length];
        const asset = requested && (!spot.seated || requestedSit) ? requested : fallback;
        n++;
        const idle = bodyOf(asset.animations, /(^|[|_])idle$/i) || bodyOf(asset.animations, /idle/i);
        const sit = spot.seated ? bodyOf(asset.animations, /sit/i) : null;
        const clip = spot.seated ? (sit || idle) : idle;
        if (!clip) return;
        const character = cloneSkeleton(asset.scene);
        character.scale.multiplyScalar(spot.h / asset.modelHeight);
        character.traverse((node) => {
          if (!node.isMesh) return;
          node.frustumCulled = false; // malhas com esqueleto: evita sumir pelo bounds da pose de bind
          node.castShadow = false;
          node.receiveShadow = false;
          // Material próprio (o original é compartilhado com os pedestres); leve brilho à noite.
          const own = (Array.isArray(node.material) ? node.material : [node.material]).map((m) => {
            const c = m.clone();
            if (c.vertexColors) {
              // Cores nos vértices: o brilho multiplica a cor de cada ponto (nada de emissivo branco, que desbotaria tudo).
              const glow = { value: 0.12 };
              c.userData.glow = glow;
              c.onBeforeCompile = (shader) => {
                shader.uniforms.uGlow = glow;
                shader.fragmentShader = `uniform float uGlow;\n${shader.fragmentShader}`.replace(
                  '#include <emissivemap_fragment>',
                  '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uGlow;',
                );
              };
              c.customProgramCacheKey = () => 'peopleVertexGlow';
            } else {
              // Com textura: o brilho usa a própria textura; sem textura: a própria cor do material.
              c.emissive = c.map ? new THREE.Color(0xffffff) : c.color.clone();
              c.emissiveMap = c.map || null;
              c.emissiveIntensity = 0.18;
            }
            (shop.peopleMats ||= []).push(c);
            return c;
          });
          node.material = Array.isArray(node.material) ? own : own[0];
        });
        const holder = new THREE.Group();
        holder.position.set(spot.x, spot.y, spot.z);
        holder.rotation.y = spot.ry;
        holder.add(character);
        if (spot.cape) {
          const cape = new THREE.Mesh(barberCapeGeometry, barberCapeMat);
          cape.name = 'Capa de barbeiro do cliente';
          cape.frustumCulled = false;
          holder.add(cape);
        }
        parent.add(holder);
        const mixer = new THREE.AnimationMixer(character);
        const action = mixer.clipAction(clip);
        action.time = spot.seated ? 0 : (k * 0.37 + n * 0.11) % Math.max(clip.duration, 0.1); // cliente começa na pose sentada
        action.play();
        mixer.update(0);
        mixers.push({ mixer, shop, inside, holder });
      });
      place(shop.peopleSpots || [], shop.people, true);
      place(shop.outsideSpots || [], shop.outsidePeople, false);
    }
    apply();
  }

  return {
    attachPeople,
    setMinute(minute) {
      const key = `${Math.round(minute / 2)}`;
      if (key === state.lastKey) return;
      state.lastKey = key;
      state.minute = minute;
      apply();
    },
    update(delta, time, playerPosition) {
      state.accumulator += delta;
      if (state.accumulator > 0.3 && playerPosition) {
        state.accumulator = 0;
        for (const s of shops) {
          const d = Math.hypot(s.center.x - playerPosition.x, s.center.z - playerPosition.z);
          s.dist = d;
          s.group.visible = d < 85;
          s.detail.visible = d < 45;
        }
      }
      // Pessoas fora do campo de visão não são desenhadas nem animadas. Como
      // estes personagens usam esqueleto, a visibilidade é testada no grupo pai.
      // O frustum é recalculado em intervalos curtos, não em todos os quadros.
      const cam = world.camera;
      state.frustumAccumulator += delta;
      const refreshFrustum = cam && state.frustumAccumulator >= SHOP_NPC_CULL_INTERVAL;
      if (refreshFrustum) {
        state.frustumAccumulator %= SHOP_NPC_CULL_INTERVAL;
        cam.updateMatrixWorld();
        _viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_viewProj);
      }
      for (const m of mixers) {
        if (!m.shop.detail.visible || (m.inside && !m.shop.open)) continue;
        if (cam && refreshFrustum) {
          const e = m.holder.matrixWorld.elements;
          _sphere.center.set(e[12], e[13] + 0.9, e[14]);
          _sphere.radius = 2.0; // margem evita cortes perceptíveis na borda da tela
          m.holder.visible = _frustum.intersectsSphere(_sphere);
        }
        m.pending = Math.min(0.25, (m.pending || 0) + delta);
        if (cam && !m.holder.visible) continue;
        // Perto: todo quadro. Longe: ~10 Hz. O tempo acumulado é limitado para
        // evitar saltos de pose quando um personagem volta à câmera.
        const interval = (m.shop.dist ?? 0) < 22 ? 0 : 0.1;
        if (interval === 0 || m.pending >= interval) { m.mixer.update(m.pending); m.pending = 0; }
      }
      poleMat.map.offset.y = (time * 0.18) % 1;
      poleMat.emissiveMap.offset.y = poleMat.map.offset.y;
      for (const s of shops) {
        if (!s.group.visible) continue;
        s.valance.rotation.x = Math.sin(time * 1.1 + s.phase) * 0.035;
        if (s.detail.visible) s.sign.rotation.z = Math.sin(time * 1.5 + s.phase) * 0.07;
      }
    },
  };
}
