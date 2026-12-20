/**
 * Convivência entre personagens: separação local, desvio pela direita e saída
 * de congestionamentos. Sem Three.js para poder ser testado no Node.
 * Cada corpo é { position: {x, z}, radius, movable, key }.
 */
export const NPC_RADIUS = .23;

export class Crowd {
  constructor({ canStand = () => true } = {}) {
    this.canStand = canStand;
    this.memory = new WeakMap(); // key -> { x, z, time, ghost }
    // Reutilizado em todos os quadros: evita criar uma nova lista combinada
    // de clientes, equipe, pedestres e jogador a cada atualização.
    this.allBodies = [];
  }

  state(body) {
    let state = this.memory.get(body.key);
    if (!state) {
      state = { x: body.position.x, z: body.position.z, lastX: body.position.x, lastZ: body.position.z, time: 0, ghost: 0 };
      this.memory.set(body.key, state);
    }
    return state;
  }

  /** bodies: personagens; obstacles: corpos que não se movem por causa deles (ex.: jogador). */
  update(delta, bodies, obstacles = []) {
    for (const body of bodies) {
      if (!body.movable) continue;
      const state = this.state(body);
      state.ghost = Math.max(0, state.ghost - delta);
      // Direção em que o personagem andou neste quadro (antes da separação).
      state.hx = body.position.x - state.lastX;
      state.hz = body.position.z - state.lastZ;
      state.time += delta;
      if (state.time >= 3) {
        // Quer andar e quase não saiu do lugar: passa "de lado" por um instante.
        if (Math.hypot(body.position.x - state.x, body.position.z - state.z) < .25) state.ghost = 1.5;
        state.x = body.position.x;
        state.z = body.position.z;
        state.time = 0;
      }
    }

    const all = this.allBodies;
    all.length = 0;
    for (let i = 0; i < bodies.length; i++) all.push(bodies[i]);
    for (let i = 0; i < obstacles.length; i++) all.push(obstacles[i]);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const aMoves = a.movable && !(this.state(a).ghost > 0);
        const bMoves = b.movable && !(this.state(b).ghost > 0);
        if (!aMoves && !bMoves) continue;
        let dx = a.position.x - b.position.x;
        let dz = a.position.z - b.position.z;
        let distance = Math.hypot(dx, dz);
        const minimum = a.radius + b.radius;
        if (distance >= minimum) continue;
        if (distance < 1e-4) { dx = 1; dz = 0; distance = 1; }
        const push = (minimum - Math.min(distance, minimum)) / (aMoves && bMoves ? 2 : 1);
        const limit = delta * 2.4; // sem saltos
        const amount = Math.min(push, limit);
        if (aMoves) this.nudge(a, dx / distance, dz / distance, amount);
        if (bMoves) this.nudge(b, -dx / distance, -dz / distance, amount);
      }
    }
    for (const body of bodies) {
      if (!body.movable) continue;
      const state = this.state(body);
      state.lastX = body.position.x;
      state.lastZ = body.position.z;
    }
  }

  /** Empurra para longe e um pouco para a própria direita, para cruzar sem travar. */
  nudge(body, nx, nz, amount) {
    const state = this.state(body);
    const length = Math.hypot(state.hx || 0, state.hz || 0);
    let rx = length > 1e-4 ? -state.hz / length : 0;
    let rz = length > 1e-4 ? state.hx / length : 0;
    // Se a direita é justamente o lado do outro, desvia pela esquerda.
    if (rx * nx + rz * nz < -.5) { rx = -rx; rz = -rz; }

    // Testa as três alternativas em sequência, sem alocar arrays internos
    // em cada colisão entre NPCs.
    if (this.tryNudge(body, nx + rx * .8, nz + rz * .8, amount)) return;
    if (this.tryNudge(body, rx, rz, amount)) return;
    this.tryNudge(body, -nz, nx, amount);
  }

  tryNudge(body, ox, oz, amount) {
    const size = Math.hypot(ox, oz);
    if (size < 1e-4) return false;
    const x = body.position.x + (ox / size) * amount;
    const z = body.position.z + (oz / size) * amount;
    if (!this.canStand(x, z, body)) return false;
    body.position.x = x;
    body.position.z = z;
    return true;
  }
}

/**
 * Colisão do jogador (ou de um carro) com personagens: bloqueia só quando o
 * movimento aproxima, então quem já está encostado sempre consegue sair.
 */
export function blocksMove(fromX, fromZ, toX, toZ, bodies, radius) {
  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i];
    const next = Math.hypot(toX - body.x, toZ - body.z);
    if (next < radius + body.radius && next < Math.hypot(fromX - body.x, fromZ - body.z)) return true;
  }
  return false;
}
