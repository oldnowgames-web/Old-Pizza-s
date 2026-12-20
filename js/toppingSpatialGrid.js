/**
 * Grade espacial para as coberturas de uma pizza.
 *
 * A busca original comparava uma nova peça com todas as peças anteriores do
 * mesmo ingrediente. Como a área da pizza é pequena e o espaçamento máximo
 * conhecido também é pequeno, uma grade com células do tamanho desse maior
 * espaçamento permite consultar apenas as células vizinhas (normalmente 3x3).
 */
export class ToppingSpatialGrid {
  constructor(cellSize) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new RangeError('ToppingSpatialGrid exige um tamanho de célula positivo.');
    }
    this.cellSize = cellSize;
    this.cells = new Map();
    this.size = 0;
  }

  cellCoordinate(value) {
    return Math.floor(value / this.cellSize);
  }

  cellKey(cellX, cellZ) {
    // As coordenadas locais da pizza permanecem muito abaixo de 32768 células
    // em qualquer eixo. Esta chave numérica evita alocar strings a cada busca.
    return cellX * 65536 + cellZ;
  }

  insert(spot) {
    if (!spot || typeof spot.type !== 'string'
        || !Number.isFinite(spot.x) || !Number.isFinite(spot.z)) return false;

    const cellX = this.cellCoordinate(spot.x);
    const cellZ = this.cellCoordinate(spot.z);
    const key = this.cellKey(cellX, cellZ);
    let byType = this.cells.get(key);
    if (!byType) {
      byType = new Map();
      this.cells.set(key, byType);
    }

    let bucket = byType.get(spot.type);
    if (!bucket) {
      bucket = [];
      byType.set(spot.type, bucket);
    }
    bucket.push(spot);
    this.size++;
    return true;
  }

  hasNearby(type, x, z, minimumDistance) {
    if (!Number.isFinite(x) || !Number.isFinite(z)
        || !Number.isFinite(minimumDistance) || minimumDistance <= 0) return false;

    const centerX = this.cellCoordinate(x);
    const centerZ = this.cellCoordinate(z);
    const radiusInCells = Math.ceil(minimumDistance / this.cellSize);
    const minimumSquared = minimumDistance * minimumDistance;

    for (let offsetX = -radiusInCells; offsetX <= radiusInCells; offsetX++) {
      for (let offsetZ = -radiusInCells; offsetZ <= radiusInCells; offsetZ++) {
        const byType = this.cells.get(this.cellKey(centerX + offsetX, centerZ + offsetZ));
        const bucket = byType?.get(type);
        if (!bucket) continue;

        for (let i = 0; i < bucket.length; i++) {
          const spot = bucket[i];
          const dx = spot.x - x;
          const dz = spot.z - z;
          if (dx * dx + dz * dz < minimumSquared) return true;
        }
      }
    }
    return false;
  }

  remove(spot) {
    if (!spot || typeof spot.type !== 'string'
        || !Number.isFinite(spot.x) || !Number.isFinite(spot.z)) return false;

    const cellX = this.cellCoordinate(spot.x);
    const cellZ = this.cellCoordinate(spot.z);
    const key = this.cellKey(cellX, cellZ);
    const byType = this.cells.get(key);
    const bucket = byType?.get(spot.type);
    if (!bucket) return false;

    const index = bucket.indexOf(spot);
    if (index < 0) return false;
    bucket.splice(index, 1);
    this.size--;

    if (bucket.length === 0) byType.delete(spot.type);
    if (byType.size === 0) this.cells.delete(key);
    return true;
  }

  clear() {
    this.cells.clear();
    this.size = 0;
  }
}
