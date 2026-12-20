// Encontra o ponto livre mais próximo para um funcionário ficar de pé.
const RADIUS = .38;          // meio corpo, com folga para braços e avental
const KITCHEN = { minX: -4.5, maxX: 4.5, minZ: -3.5, maxZ: 3.3 };

export function isFree(x, z, colliders, others = []) {
  if (x < KITCHEN.minX || x > KITCHEN.maxX || z < KITCHEN.minZ || z > KITCHEN.maxZ) return false;
  if (others.some((other) => Math.hypot(x - other.x, z - other.z) < RADIUS * 2)) return false;
  // Tampos (heldOnly) também contam: o corpo do funcionário não pode atravessá-los.
  return !colliders.some((box) => box.active !== false && box.minY < 1.8
    && Math.hypot(x - Math.max(box.minX, Math.min(x, box.maxX)), z - Math.max(box.minZ, Math.min(z, box.maxZ))) < RADIUS);
}

export function freeSpot(x, z, colliders, others = []) {
  for (let distance = 0; distance <= 4; distance += .1) {
    for (let step = 0; step < 24; step++) {
      const angle = (step / 24) * Math.PI * 2;
      const point = { x: x + Math.cos(angle) * distance, z: z + Math.sin(angle) * distance };
      if (isFree(point.x, point.z, colliders, others)) return point;
    }
  }
  return { x, z };
}
