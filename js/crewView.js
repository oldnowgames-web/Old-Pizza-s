// Parte visual da equipe: funcionários uniformizados, pizzas no forno e lista de comandas.
import * as THREE from 'three';

import { SECTION, SECTION_X, STOPS, cookPath, distanceTo, pointAt } from './teamBench.js';
import { freeSpot } from './crewSpots.js';

// Posições desejadas; freeSpot afasta o funcionário de qualquer móvel ou parede.
const SPOTS = {
  attendant: [[1.25, 3.05, 0], [-1.1, 3.05, 0]],
  pizzaiolo: [[-.5, -1.65, 0], [-.5, -1.65, 0], [-.5, -1.65, 0]],
  assistant: [[-3.3, -3.2, -Math.PI / 2]],
};
// Uniforme clássico de pizzaria: branco, vermelho e creme.
const RED = 0xc4472d;
const WHITE = 0xf7f3ea;
const CREAM = 0xe9d9b5;
const UNIFORMS = {
  attendant: { shirt: RED, apron: WHITE, apronLength: .2, hat: RED, band: CREAM },
  pizzaiolo: { shirt: WHITE, apron: RED, apronLength: .38, hat: WHITE, band: RED, chef: true },
  assistant: { shirt: RED, apron: CREAM, apronLength: .38, hat: RED, band: CREAM },
};
// Só modelos em que a roupa de cima tem material próprio, para poder pintar.
const SHIRTS = {
  'man-casual': ['Shirt'], 'man-long-sleeves': ['Shirt'], 'man-variant': ['Shirt', 'Shirt2'], man: ['Shirt'],
  'woman-formal': ['LimeGreen'], 'woman-adventurer': ['White'],
};
// Cada funcionário mantém sempre o mesmo modelo.
const MODEL_BY_NAME = {
  'Marina Costa': 'woman-formal', 'Rafael Lima': 'man-casual', 'Camila Alves': 'woman-adventurer',
  'Ademir Martins': 'man-long-sleeves', 'Diego Martins': 'man-long-sleeves', 'Bruna Ferreira': 'woman-adventurer', 'Lucas Rocha': 'man-variant',
  'Ana Souza': 'woman-formal', 'Pedro Mendes': 'man', 'Julia Santos': 'woman-adventurer',
};

const CREW_ROLES = Object.keys(SPOTS);
const CREW_CULL_INTERVAL = 0.12;
const TICKET_REFRESH_INTERVAL = 0.12;
const crewViewProjection = new THREE.Matrix4();
const crewFrustum = new THREE.Frustum();
const crewBounds = new THREE.Sphere();

export class CrewView {
  constructor(world, customers, crew, orders) {
    Object.assign(this, { world, customers, crew, orders });
    this.people = new Map();
    this.time = 0;
    this.visibilityAccumulator = CREW_CULL_INTERVAL;
    this.frustumReady = false;
    this.ticketAccumulator = TICKET_REFRESH_INTERVAL;
    this.ticketLines = [];
    this.activePeople = new Set();
    this.roleStaff = Object.fromEntries(CREW_ROLES.map((role) => [role, []]));
    this.soloCooks = [];
    this.pauseScreen = document.querySelector('#pause-screen');
    this.startScreen = document.querySelector('#start-screen');
    this.managementScreen = document.querySelector('#management-screen');
    this.panel = document.createElement('div');
    this.tmp = new THREE.Vector3();
    this.panel.className = 'tickets';
    document.querySelector('#game-container').append(this.panel);
    this.pizzaParts = {
      crust: [new THREE.CylinderGeometry(.14, .14, .03, 24), new THREE.MeshStandardMaterial({ color: 0xe0a24c, roughness: .6 })],
      sauce: [new THREE.CylinderGeometry(.118, .118, .008, 24), new THREE.MeshStandardMaterial({ color: 0xc7301c, roughness: .7 })],
      cheese: [new THREE.CylinderGeometry(.106, .106, .008, 24), new THREE.MeshStandardMaterial({ color: 0xf3d98c, roughness: .6 })],
      topping: [new THREE.CylinderGeometry(.019, .019, .008, 10), new THREE.MeshStandardMaterial({ color: 0x8e1b12, roughness: .6 })],
    };
    this.sections = SECTION_X.map((x) => this.createSection(x));
    this.pizzas = [0, 1, 2, 3].map((index) => {
      const mesh = this.createPizza();
      mesh.position.set(...[[2.12, 1.1, -2.68], [2.58, 1.1, -2.68], [2.0, 1.74, -2.55], [2.7, 1.74, -2.55]][index]);
      mesh.visible = false;
      world.scene.add(mesh);
      return mesh;
    });
    // Grade da segunda fileira do forno (aparece com 2 vagas ou mais).
    this.rack = new THREE.Group();
    const iron = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, metalness: .7, roughness: .4 });
    const rail = new THREE.BoxGeometry(1.7, .022, .022);
    const bar = new THREE.BoxGeometry(.016, .016, .5);
    for (const z of [-2.92, -2.44]) {
      const mesh = new THREE.Mesh(rail, iron);
      mesh.position.set(2.35, 1.07, z);
      this.rack.add(mesh);
    }
    for (let x = 1.55; x <= 3.16; x += .16) {
      const mesh = new THREE.Mesh(bar, iron);
      mesh.position.set(x, 1.07, -2.68);
      this.rack.add(mesh);
    }
    this.rack.visible = false;
    world.scene.add(this.rack);
    this.topOven = this.createTopOven();
  }

  // Forno maior (4 vagas): segundo compartimento em cima, com a chaminé mais alta.
  createTopOven() {
    const group = new THREE.Group();
    group.position.set(2.35, 0, -3.05); // mesma origem do forno
    const metal = this.world.materials?.metal || new THREE.MeshStandardMaterial({ color: 0x4a4a48, metalness: .65, roughness: .4 });
    const dark = this.world.materials?.blackMetal || new THREE.MeshStandardMaterial({ color: 0x1b1b1b, metalness: .6, roughness: .45 });
    const glow = new THREE.MeshStandardMaterial({ color: 0x71351c, emissive: 0xd94a13, emissiveIntensity: .62, roughness: .6 });
    const floor = new THREE.MeshStandardMaterial({ color: 0x4a3022, roughness: .88 });
    const box = (size, position, material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(...position);
      mesh.castShadow = true;
      group.add(mesh);
    };
    box([2.05, .1, 1.35], [0, 1.67, .1], floor);
    box([2.05, .14, 1.35], [0, 2.3, .1], metal);
    for (const x of [-.945, .945]) box([.16, .55, 1.35], [x, 1.99, .1], metal);
    box([1.75, .55, .1], [0, 1.99, -.5], glow);
    box([1.82, .09, .08], [0, 1.69, .8], dark);
    box([1.82, .09, .08], [0, 2.22, .8], dark);
    for (const x of [-.86, .86]) box([.1, .52, .08], [x, 1.96, .8], dark);
    box([.62, .4, .58], [0, 2.57, -.22], metal);
    box([.72, .08, .68], [0, 2.8, -.22], dark);
    const light = new THREE.PointLight(0xff6a2a, 1.6, 1.8, 2);
    light.position.set(0, 2.05, .1);
    group.add(light);
    group.visible = false;
    this.world.scene.add(group);
    return group;
  }

  createPizza() {
    const pizza = new THREE.Group();
    const layer = (name, y, x = 0, z = 0) => {
      const mesh = new THREE.Mesh(...this.pizzaParts[name]);
      mesh.position.set(x, y, z);
      pizza.add(mesh);
      return mesh;
    };
    layer('crust', 0);
    pizza.userData.sauce = layer('sauce', .018);
    pizza.userData.cheese = layer('cheese', .024);
    pizza.userData.toppings = [[0, 0], [.06, .03], [-.055, .045], [-.04, -.06], [.05, -.055]].map(([x, z]) => layer('topping', .031, x, z));
    return pizza;
  }

  // Etapas visíveis da montagem: massa, molho, queijo e cobertura.
  showSteps(pizza, progress) {
    pizza.userData.sauce.visible = progress > .15;
    pizza.userData.cheese.visible = progress > .3;
    for (const topping of pizza.userData.toppings) topping.visible = progress > .45;
  }

  createSection(x) {
    const group = new THREE.Group();
    group.position.set(x, 0, SECTION.z);
    const material = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...extra });
    const box = (w, h, d, y, color, extra) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color, extra));
      mesh.position.y = y;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    box(SECTION.width - .04, .88, SECTION.depth - .06, .46, 0x5a3420);
    box(SECTION.width, .08, SECTION.depth, .94, 0x9a5a2e);
    box(SECTION.width - .16, .02, SECTION.depth - .12, .99, 0xb8bfc2, { metalness: .6, roughness: .35 });
    for (const [dx, color] of [[-.3, 0xc7301c], [.3, 0xf3d98c]]) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.085, .065, .08, 20), material(color));
      bowl.position.set(dx, 1.04, -.16);
      group.add(bowl);
    }
    group.userData.pizza = this.createPizza();
    group.userData.pizza.position.set(0, 1.02, .08);
    group.add(group.userData.pizza);
    group.visible = false;
    this.world.scene.add(group);
    this.world.addCollider?.(x, SECTION.z, SECTION.width, SECTION.depth, 'Bancada da equipe', 0, 1.0);
    group.userData.collider = this.world.colliders?.at(-1);
    if (group.userData.collider) group.userData.collider.active = false;
    return group;
  }

  // Pizzaiolo que trabalha sozinho: vai do trecho ao forno, leva a pizza ao balcão e volta.
  moveCook(character, index, job, delta) {
    const path = cookPath(index);
    const state = character.walk ||= { at: 0, job: null, carrying: false, delivering: false };
    if (state.job && !job && this.crew.ready.some((entry) => entry.order === state.job.order)) state.delivering = true;
    if (job) state.delivering = false;
    state.job = job;
    const stop = job ? (job.stage === 'oven' ? STOPS.oven : STOPS.bench) : (state.delivering ? STOPS.counter : STOPS.bench);
    const target = distanceTo(path, stop);
    const step = 1.6 * delta;
    const direction = Math.sign(target - state.at);
    const moving = Math.abs(target - state.at) > step;
    state.at = moving ? state.at + direction * step : target;
    if (!moving && state.delivering) state.delivering = false;
    // Leva a pizza na ida ao forno e na ida ao balcão.
    state.carrying = moving && direction > 0 && (job?.stage === 'oven' || state.delivering);

    const point = pointAt(path, state.at);
    character.group.position.set(point.x, 0, point.z);
    character.group.rotation.order = 'YXZ';
    character.group.rotation.y = moving ? Math.atan2(point.dx * direction, point.dz * direction)
      : (stop === STOPS.counter ? 0 : Math.PI);
    const next = moving ? character.walkAction : character.idleAction;
    if (next && character.activeAction !== next) {
      character.activeAction?.fadeOut(.2);
      next.reset().fadeIn(.2).play();
      character.activeAction = next;
    }
    if (!character.carried) {
      character.carried = this.createPizza();
      character.carried.position.set(0, 1.08, .3);
      character.group.add(character.carried);
    }
    character.carried.visible = state.carrying;
    return moving;
  }

  createPerson(person, index) {
    const wanted = MODEL_BY_NAME[person.name];
    const templates = this.customers.templates || [];
    const template = templates.find((entry) => entry.asset.modelKey === wanted)
      || templates.find((entry) => SHIRTS[entry.asset.modelKey]);
    const character = this.customers.createCharacter(person.id, null, template);
    this.dress(character, person, template?.asset.modelKey);
    const [x, z, yaw] = SPOTS[person.role][index];
    const others = [...this.people.values()].map((other) => other.group.position);
    const spot = freeSpot(x, z, this.world.colliders, others);
    character.group.position.set(spot.x, 0, spot.z);
    character.group.rotation.y = yaw;
    this.world.scene.add(character.group);
    return character;
  }

  // Pinta a roupa do próprio modelo e prende avental e chapéu nos ossos, para acompanharem o corpo.
  // É chamado com o personagem na origem, olhando para +Z.
  dress(character, person, modelKey) {
    const { group } = character;
    const uniform = UNIFORMS[person.role];
    const owned = character.owned = [];
    const keep = (item) => { owned.push(item); return item; };
    const mat = (color) => keep(new THREE.MeshStandardMaterial({ color, roughness: .8, side: THREE.DoubleSide }));

    character.mixer?.update(.5);
    group.updateMatrixWorld(true);
    const body = [];
    const bones = [];
    group.traverse((node) => {
      if (node.isBone) bones.push(node);
      if (!node.isMesh) return;
      body.push(node);
      if (node.isSkinnedMesh) { node.computeBoundingBox(); node.computeBoundingSphere(); }
      if (SHIRTS[modelKey]?.includes(node.material?.name)) {
        const paint = keep(node.material.clone()); // o material original é dividido com os clientes
        paint.color.set(uniform.shirt);
        paint.map = null;
        node.material = paint;
      }
    });
    const bone = (...names) => names.map((name) => bones.find((entry) => name.test(entry.name))).find(Boolean);
    const head = bone(/head/i);
    const hips = bone(/abdomen/i, /spine$/i, /hips/i);

    const ray = new THREE.Raycaster();
    const hit = (from, direction) => {
      ray.set(from, direction);
      return ray.intersectObjects(body, false)[0]?.point;
    };
    const put = (mesh, target) => {
      group.add(mesh);
      mesh.updateMatrixWorld(true);
      target?.attach(mesh);
      return mesh;
    };

    // Avental: segue o perfil da barriga e das pernas deste modelo, caindo reto onde o corpo recua.
    const top = 1.02;
    const rows = 10;
    const geometry = keep(new THREE.PlaneGeometry(.28, uniform.apronLength, 8, rows));
    const points = geometry.attributes.position;
    let front = 0;
    const columnFront = new Array(9).fill(0);
    const depthAt = (x, y) => hit(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1))?.z || 0;
    for (let row = 0; row <= rows; row++) {
      const y = top - (row / rows) * uniform.apronLength;
      front = Math.max(front, ...[-.07, -.035, 0, .035, .07].map((x) => depthAt(x, y)));
      for (let column = 0; column <= 8; column++) {
        const index = row * 9 + column;
        const x = points.getX(index);
        const side = x / .14; // -1 a 1: as bordas acompanham a curva do quadril
        // Cada coluna mede o corpo na própria posição, para a perna não atravessar o tecido.
        columnFront[column] = Math.max(columnFront[column], front - side * side * .035,
          ...[-.018, 0, .018].map((offset) => depthAt(x + offset, y), 0));
        points.setXYZ(index, x, y, columnFront[column] + .018);
      }
    }
    geometry.computeVertexNormals();
    put(new THREE.Mesh(geometry, mat(uniform.apron)), hips);

    // Chapéu: assentado no topo da cabeça (ou do cabelo).
    const center = head ? head.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.55, 0);
    let crown = 0;
    for (const [dx, dz] of [[0, 0], [.04, 0], [-.04, 0], [0, .04], [0, -.04]]) {
      const point = hit(new THREE.Vector3(center.x + dx, 3, center.z + dz), new THREE.Vector3(0, -1, 0));
      if (point) crown = Math.max(crown, point.y);
    }
    crown = crown || center.y + .2;
    const hat = new THREE.Group();
    const part = (geometry, color, y) => {
      const mesh = new THREE.Mesh(keep(geometry), mat(color));
      mesh.position.y = y;
      mesh.castShadow = true;
      hat.add(mesh);
      return mesh;
    };
    if (uniform.chef) {
      part(new THREE.CylinderGeometry(.112, .112, .05, 24), uniform.band, .025);
      part(new THREE.CylinderGeometry(.12, .11, .1, 24), uniform.hat, .1);
      part(new THREE.SphereGeometry(.128, 24, 12), uniform.hat, .16).scale.y = .55;
    } else {
      part(new THREE.CylinderGeometry(.115, .115, .035, 24), uniform.band, .017);
      part(new THREE.SphereGeometry(.115, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), uniform.hat, .034).scale.y = .6;
      part(new THREE.BoxGeometry(.13, .014, .08), uniform.hat, .012).position.z = .135;
    }
    hat.position.set(center.x, crown - .055, center.z);
    put(hat, head);

    // Nome legível flutuando sobre a cabeça.
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 64;
    const c = canvas.getContext('2d');
    c.fillStyle = '#fffaf0'; c.fillRect(0, 0, 256, 64);
    c.strokeStyle = '#c4472d'; c.lineWidth = 6; c.strokeRect(3, 3, 250, 58);
    c.fillStyle = '#2b1a10'; c.font = '700 36px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(person.name || '').split(' ')[0].toUpperCase(), 128, 34, 236);
    const texture = keep(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    const tag = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: texture })));
    tag.scale.set(.32, .08, 1);
    tag.position.set(0, crown + .27, 0);
    group.add(tag);
  }

  // Funcionários também ocupam espaço para o jogador e para os objetos.
  get bodies() {
    return [...this.people.values()].map((character) => character.group.position);
  }

  update(delta) {
    if (!this.customers.ready) return;
    this.time += delta;
    const camera = this.world.camera;
    this.visibilityAccumulator += delta;
    const refreshVisibility = Boolean(camera && this.visibilityAccumulator >= CREW_CULL_INTERVAL);
    if (refreshVisibility) {
      this.visibilityAccumulator %= CREW_CULL_INTERVAL;
      camera.updateMatrixWorld();
      crewViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      crewFrustum.setFromProjectionMatrix(crewViewProjection);
      this.frustumReady = true;
    }

    // Reagrupa a equipe em buffers persistentes, evitando vários filter/getAll
    // que criavam novos arrays em todos os quadros.
    for (const role of CREW_ROLES) this.roleStaff[role].length = 0;
    for (const person of this.crew.staff.state.staff) {
      if (person.active && this.roleStaff[person.role]) this.roleStaff[person.role].push(person);
    }
    this.soloCooks.length = 0;
    for (const cook of this.roleStaff.pizzaiolo) if (cook.level >= 3) this.soloCooks.push(cook);

    const active = this.activePeople;
    active.clear();
    for (let index = 0; index < this.sections.length; index++) {
      const section = this.sections[index];
      const solo = this.soloCooks;
      section.visible = index < solo.length;
      const bench = section.userData.collider;
      if (bench && bench.active !== section.visible) {
        bench.active = section.visible;
        this.world.colliderRevision++;
      }
      const job = solo[index] && this.crew.jobs.get(solo[index].id);
      section.userData.pizza.visible = job?.stage === 'prep';
      if (job?.stage === 'prep') this.showSteps(section.userData.pizza, job.progress);
    }

    for (const role of CREW_ROLES) {
      const people = this.roleStaff[role];
      for (let index = 0; index < people.length; index++) {
        const person = people[index];
        active.add(person.id);
        if (!this.people.has(person.id)) this.people.set(person.id, this.createPerson(person, index));
        const character = this.people.get(person.id);
        // A simulação continua ativa fora da câmera; apenas a animação do
        // esqueleto é limitada quando o funcionário está distante ou invisível.
        const section = role === 'pizzaiolo' ? this.soloCooks.indexOf(person) : -1;
        const job = this.crew.jobs.get(person.id);
        const moving = section >= 0 && this.moveCook(character, section, job, delta);
        const working = !moving && (job?.stage === 'prep' || this.crew.helperId === person.id);
        character.group.rotation.x = working ? Math.abs(Math.sin(this.time * 5)) * .07 : 0;
        if (refreshVisibility) {
          const position = character.group.position;
          crewBounds.center.set(position.x, position.y + 0.95, position.z);
          crewBounds.radius = 1.45;
          character.group.visible = crewFrustum.intersectsSphere(crewBounds);
        }
        if (character.mixer) {
          character.pendingMixerDelta = Math.min(0.25, (character.pendingMixerDelta || 0) + delta);
          const dx = camera ? camera.position.x - character.group.position.x : 0;
          const dz = camera ? camera.position.z - character.group.position.z : 0;
          const close = !camera || dx * dx + dz * dz < 12 * 12;
          const interval = !this.frustumReady || (character.group.visible && close) ? 0
            : character.group.visible ? 0.1 : 0.25;
          if (interval === 0 || character.pendingMixerDelta >= interval) {
            character.mixer.update(character.pendingMixerDelta);
            character.pendingMixerDelta = 0;
          }
        }
      }
    }
    for (const [id, character] of this.people) {
      if (active.has(id)) continue;
      character.mixer?.stopAllAction();
      this.world.scene.remove(character.group);
      character.owned?.forEach((item) => item.dispose());
      this.people.delete(id);
    }
    const slots = this.crew.management?.ovenSlots || 1;
    if (this.rack) this.rack.visible = slots > 1;
    if (this.topOven && this.topOven.visible !== slots >= 4) {
      this.topOven.visible = slots >= 4;
      // A chaminé e o painel originais ficam no lugar do novo compartimento.
      for (const part of this.world.ovenRoot?.children || []) {
        if (part.isMesh && part.position.y > 1.65) part.visible = !this.topOven.visible;
      }
    }
    let baking = 0;
    for (const job of this.crew.jobs.values()) if (job.stage === 'oven') baking++;
    for (let index = 0; index < this.pizzas.length; index++) this.pizzas[index].visible = index < baking;

    this.ticketAccumulator += delta;
    if (this.ticketAccumulator >= TICKET_REFRESH_INTERVAL) {
      this.ticketAccumulator %= TICKET_REFRESH_INTERVAL;
      this.renderTickets();
    }
  }

  renderTickets() {
    const lines = this.ticketLines;
    lines.length = 0;
    for (const ticket of this.orders.tickets) {
      let job = null;
      for (const candidate of this.crew.jobs.values()) {
        if (candidate.order === ticket) { job = candidate; break; }
      }
      let ready = false;
      if (!job) {
        for (const entry of this.crew.ready) {
          if (entry.order === ticket) { ready = true; break; }
        }
      }
      const status = job ? `equipe ${Math.floor(job.progress * 100)}%`
        : ready ? 'PRONTA'
          : ticket === this.orders.currentOrder ? 'sua vez' : 'na fila';
      lines.push(`<b>#${ticket.number}</b> ${ticket.recipe.name} · ${status}`);
    }
    const html = lines.join('<br>');
    if (html !== this.html) { this.panel.innerHTML = html; this.html = html; }
    const hidden = !html || !this.pauseScreen.classList.contains('hidden')
      || !this.startScreen.classList.contains('hidden')
      || !this.managementScreen.classList.contains('hidden');
    this.panel.classList.toggle('hidden', hidden);
  }
}
