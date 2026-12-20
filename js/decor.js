import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Peças decorativas detalhadas, compartilhadas por scene.js e facade.js.
// Convenção: cada função recebe o "parent" e devolve o grupo criado.

let _m;
function mats() {
  if (_m) return _m;
  const S = (o) => new THREE.MeshStandardMaterial(o);
  _m = {
    brass: S({ color: 0xc9964a, metalness: .85, roughness: .28 }),
    iron: S({ color: 0x1d1f21, metalness: .7, roughness: .45 }),
    steel: S({ color: 0xc4c9c7, metalness: .85, roughness: .24 }),
    glassClear: S({ color: 0xeaf4f2, transparent: true, opacity: .38, roughness: .08, metalness: .1, depthWrite: false }),
    lanternGlass: S({ color: 0xffc470, emissive: 0xff9a30, emissiveIntensity: .9, transparent: true, opacity: .55, roughness: .2, depthWrite: false }),
    wax: S({ color: 0xf2e6c8, roughness: .7 }),
    flame: S({ color: 0xfff0b8, emissive: 0xffb040, emissiveIntensity: 3 }),
    cream: S({ color: 0xf1e6d0, roughness: .8 }),
    soil: S({ color: 0x382b20, roughness: 1 }),
    leaf: S({ color: 0xffffff, roughness: .9, flatShading: true }),
    stem: S({ color: 0x3d6b2f, roughness: .9 }),
  };
  return _m;
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
function put(parent, geo, mat, x = 0, y = 0, z = 0, { cast = true, receive = true, rx = 0, ry = 0, rz = 0 } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function canvasTex(w, h, draw, { repeat = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
export function createCheckerTexture(c1 = '#b3372a', c2 = '#f4ead6', n = 8, repeat = [1, 1]) {
  return canvasTex(128, 128, (g, w, h) => {
    const s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = (i + j) % 2 ? c2 : c1; g.fillRect(i * s, j * s, s, s);
    }
    g.fillStyle = 'rgba(255,255,255,.08)';
    for (let i = 0; i < 90; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 1);
  }, { repeat });
}


// ---------------------------------------------------------------------------
// Lanterna de ferro com vidro facetado, vela/chama, telhado piramidal e argola.
// A base fica em y = 0 (local); altura total ~0.63.
export function createLantern(parent, { x = 0, y = 0, z = 0, scale = 1 } = {}) {
  const { iron, brass, lanternGlass, wax, flame } = mats();
  const g = new THREE.Group();
  g.name = 'Lanterna';
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  put(g, box(.30, .03, .30), iron, 0, .015, 0);
  put(g, box(.24, .04, .24), iron, 0, .05, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    put(g, box(.024, .32, .024), iron, sx * .115, .21, sz * .115);
    put(g, new THREE.SphereGeometry(.017, 8, 6), brass, sx * .115, .38, sz * .115);
  }
  for (const yy of [.085, .34]) for (const s of [-1, 1]) {
    put(g, box(.25, .02, .02), iron, 0, yy, s * .115);
    put(g, box(.02, .02, .25), iron, s * .115, yy, 0);
  }
  put(g, box(.215, .25, .215), lanternGlass, 0, .215, 0, { cast: false });
  for (const s of [-1, 1]) {
    put(g, box(.008, .25, .008), iron, 0, .215, s * .108, { cast: false });
    put(g, box(.008, .25, .008), iron, s * .108, .215, 0, { cast: false });
  }
  put(g, cyl(.028, .032, .09, 12), wax, 0, .13, 0, { cast: false });
  const fl = put(g, new THREE.SphereGeometry(.024, 10, 8), flame, 0, .215, 0, { cast: false });
  fl.scale.set(.8, 1.7, .8);
  put(g, box(.30, .022, .30), iron, 0, .392, 0);
  put(g, new THREE.ConeGeometry(.235, .13, 4), iron, 0, .468, 0, { ry: Math.PI / 4 });
  put(g, cyl(.012, .022, .035, 10), brass, 0, .545, 0);
  put(g, new THREE.SphereGeometry(.02, 10, 8), brass, 0, .572, 0);
  put(g, new THREE.TorusGeometry(.03, .005, 6, 16), iron, 0, .61, 0);
  parent.add(g);
  return g;
}

// Poste de madeira do pátio com lanterna no topo (base em y = 0).
export function createLanternPost(parent, materials, x, z) {
  const { woodDark, woodLight } = materials;
  const { iron } = mats();
  const g = new THREE.Group();
  g.name = 'Poste com lanterna';
  g.position.set(x, 0, z);
  put(g, box(.13, 2.45, .13), woodDark, 0, 1.225, 0);
  put(g, box(.23, .18, .23), woodLight, 0, .09, 0);
  put(g, box(.17, .05, .17), woodDark, 0, .205, 0);
  for (const yy of [.8, 1.45, 2.05]) put(g, box(.15, .035, .15), iron, 0, yy, 0);
  put(g, box(.20, .05, .20), woodLight, 0, 2.45, 0);
  put(g, box(.34, .07, .34), woodLight, 0, 2.52, 0);
  put(g, box(.26, .04, .26), woodDark, 0, 2.575, 0);
  for (const s of [-1, 1]) {
    put(g, box(.035, .26, .035), woodDark, s * .115, 2.34, 0, { rz: -s * Math.PI / 4 });
    put(g, box(.035, .26, .035), woodDark, 0, 2.34, s * .115, { rx: s * Math.PI / 4 });
  }
  createLantern(g, { y: 2.595 });
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------------------
// Relógio de parede com moldura, mostrador romano, ponteiros e pêndulo.
// Frente aponta para +Z. Devolve { group, setTime(h,m,s), swing(t) }.
export function createWallClock(parent, materials, x, y, z) {
  const { woodDark } = materials;
  const { brass, cream, glassClear, iron } = mats();
  const g = new THREE.Group();
  g.name = 'Relógio de parede';
  g.position.set(x, y, z);

  // Caixa do pêndulo (atrás/abaixo) – desenhada primeiro, fica sob o aro.
  put(g, box(.17, .33, .05), woodDark, 0, -.52, .0);
  put(g, box(.13, .29, .01), iron, 0, -.52, .03, { cast: false });
  put(g, box(.19, .035, .07), brass, 0, -.355, .0);
  put(g, box(.19, .03, .07), woodDark, 0, -.69, .0);
  const pend = new THREE.Group();
  pend.position.set(0, -.40, .045);
  put(g, new THREE.SphereGeometry(.01, 8, 6), brass, 0, -.40, .045, { cast: false });
  g.add(pend);
  put(pend, box(.006, .20, .004), brass, 0, -.10, 0, { cast: false });
  const bob = put(pend, cyl(.042, .042, .012, 24), brass, 0, -.21, 0, { cast: false });
  bob.rotation.x = Math.PI / 2;

  // Aro de madeira entalhado + friso de latão + coroamento.
  put(g, new THREE.TorusGeometry(.35, .045, 12, 56), woodDark, 0, 0, .03);
  put(g, new THREE.TorusGeometry(.31, .012, 8, 56), brass, 0, 0, .055);
  put(g, new THREE.TorusGeometry(.385, .01, 6, 56), brass, 0, 0, .05);
  put(g, new THREE.CylinderGeometry(.34, .34, .05, 48), woodDark, 0, 0, 0, { rx: Math.PI / 2 });
  put(g, box(.13, .06, .06), woodDark, 0, .41, .02);
  put(g, new THREE.SphereGeometry(.035, 12, 8), brass, 0, .46, .02);

  const face = canvasTex(512, 512, (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    const gr = c.createRadialGradient(cx, cy, 20, cx, cy, 256);
    gr.addColorStop(0, '#f7efdc'); gr.addColorStop(1, '#e2d2b0');
    c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#2a1b12'; c.lineWidth = 6;
    c.beginPath(); c.arc(cx, cy, 238, 0, 7); c.stroke();
    c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, 190, 0, 7); c.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2, big = i % 5 === 0;
      c.lineWidth = big ? 5 : 2;
      c.beginPath();
      c.moveTo(cx + Math.sin(a) * (big ? 200 : 212), cy - Math.cos(a) * (big ? 200 : 212));
      c.lineTo(cx + Math.sin(a) * 232, cy - Math.cos(a) * 232);
      c.stroke();
    }
    const rom = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    c.fillStyle = '#2a1b12'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 40px Georgia, serif';
    rom.forEach((r, i) => {
      const a = (i / 12) * Math.PI * 2;
      c.save(); c.translate(cx + Math.sin(a) * 158, cy - Math.cos(a) * 158); c.rotate(a);
      c.fillText(r, 0, 0); c.restore();
    });
    c.font = 'italic 24px Georgia, serif';
    c.fillStyle = '#8a2f21'; c.fillText('Old Pizza’s', cx, cy + 78);
    c.font = '16px Georgia, serif'; c.fillStyle = '#5a4634'; c.fillText('desde 1998', cx, cy + 102);
  });
  put(g, new THREE.CircleGeometry(.30, 56), new THREE.MeshStandardMaterial({ map: face, roughness: .6 }), 0, 0, .026, { cast: false });
  put(g, new THREE.CircleGeometry(.30, 40), glassClear, 0, 0, .09, { cast: false });

  const mkHand = (len, wid, tail, mat, z) => {
    const p = new THREE.Group();
    p.position.z = z;
    put(p, box(wid, len, .006), mat, 0, len / 2 - tail, 0, { cast: false });
    put(p, new THREE.ConeGeometry(wid * 1.2, wid * 4, 3), mat, 0, len - tail + wid * 2, 0, { cast: false });
    g.add(p);
    return p;
  };
  const hour = mkHand(.16, .03, .03, iron, .045);
  const min = mkHand(.25, .02, .04, iron, .052);
  const sec = mkHand(.27, .006, .06, new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: .5 }), .059);
  put(g, cyl(.02, .02, .02, 14), brass, 0, 0, .062, { rx: Math.PI / 2, cast: false });

  parent.add(g);
  return {
    group: g,
    setTime(h, m, s) {
      sec.rotation.z = -(s / 60) * Math.PI * 2;
      min.rotation.z = -((m + s / 60) / 60) * Math.PI * 2;
      hour.rotation.z = -(((h % 12) + m / 60) / 12) * Math.PI * 2;
    },
    swing(t) { pend.rotation.z = Math.sin(t * 3.1) * .22; },
  };
}

// ---------------------------------------------------------------------------
// Floreira de madeira com tábuas, cantoneiras, terra, folhagem e flores.
export function createFlowerbed(parent, materials, x, z, { length = 1.25, depth = .42, height = .42, seed = 3 } = {}) {
  const { wood, woodDark, woodLight } = materials;
  const { soil, stem, leaf, brass } = mats();
  const R = rng(seed);
  const g = new THREE.Group();
  g.name = 'Floreira';
  g.position.set(x, 0, z);
  const base = .04, bodyH = height - base, ph = bodyH / 3;
  for (let i = 0; i < 3; i++) {
    const yy = base + ph * (i + .5);
    for (const s of [-1, 1]) {
      put(g, box(length - .06, ph - .008, .03), i % 2 ? wood : woodLight, 0, yy, s * (depth / 2 - .015));
      put(g, box(.03, ph - .008, depth - .06), i % 2 ? wood : woodLight, s * (length / 2 - .015), yy, 0);
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    put(g, box(.055, height + .02, .055), woodDark, sx * (length / 2 - .02), (height + .02) / 2 + .01, sz * (depth / 2 - .02));
    put(g, box(.06, .04, .06), woodDark, sx * (length / 2 - .02), .02, sz * (depth / 2 - .02));
    put(g, new THREE.SphereGeometry(.018, 8, 6), brass, sx * (length / 2 - .02), height + .03, sz * (depth / 2 - .02));
  }
  for (const s of [-1, 1]) {
    put(g, box(length + .02, .035, .075), woodDark, 0, height + .008, s * (depth / 2 - .02));
    put(g, box(.075, .035, depth - .08), woodDark, s * (length / 2 - .02), height + .008, 0);
  }
  put(g, box(length - .12, .03, depth - .12), soil, 0, height - .02, 0, { cast: false });

  const dummy = new THREE.Object3D();
  const spanX = length / 2 - .1, spanZ = depth / 2 - .09;
  // Folhagem (blobs low-poly em tons de verde)
  const nL = 54;
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leaf, nL);
  const greens = [0x2f5d28, 0x3e7a33, 0x4f8f3d, 0x27502a, 0x5a9a45];
  for (let i = 0; i < nL; i++) {
    const r = .06 + R() * .06;
    dummy.position.set((R() * 2 - 1) * spanX, height + .02 + r * .6 + R() * .05, (R() * 2 - 1) * spanZ);
    dummy.scale.set(r * 1.2, r * .85, r);
    dummy.rotation.set(R() * 3, R() * 3, R() * 3);
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
    leaves.setColorAt(i, new THREE.Color(greens[Math.floor(R() * greens.length)]));
  }
  // As folhas são dezenas de instâncias pequenas; o vaso e a estrutura
  // continuam projetando sombras, enquanto a folhagem mantém o sombreamento
  // visual do material sem exigir um passe de sombra para cada conjunto.
  leaves.castShadow = false;
  g.add(leaves);
  // Folhas longas
  const nS = 40;
  const blades = new THREE.InstancedMesh(new THREE.ConeGeometry(.013, .2, 4), stem, nS);
  for (let i = 0; i < nS; i++) {
    dummy.position.set((R() * 2 - 1) * spanX, height + .1, (R() * 2 - 1) * spanZ);
    dummy.rotation.set((R() - .5) * .8, R() * 6, (R() - .5) * .8);
    dummy.scale.setScalar(.7 + R() * .6);
    dummy.updateMatrix();
    blades.setMatrixAt(i, dummy.matrix);
  }
  g.add(blades);
  // Flores: haste + cabeça + miolo
  const nF = 26;
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(.034, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 }), nF);
  const cores = new THREE.InstancedMesh(new THREE.SphereGeometry(.014, 8, 6), new THREE.MeshStandardMaterial({ color: 0xf2b92c, roughness: .6 }), nF);
  const stems = new THREE.InstancedMesh(cyl(.0035, .0035, 1, 5), stem, nF);
  const pal = [0xe8453c, 0xf5c542, 0xf08ac0, 0xfaf3e6, 0xb67bd6, 0xff8a3d];
  for (let i = 0; i < nF; i++) {
    const px = (R() * 2 - 1) * spanX, pz = (R() * 2 - 1) * spanZ, h = .15 + R() * .14;
    const py = height + .04 + h;
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(px, py, pz); dummy.scale.set(1, .55, 1); dummy.updateMatrix(); heads.setMatrixAt(i, dummy.matrix);
    heads.setColorAt(i, new THREE.Color(pal[Math.floor(R() * pal.length)]));
    dummy.position.set(px, py + .014, pz); dummy.scale.setScalar(1); dummy.updateMatrix(); cores.setMatrixAt(i, dummy.matrix);
    dummy.position.set(px, height + .04 + h / 2, pz); dummy.scale.set(1, h, 1); dummy.updateMatrix(); stems.setMatrixAt(i, dummy.matrix);
  }
  heads.castShadow = false;
  g.add(stems, heads, cores);
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------------------
// Luminária de braço articulado de latão com cúpula, voltada para baixo.
// O braço sai da parede em +Z a partir de (x, y, z).
export function createArmLamp(parent, x, y, z, { reach = .42, drop = .16 } = {}) {
  const { brass, iron, cream, flame } = mats();
  const g = new THREE.Group();
  g.name = 'Luminária de braço';
  g.position.set(x, y, z);
  put(g, cyl(.065, .075, .025, 24), iron, 0, 0, .0125, { rx: Math.PI / 2 });
  put(g, cyl(.04, .04, .02, 20), brass, 0, 0, .035, { rx: Math.PI / 2 });
  put(g, new THREE.SphereGeometry(.026, 12, 8), brass, 0, 0, .06);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, .06), new THREE.Vector3(0, .03, .18), new THREE.Vector3(0, .05, reach - .08),
    new THREE.Vector3(0, .02, reach), new THREE.Vector3(0, -.05, reach + .01),
  ]);
  put(g, new THREE.TubeGeometry(curve, 28, .0105, 8), brass);
  put(g, new THREE.SphereGeometry(.02, 10, 8), brass, 0, 0, .18 * .0 + .0 + .12, { cast: false }).scale.set(.8, .8, .8);
  put(g, cyl(.015, .02, .05, 12), brass, 0, -.075, reach + .01);
  const prof = [[.028, 0], [.05, -.02], [.09, -.06], [.14, -.105], [.17, -.135], [.178, -.145]].map(([r, yy]) => new THREE.Vector2(r, yy));
  const sh = put(g, new THREE.LatheGeometry(prof, 36), new THREE.MeshStandardMaterial({ color: 0x1f3a2e, metalness: .3, roughness: .35, side: THREE.DoubleSide }), 0, -.075 - drop * 0 - .0, reach + .01);
  put(sh, new THREE.LatheGeometry(prof.map((p) => new THREE.Vector2(Math.max(.01, p.x - .006), p.y - .005)), 36), new THREE.MeshStandardMaterial({ color: 0xe8d8b4, emissive: 0xff9a3c, emissiveIntensity: .25, side: THREE.DoubleSide }), 0, 0, 0, { cast: false });
  put(sh, new THREE.TorusGeometry(.178, .006, 6, 36), brass, 0, -.145, 0, { rx: Math.PI / 2 });
  const bulb = put(sh, new THREE.SphereGeometry(.036, 12, 10), flame, 0, -.09, 0, { cast: false });
  bulb.scale.set(1, 1.2, 1);
  parent.add(g);
  return g;
}

// Arandela de parede estilo "coach lamp": placa, braço com voluta e lanterna.
export function createWallSconce(parent, x, y, z, { scale = .6 } = {}) {
  const { iron, brass } = mats();
  const g = new THREE.Group();
  g.name = 'Arandela';
  g.position.set(x, y, z);
  put(g, box(.12, .34, .03), iron, 0, 0, .015);
  put(g, new THREE.SphereGeometry(.022, 8, 6), brass, 0, .13, .035);
  put(g, new THREE.SphereGeometry(.022, 8, 6), brass, 0, -.13, .035);
  put(g, box(.035, .035, .17), iron, 0, -.06, .1);
  put(g, box(.03, .12, .03), iron, 0, -.12, .06, { rx: -.7 });
  createLantern(g, { y: -.04, z: .2, scale });
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------------------
// Temperos da bancada: saleiro, pimenteiro, pimenta em flocos, azeite e porta-guardanapos.
export function createCondiments(parent, y0 = 1.0) {
  const { steel, brass, glassClear, cream } = mats();
  const g = new THREE.Group();
  g.name = 'Temperos';
  g.position.y = y0;
  const glassProf = [[0, 0], [.03, 0], [.036, .012], [.036, .075], [.031, .09], [0, .09]].map(([r, h]) => new THREE.Vector2(r, h));
  const shaker = (px, pz, fillColor, capMat, label) => {
    const s = new THREE.Group();
    s.position.set(px, 0, pz);
    put(s, new THREE.LatheGeometry(glassProf, 22), glassClear, 0, 0, 0, { cast: false });
    put(s, cyl(.029, .033, .07, 16), new THREE.MeshStandardMaterial({ color: fillColor, roughness: .95 }), 0, .037, 0, { cast: false });
    put(s, cyl(.03, .033, .03, 18), capMat, 0, .104, 0);
    put(s, new THREE.SphereGeometry(.03, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), capMat, 0, .119, 0);
    const hole = new THREE.MeshBasicMaterial({ color: 0x222222 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      put(s, cyl(.0032, .0032, .004, 6), hole, Math.cos(a) * .014, .147 - .018 * Math.abs(Math.cos(a)) * 0 + .0, Math.sin(a) * .014, { cast: false }).position.y = .146;
    }
    put(s, cyl(.0032, .0032, .004, 6), hole, 0, .149, 0, { cast: false });
    g.add(s);
  };
  const redCap = new THREE.MeshStandardMaterial({ color: 0xa4381f, metalness: .3, roughness: .4 });
  shaker(1.47, -.50, 0xf6f3ea, steel);
  shaker(1.545, -.51, 0x2e2622, steel);
  shaker(1.395, -.51, 0xc23a17, redCap);

  // Garrafa de azeite
  const oil = new THREE.Group();
  oil.position.set(1.30, 0, -.52);
  const bottleProf = [[0, 0], [.036, 0], [.04, .012], [.04, .13], [.032, .165], [.014, .195], [.013, .245], [0, .245]].map(([r, h]) => new THREE.Vector2(r, h));
  put(oil, new THREE.LatheGeometry(bottleProf, 24), new THREE.MeshStandardMaterial({ color: 0x6d8a2e, transparent: true, opacity: .62, roughness: .1, metalness: .1, depthWrite: false }), 0, 0, 0, { cast: false });
  put(oil, cyl(.034, .037, .115, 18), new THREE.MeshStandardMaterial({ color: 0xd9a52a, emissive: 0x6a4a00, emissiveIntensity: .25, roughness: .2 }), 0, .068, 0, { cast: false });
  const lbl = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#f1e6d0'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#8a2f21'; c.lineWidth = 6; c.strokeRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#8a2f21'; c.textAlign = 'center'; c.font = 'bold 34px Georgia, serif';
    c.fillText('OLIO', w / 2, 62); c.font = '18px Georgia, serif'; c.fillText('extra vergine', w / 2, 92);
  });
  put(oil, new THREE.CylinderGeometry(.0415, .0415, .08, 20, 1, true, -Math.PI / 3, Math.PI * 2 / 3), new THREE.MeshStandardMaterial({ map: lbl, roughness: .7 }), 0, .07, 0, { cast: false });
  put(oil, cyl(.013, .017, .025, 12), brass, 0, .252, 0);
  put(oil, cyl(.006, .006, .03, 8), steel, 0, .277, .005, { rx: .6 });
  g.add(oil);

  // Porta-guardanapos de inox
  const nap = new THREE.Group();
  nap.position.set(1.64, 0, -.40);
  put(nap, box(.17, .012, .10), steel, 0, .006, 0);
  for (const s of [-1, 1]) put(nap, box(.008, .105, .10), steel, s * .081, .058, 0);
  put(nap, cyl(.004, .004, .17, 8), steel, 0, .105, .045, { rz: Math.PI / 2 });
  for (let i = 0; i < 5; i++) put(nap, box(.15, .09 - i * .004, .006), cream, 0, .056, -.04 + i * .018, { rx: (i - 2) * .05, cast: false });
  g.add(nap);
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------------------
// Cadeira de salão (cushion=true) ou de pátio. Frente aponta para +Z, base em y = 0.
export function createChair(parent, materials, { cushion = true } = {}) {
  const { wood, woodDark, woodLight } = materials;
  const { brass } = mats();
  const g = new THREE.Group();
  g.name = cushion ? 'Cadeira do salão' : 'Cadeira externa';
  const legs = [[-.17, .15], [.17, .15]];
  for (const [lx, lz] of legs) {
    put(g, cyl(.026, .017, .45, 12), woodDark, lx, .225, lz);
    put(g, cyl(.019, .019, .012, 12), brass, lx, .006, lz);
  }
  for (const s of [-1, 1]) {
    put(g, cyl(.027, .02, .50, 12), woodDark, s * .185, .25, -.17);
    put(g, box(.045, .52, .035), woodDark, s * .19, .73, -.185, { rx: -.06 });
    put(g, new THREE.SphereGeometry(.026, 10, 8), brass, s * .19, 1.0, -.2);
  }
  // Travessas (frontais, laterais e traseira)
  put(g, box(.34, .02, .02), woodDark, 0, .15, .15);
  put(g, box(.34, .02, .02), woodDark, 0, .15, -.17);
  for (const s of [-1, 1]) put(g, box(.02, .02, .32), woodDark, s * .175, .19, -.01);
  // Avental e assento
  put(g, box(.38, .05, .024), woodDark, 0, .43, .17);
  put(g, box(.38, .05, .024), woodDark, 0, .43, -.17);
  for (const s of [-1, 1]) put(g, box(.024, .05, .34), woodDark, s * .19, .43, 0);
  if (cushion) {
    put(g, new RoundedBoxGeometry(.47, .05, .45, 2, .012), wood, 0, .475, 0);
    put(g, new RoundedBoxGeometry(.42, .055, .40, 4, .022), new THREE.MeshStandardMaterial({ map: createCheckerTexture('#b3372a', '#f1e4cc', 6, [1, 1]), roughness: .9 }), 0, .525, 0);
  } else {
    for (let i = 0; i < 5; i++) put(g, box(.078, .04, .45), i % 2 ? wood : woodLight, -.172 + i * .086, .48, 0);
  }
  // Encosto: travessa superior arredondada, travessa média e ripas
  put(g, new RoundedBoxGeometry(.40, .075, .04, 3, .015), woodLight, 0, .93, -.19);
  put(g, box(.37, .035, .03), woodDark, 0, .66, -.185);
  for (let i = 0; i < 4; i++) put(g, box(.03, .25, .022), woodDark, -.135 + i * .09, .79, -.19);
  parent.add(g);
  return g;
}

// Mesa de salão retangular: tampo boleado, avental, pernas torneadas e travessas.
// Devolve a malha do tampo útil (superfície de colocação).
export function createDiningTable(parent, materials) {
  const { wood, woodDark, woodLight } = materials;
  const { brass } = mats();
  put(parent, new RoundedBoxGeometry(.94, .09, .72, 3, .02), wood, 0, .79, 0);
  const inlay = put(parent, box(.86, .035, .64), woodLight, 0, .845, 0);
  put(parent, box(.80, .075, .60), woodDark, 0, .705, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = sx * .395, lz = sz * .285;
    put(parent, cyl(.036, .022, .66, 14), woodDark, lx, .365, lz);
    put(parent, cyl(.042, .042, .03, 14), woodLight, lx, .70, lz);
    put(parent, cyl(.026, .026, .014, 14), brass, lx, .007, lz);
  }
  for (const sz of [-1, 1]) put(parent, box(.74, .025, .03), woodDark, 0, .16, sz * .285);
  put(parent, box(.03, .025, .54), woodDark, 0, .16, 0);
  // Caminho de mesa xadrez
  put(parent, new THREE.PlaneGeometry(.86, .24), new THREE.MeshStandardMaterial({ map: createCheckerTexture('#b3372a', '#f4ead6', 8, [4, 1]), roughness: .95, polygonOffset: true, polygonOffsetFactor: -2 }), 0, .8635, 0, { cast: false, rx: -Math.PI / 2 });
  return inlay;
}

// Mesa redonda do pátio: tampo com friso, avental e pedestal torneado de ferro.
export function createRoundTable(parent, materials) {
  const { wood, woodDark, woodLight } = materials;
  const { iron, brass } = mats();
  const top = put(parent, cyl(.62, .62, .09, 40), wood, 0, .78, 0);
  put(parent, new THREE.TorusGeometry(.62, .022, 8, 48), woodDark, 0, .78, 0, { rx: Math.PI / 2 });
  for (const dz of [-.3, 0, .3]) put(parent, box(1.2 * Math.sqrt(1 - (dz / .62) ** 2), .004, .008), woodDark, 0, .8265, dz, { cast: false });
  put(parent, cyl(.50, .46, .07, 32), woodDark, 0, .70, 0);
  const prof = [[.15, 0], [.07, .04], [.05, .12], [.075, .20], [.045, .30], [.04, .42], [.065, .52], [.052, .60], [.10, .66]].map(([r, h]) => new THREE.Vector2(r, h));
  put(parent, new THREE.LatheGeometry(prof, 20), iron, 0, .04, 0);
  for (const yy of [.2, .52]) put(parent, new THREE.TorusGeometry(.078, .008, 6, 20), brass, 0, yy + .04, 0, { rx: Math.PI / 2 });
  put(parent, cyl(.13, .15, .04, 20), iron, 0, .02, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    put(parent, box(.42, .045, .06), iron, Math.sin(a) * .22, .025, Math.cos(a) * .22, { ry: a + Math.PI / 2 });
    put(parent, new THREE.SphereGeometry(.035, 8, 6), brass, Math.sin(a) * .42, .025, Math.cos(a) * .42);
  }
  return top;
}

// ---------------------------------------------------------------------------
// Detalhes do letreiro: moldura, parafusos, tubo de neon em 3D, cabo e transformador.
// O grupo do letreiro tem origem no centro; a frente aponta para +Z.
export function createNeonDetails(group, { w = 1.95, h = .64 } = {}) {
  const { iron, steel, brass } = mats();
  const hx = w / 2 - .05, hy = h / 2 - .05, r = .11;
  const pts = [];
  const corner = (cx, cy, a0) => { for (let i = 0; i <= 8; i++) { const a = a0 + (i / 8) * Math.PI / 2; pts.push(new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, .04)); } };
  corner(hx - r, hy - r, 0); corner(-hx + r, hy - r, Math.PI / 2); corner(-hx + r, -hy + r, Math.PI); corner(hx - r, -hy + r, Math.PI * 1.5);
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', .05);
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xffb08a, emissive: 0xff5a22, emissiveIntensity: 2.4, roughness: .3, toneMapped: false });
  group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 220, .011, 8, true), tubeMat));
  // Presilhas do tubo
  for (let i = 0; i < 10; i++) {
    const p = curve.getPointAt(i / 10);
    put(group, box(.03, .03, .03), iron, p.x, p.y, .025, { cast: false });
  }
  // Moldura de metal no contorno da placa
  put(group, box(w + .04, .025, .06), iron, 0, h / 2 + .005, 0);
  put(group, box(w + .04, .025, .06), iron, 0, -h / 2 - .005, 0);
  for (const s of [-1, 1]) put(group, box(.025, h + .04, .06), iron, s * (w / 2 + .005), 0, 0);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    put(group, cyl(.016, .016, .02, 10), brass, sx * (w / 2 - .06), sy * (h / 2 - .045), .03, { rx: Math.PI / 2, cast: false });
  }
  // Transformador e cabo
  put(group, box(.14, .09, .06), iron, .7, -.52, -.005);
  put(group, box(.10, .012, .062), steel, .7, -.52, -.005, { cast: false });
  const cable = new THREE.CatmullRomCurve3([new THREE.Vector3(.56, -h / 2, .03), new THREE.Vector3(.60, -.40, .045), new THREE.Vector3(.68, -.44, .03), new THREE.Vector3(.7, -.475, .02)]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(cable, 20, .005, 6), iron));
  return { tubeMat };
}
// Lâmpada pendente detalhada: florão no teto, cabo trançado com prendedor,
// soquete de latão, cúpula esmaltada com aro e friso, refletor interno e
// lâmpada de filamento (Edison) com brilho suave. Topo do conjunto em y = 3.35.
export function createPendantLamp(parent, materials, x, z, { drop = 0.62, glow = 1.7, scale = 1, y = 3.35 } = {}) {
  const g = new THREE.Group();
  g.name = 'Luminária pendente';
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  const top = 0; // local: teto em y = 0, tudo desce em y negativo.

  const brass = new THREE.MeshStandardMaterial({ color: 0xc9964a, metalness: .85, roughness: .28 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0x24302b, metalness: .25, roughness: .34, side: THREE.DoubleSide });
  // Refletor interno sem iluminação própria: evita estourar com a luz pontual logo abaixo.
  const inner = new THREE.MeshBasicMaterial({ color: 0xd9a868, side: THREE.DoubleSide });
  const cordMat = new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: .9 });
  const add = (mesh, y, cast = true) => { mesh.position.y = y; mesh.castShadow = cast; g.add(mesh); return mesh; };
  const cyl = (rt, rb, h, mat, seg = 24) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);

  // Florão do teto: disco, aro de latão e boca do cabo.
  add(cyl(.085, .10, .035, materials.blackMetal, 32), top - .0175);
  add(new THREE.Mesh(new THREE.TorusGeometry(.092, .007, 8, 32), brass), top - .036).rotation.x = Math.PI / 2;
  add(cyl(.028, .04, .04, brass, 16), top - .055);

  // Cabo trançado: dois fios torcidos em hélice + prendedor de latão.
  const cordLen = drop - .02;
  const cordTop = top - .075;
  for (const phase of [0, Math.PI]) {
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28, a = t * Math.PI * 2 * 7 + phase;
      pts.push(new THREE.Vector3(Math.cos(a) * .006, cordTop - t * cordLen, Math.sin(a) * .006));
    }
    const strand = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, .0058, 6), cordMat);
    // Cabos finos demais para contribuir visualmente com o mapa de sombras.
    strand.castShadow = false;
    g.add(strand);
  }
  const grip = add(cyl(.016, .016, .06, brass, 14), cordTop - cordLen * .22);
  add(cyl(.02, .016, .012, brass, 14), cordTop - cordLen * .22 + .036);

  // Soquete de latão com anéis, logo acima da cúpula.
  const sockY = top - drop - .02;
  add(cyl(.036, .036, .09, brass, 20), sockY);
  for (const dy of [-.03, 0, .03]) add(new THREE.Mesh(new THREE.TorusGeometry(.038, .004, 6, 20), brass), sockY + dy).rotation.x = Math.PI / 2;
  add(cyl(.044, .052, .03, brass, 20), sockY + .06);

  // Cúpula: perfil torneado (lathe) com ombro arredondado, aro e friso de latão.
  const prof = [
    [.05, .0], [.075, -.012], [.11, -.04], [.17, -.09], [.25, -.15], [.33, -.20], [.385, -.235], [.40, -.248],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const domeTop = sockY + .05;
  add(new THREE.Mesh(new THREE.LatheGeometry(prof, 56), enamel), domeTop);
  // Revestimento interno claro (refletor).
  const innerProf = prof.map((p) => new THREE.Vector2(Math.max(.01, p.x - .008), p.y - .006));
  add(new THREE.Mesh(new THREE.LatheGeometry(innerProf, 56), inner), domeTop, false);
  const rimY = domeTop - .248;
  const rim = add(new THREE.Mesh(new THREE.TorusGeometry(.40, .009, 8, 64), brass), rimY);
  rim.rotation.x = Math.PI / 2;
  const band = add(new THREE.Mesh(new THREE.TorusGeometry(.30, .005, 6, 56), brass), domeTop - .17);
  band.rotation.x = Math.PI / 2;
  // Tampa de topo da cúpula.
  add(cyl(.052, .06, .02, brass, 20), domeTop + .01);

  // Lâmpada de filamento: bulbo de vidro (lathe) + base + filamento em zigue-zague.
  const bulbTopY = sockY - .045;
  const glass = new THREE.MeshStandardMaterial({
    color: 0xffe2b0, emissive: 0xffa84a, emissiveIntensity: glow * .55,
    transparent: true, opacity: .82, roughness: .15,
  });
  const bulbProf = [[.0, .0], [.03, -.004], [.034, -.03], [.052, -.07], [.058, -.11], [.048, -.15], [.025, -.175], [.0, -.182]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  add(new THREE.Mesh(new THREE.LatheGeometry(bulbProf, 28), glass), bulbTopY, false);
  add(cyl(.032, .032, .03, brass, 16), bulbTopY + .012);
  const fil = new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffc16a, emissiveIntensity: glow * 1.6 });
  const fp = [];
  for (let i = 0; i <= 10; i++) fp.push(new THREE.Vector3(i % 2 ? .016 : -.016, bulbTopY - .06 - (i / 10) * .05, 0));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fp, false, 'catmullrom', .1), 40, .0028, 5), fil));
  for (const sx of [-.016, .016]) {
    const wire = cyl(.0018, .0018, .05, fil, 5); wire.position.set(sx, bulbTopY - .035, 0); g.add(wire);
  }

  // Halo suave sob a cúpula (sprite aditivo) para dar sensação de brilho.
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,200,120,.45)'); grd.addColorStop(.35, 'rgba(255,170,80,.28)'); grd.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 128, 128);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .5,
  }));
  halo.scale.set(.62, .62, 1);
  halo.position.y = bulbTopY - .11;
  g.add(halo);

  parent.add(g);
  return g;
}
