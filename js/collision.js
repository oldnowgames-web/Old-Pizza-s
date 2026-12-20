/** Geometria de colisão no plano XZ com altura, sem dependência do Three.js (testável no Node). */
import { FACADE_Z } from './worldLimits.js';

/** Caixa orientada: centro, meias medidas, rotação em Y e faixa de altura. */
export function makeShape(local, position, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const ox = (local.min.x + local.max.x) / 2;
  const oz = (local.min.z + local.max.z) / 2;
  return {
    x: position.x + ox * c + oz * s,
    z: position.z - ox * s + oz * c,
    hx: (local.max.x - local.min.x) / 2,
    hz: (local.max.z - local.min.z) / 2,
    yaw,
    minY: position.y + local.min.y,
    maxY: position.y + local.max.y,
  };
}

export function shapeFromBox(box) {
  return {
    x: (box.minX + box.maxX) / 2,
    z: (box.minZ + box.maxZ) / 2,
    hx: (box.maxX - box.minX) / 2,
    hz: (box.maxZ - box.minZ) / 2,
    yaw: 0,
    minY: box.minY ?? 0,
    maxY: box.maxY ?? 2.6,
  };
}

/** Metade da largura/profundidade da caixa alinhada ao mundo que envolve a forma. */
export function extents(shape) {
  const c = Math.abs(Math.cos(shape.yaw));
  const s = Math.abs(Math.sin(shape.yaw));
  return { x: c * shape.hx + s * shape.hz, z: s * shape.hx + c * shape.hz };
}

/**
 * Quanto duas formas se interpenetram (0 = não se tocam).
 * SAT sem arrays/closures temporários: é chamado muitas vezes durante a
 * movimentação de objetos e precisa ser barato para o coletor de lixo.
 */
export function penetration(a, b, epsilon = .003) {
  let depth = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (depth <= epsilon) return 0;

  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const ca = Math.cos(a.yaw);
  const sa = Math.sin(a.yaw);
  const cb = Math.cos(b.yaw);
  const sb = Math.sin(b.yaw);

  // Eixo local X de A: (ca, -sa).
  let radiusA = a.hx;
  let radiusB = b.hx * Math.abs(ca * cb + sa * sb)
    + b.hz * Math.abs(ca * sb - sa * cb);
  let overlap = radiusA + radiusB - Math.abs(dx * ca - dz * sa);
  if (overlap <= epsilon) return 0;
  depth = Math.min(depth, overlap);

  // Eixo local Z de A: (sa, ca).
  radiusA = a.hz;
  radiusB = b.hx * Math.abs(sa * cb - ca * sb)
    + b.hz * Math.abs(sa * sb + ca * cb);
  overlap = radiusA + radiusB - Math.abs(dx * sa + dz * ca);
  if (overlap <= epsilon) return 0;
  depth = Math.min(depth, overlap);

  // Eixo local X de B: (cb, -sb).
  radiusA = a.hx * Math.abs(cb * ca + sb * sa)
    + a.hz * Math.abs(cb * sa - sb * ca);
  radiusB = b.hx;
  overlap = radiusA + radiusB - Math.abs(dx * cb - dz * sb);
  if (overlap <= epsilon) return 0;
  depth = Math.min(depth, overlap);

  // Eixo local Z de B: (sb, cb).
  radiusA = a.hx * Math.abs(sb * ca - cb * sa)
    + a.hz * Math.abs(sb * sa + cb * ca);
  radiusB = b.hz;
  overlap = radiusA + radiusB - Math.abs(dx * sb + dz * cb);
  if (overlap <= epsilon) return 0;
  return Math.min(depth, overlap);
}

/** O segmento (no plano) cruza o retângulo alinhado? Usado para não atravessar paredes. */
export function segmentHitsBox(x0, z0, x1, z1, box) {
  let near = 0;
  let far = 1;
  for (const [start, delta, min, max] of [[x0, x1 - x0, box.minX, box.maxX], [z0, z1 - z0, box.minZ, box.maxZ]]) {
    if (Math.abs(delta) < 1e-9) {
      if (start < min || start > max) return false;
      continue;
    }
    const a = (min - start) / delta;
    const b = (max - start) / delta;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return false;
  }
  return true;
}

/** Altura do piso nas áreas acessíveis. */
export function floorHeight(x, z) {
  if (z <= FACADE_Z + .1) return 0;
  if (z < 28.5 && Math.abs(x) <= 6.6) return Math.abs(x) < 1.8 && z < 19.35 ? .053 : .022;
  if (Math.abs(x) < 1.8 && z < 39.1) return -.052;
  if (Math.abs(z - 39.65) < .5 || Math.abs(z - 47.35) < .5) return .04;
  return 0;
}
