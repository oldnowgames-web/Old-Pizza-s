import * as THREE from 'three';
import { settings, DEFAULT_KEYS } from './settings.js';
import { walkLimits } from './worldLimits.js';
import { blocksMove } from './crowd.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

export class PlayerController {
  constructor(camera, domElement, colliders) {
    this.camera = camera;
    this.controls = new PointerLockControls(camera, domElement);
    this.colliders = colliders;
    this.keys = new Set();
    this.velocity = new THREE.Vector3();
    this.direction = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.radius = .28;
    this.walkSpeed = 3.2;
    this.runSpeed = 5.1;
    this.eyeHeight = 1.66;
    this.distanceTravelled = 0;
    this.npcBodies = () => []; // preenchido pelo jogo com os personagens da cena
    // Nas coordenadas antigas, o jogador surgia dentro da zona de colisão do balcão de atendimento.
    // Mantemos a entrada livre e alinhada com o corredor central da cozinha.
    this.spawn = new THREE.Vector3(0, this.eyeHeight, 1.45);
    this.camera.position.copy(this.spawn);
    this.controls.minPolarAngle = .22;
    this.controls.maxPolarAngle = Math.PI - .22;

    this.bindings = { ...DEFAULT_KEYS, ...settings.keys };
    this.controls.pointerSpeed = settings.sensitivity;
    this.onKeyDown = (event) => {
      if (Object.values(this.bindings).includes(event.code) || (event.code === 'ShiftRight' && this.bindings.run === 'ShiftLeft')) {
        this.keys.add(event.code);
        if (event.code.startsWith('Key')) event.preventDefault();
      }
    };
    this.onKeyUp = (event) => this.keys.delete(event.code);
    this.onBlur = () => this.keys.clear();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  get isLocked() { return this.controls.isLocked; }
  lock() { this.controls.lock(); }
  unlock() { this.controls.unlock(); }

  isBlocked(x, z) {
    const from = this.camera.position;
    if (blocksMove(from.x, from.z, x, z, this.npcBodies(), this.radius)) return true;
    // Limites internos, pátio e rua frontal (ver worldLimits.js).
    const { minX, maxX, minZ, maxZ } = walkLimits(z);
    if (x < minX || x > maxX || z < minZ || z > maxZ) return true;
    // A divisória interna bloqueia a passagem pelo balcão; o acesso ao salão é pela portinhola.
    for (const box of this.colliders) {
      if (box.heldOnly || box.active === false) continue;
      const closestX = THREE.MathUtils.clamp(x, box.minX, box.maxX);
      const closestZ = THREE.MathUtils.clamp(z, box.minZ, box.maxZ);
      const dx = x - closestX;
      const dz = z - closestZ;
      if (dx * dx + dz * dz >= this.radius * this.radius) continue;
      // Um veículo que encostou no jogador não o prende: afastar-se é permitido.
      if (box.dynamic && Math.hypot(x - (box.minX + box.maxX) / 2, z - (box.minZ + box.maxZ) / 2)
        > Math.hypot(from.x - (box.minX + box.maxX) / 2, from.z - (box.minZ + box.maxZ) / 2)) continue;
      return true;
    }
    return false;
  }

  update(delta) {
    if (!this.isLocked) return;
    const dt = Math.min(delta, .05);
    let forwardInput = 0;
    let rightInput = 0;
    const down = (action) => this.keys.has(this.bindings[action]);
    if (down('forward')) forwardInput += 1;
    if (down('back')) forwardInput -= 1;
    if (down('right')) rightInput += 1;
    if (down('left')) rightInput -= 1;
    if (!forwardInput && !rightInput) return;

    this.camera.getWorldDirection(this.forward);
    this.forward.y = 0;
    this.forward.normalize();
    this.right.crossVectors(this.forward, new THREE.Vector3(0, 1, 0)).normalize();

    this.direction.set(0, 0, 0)
      .addScaledVector(this.forward, forwardInput)
      .addScaledVector(this.right, rightInput);
    if (this.direction.lengthSq() > 1) this.direction.normalize();

    const speed = (down('run') || (this.bindings.run === 'ShiftLeft' && this.keys.has('ShiftRight'))) ? this.runSpeed : this.walkSpeed;
    const moveX = this.direction.x * speed * dt;
    const moveZ = this.direction.z * speed * dt;
    const nextX = this.camera.position.x + moveX;
    const nextZ = this.camera.position.z + moveZ;

    // Resolução por eixo para permitir deslizar pelas quinas dos móveis.
    if (!this.isBlocked(nextX, this.camera.position.z)) this.camera.position.x = nextX;
    if (!this.isBlocked(this.camera.position.x, nextZ)) this.camera.position.z = nextZ;
    // Parado de frente para alguém: contorna pelo lado em vez de travar.
    if (this.camera.position.x === nextX - moveX && this.camera.position.z === nextZ - moveZ) this.slideAroundNpc(moveX, moveZ);
    this.distanceTravelled += Math.hypot(this.camera.position.x - (nextX - moveX), this.camera.position.z - (nextZ - moveZ));
    this.camera.position.y = this.eyeHeight;
  }

  slideAroundNpc(moveX, moveZ) {
    const { x, z } = this.camera.position;
    const near = this.npcBodies().find((body) => Math.hypot(x + moveX - body.x, z + moveZ - body.z) < this.radius + body.radius);
    if (!near) return;
    const side = (moveX * (near.z - z) - moveZ * (near.x - x)) > 0 ? 1 : -1;
    const sideX = x + moveZ * side;
    const sideZ = z - moveX * side;
    if (!this.isBlocked(sideX, sideZ)) this.camera.position.set(sideX, this.camera.position.y, sideZ);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.controls.dispose();
  }
}
